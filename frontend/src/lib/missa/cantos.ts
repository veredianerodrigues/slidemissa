// Regras do "Padrão do arquivo de cantos da missa": lê o DOCX padronizado,
// separa os cantos pelos marcadores, monta os slides (até dois versos cada)
// e confere o arquivo contra o padrão SEM alterar nada - só aponta.

import { MARCADORES, marcadorSugerido, type Marcador, type Paragrafo } from './docx';

export interface Linha {
  texto: string;
  bold: boolean;
}

/** Bloco = estrofe ou refrão: linhas seguidas, sem linha em branco no meio. */
export type Bloco = Linha[];

/** Um slide de letra: até dois versos, cada um com seu negrito. */
export type Slide = Linha[];

export interface Canto {
  marcador: Marcador;
  blocos: Bloco[];
}

export type Gravidade = 'erro' | 'aviso';

export interface Apontamento {
  gravidade: Gravidade;
  /** Canto em que o problema está (null = antes do primeiro marcador ou no arquivo todo). */
  canto: Marcador | null;
  mensagem: string;
  /** Trecho do arquivo, para a equipe localizar. */
  trecho?: string;
}

export interface LeituraCantos {
  cantos: Map<Marcador, Canto>;
  /** Todos os apontamentos: os de estrutura e os do texto de cada canto. */
  apontamentos: Apontamento[];
  /** Só os de estrutura (marcadores, texto fora de canto); os de texto se refazem com conferirCanto. */
  estrutura: Apontamento[];
}

export const VERSOS_POR_SLIDE = 2;
export const ACLAMACAO_PADRAO = 'Aleluia, Aleluia, Aleluia, Aleluia.';
const MARCADOR_ATO_PENITENCIAL: Marcador = 'CANTO DO ATO PENITENCIAL';

const ehMarcador = (texto: string): texto is Marcador => (MARCADORES as readonly string[]).includes(texto);

/** Separa os parágrafos em cantos e confere marcadores e estrutura. */
export function lerCantos(paragrafos: Paragrafo[]): LeituraCantos {
  const cantos = new Map<Marcador, Canto>();
  const apontamentos: Apontamento[] = [];
  const apontar = (gravidade: Gravidade, canto: Marcador | null, mensagem: string, trecho?: string) =>
    apontamentos.push({ gravidade, canto, mensagem, trecho });

  let atual: Canto | null = null;
  let bloco: Bloco = [];
  /** Dentro do Cordeiro de Deus: o texto é ignorado até o próximo marcador. */
  let ignorando = false;
  const fecharBloco = () => {
    if (bloco.length && atual) atual.blocos.push(bloco);
    bloco = [];
  };
  const iniciarCanto = (marcador: Marcador) => {
    fecharBloco();
    ignorando = false;
    atual = cantos.get(marcador) ?? { marcador, blocos: [] };
    cantos.set(marcador, atual);
  };

  for (const p of paragrafos) {
    if (!p.linhas.length) {
      fecharBloco();
      continue;
    }

    // Marcador: parágrafo de uma linha idêntico a um dos marcadores do padrão
    const unica = p.linhas.length === 1 ? p.linhas[0].replace(/\s+/g, ' ').trim() : null;
    if (unica !== null && ehMarcador(unica)) {
      if (cantos.has(unica)) apontar('erro', unica, 'Marcador repetido: cada canto deve aparecer uma vez só.', unica);
      iniciarCanto(unica);
      continue;
    }
    if (unica !== null) {
      if (/^cordeiro\s+de\s+deus$/i.test(unica)) {
        apontar('erro', null, 'O Cordeiro de Deus não é cantado e não tem marcador: retire do arquivo.', unica);
        fecharBloco();
        ignorando = true;
        continue;
      }
      // Marcador escrito fora do padrão: aponta o erro, mas continua conferindo
      // a letra como sendo desse canto, para a equipe ver tudo de uma vez.
      const sugerido = marcadorSugerido(unica);
      if (sugerido) {
        apontar('erro', sugerido, `Marcador fora do padrão: escreva exatamente "${sugerido}".`, unica);
        if (cantos.has(sugerido)) apontar('erro', sugerido, 'Marcador repetido: cada canto deve aparecer uma vez só.', unica);
        iniciarCanto(sugerido);
        continue;
      }
    }

    if (ignorando) continue;
    if (!atual) {
      apontar('aviso', null, 'Texto antes do primeiro marcador: será ignorado.', p.linhas.join(' / '));
      continue;
    }
    for (const texto of p.linhas) bloco.push({ texto, bold: p.bold });
  }
  fecharBloco();

  if (!cantos.size) {
    apontar('erro', null, `Nenhum marcador do padrão foi encontrado. Os marcadores são: ${MARCADORES.join(', ')}.`);
  }
  const estrutura = [...apontamentos];
  for (const canto of cantos.values()) apontamentos.push(...conferirCanto(canto));
  return { cantos, apontamentos, estrutura };
}

/**
 * Ordem dos cantos: a do arquivo. Um canto que não está no arquivo (escrito na
 * prévia) entra depois do canto que vem antes dele na ordem de referência.
 */
export function ordenarMarcadores(presentes: Iterable<Marcador>, arquivo: Iterable<Marcador>, referencia: readonly Marcador[]): Marcador[] {
  const conjunto = new Set(presentes);
  const out = [...new Set(arquivo)].filter((m) => conjunto.has(m));
  const ref = [...new Set([...referencia, ...MARCADORES])];
  ref.forEach((marcador, i) => {
    if (!conjunto.has(marcador) || out.includes(marcador)) return;
    const anterior = ref.slice(0, i).reverse().find((m) => out.includes(m));
    out.splice(anterior ? out.indexOf(anterior) + 1 : 0, 0, marcador);
  });
  return out;
}

const LINHA_EM_BRANCO: Linha = { texto: '', bold: false };

/** Letra do canto como linhas de editor: uma linha em branco entre os blocos. */
export function blocosParaLinhas(blocos: Bloco[]): Linha[] {
  const out: Linha[] = [];
  blocos.forEach((bloco, i) => {
    if (i) out.push({ ...LINHA_EM_BRANCO });
    out.push(...bloco.map((l) => ({ ...l })));
  });
  return out.length ? out : [{ ...LINHA_EM_BRANCO }];
}

/** Linhas do editor de volta em blocos: linha em branco separa estrofe e refrão. */
export function linhasParaBlocos(linhas: Linha[]): Bloco[] {
  const out: Bloco[] = [];
  let bloco: Bloco = [];
  for (const { texto, bold } of linhas) {
    const t = texto.trim();
    if (t) {
      bloco.push({ texto: t, bold });
    } else if (bloco.length) {
      out.push(bloco);
      bloco = [];
    }
  }
  if (bloco.length) out.push(bloco);
  return out;
}

export const MSG_SEM_LINHA_EM_BRANCO = 'Estrofe e refrão sem linha em branco entre eles.';

/** Confere as regras de texto e estrutura de um canto (seções 2 e 3 do padrão). */
export function conferirCanto(canto: Canto): Apontamento[] {
  const out: Apontamento[] = [];
  const apontar = (mensagem: string, trecho?: string) =>
    out.push({ gravidade: 'aviso', canto: canto.marcador, mensagem, trecho });

  if (!canto.blocos.length) apontar('Canto sem letra: só o marcador.');

  for (const bloco of canto.blocos) {
    if (canto.marcador !== MARCADOR_ATO_PENITENCIAL && bloco.some((l) => l.bold !== bloco[0].bold)) {
      apontar(MSG_SEM_LINHA_EM_BRANCO, bloco.map((l) => l.texto).join(' / '));
    }
    for (const { texto } of bloco) {
      const semRepeticao = texto.replace(/\((\d+x|Bis)\)/g, '');
      if (/^(\d+\s*[.)\-–:]|estrofe\b|est\.|refr[aã]o\b|r\s*[:.)])/i.test(texto)) {
        apontar('Numeração ou rótulo de estrofe/refrão no início do verso.', texto);
      }
      if (/ {2,}|\t/.test(texto)) apontar('Espaços duplos ou tabulação.', texto);
      if (/\b\d+\s*[xX]\b|\bbis\b/i.test(semRepeticao)) apontar('Repetição fora do padrão: use "(2x)" ou "(Bis)".', texto);
      if (/[^\p{L}\p{N}\p{M}\s.,;:!?'"’“”()\-–—…]/u.test(texto)) apontar('Caractere especial no verso.', texto);
    }
  }
  return out;
}

/** Um trecho de exatamente 4 versos curtos cabe inteiro num slide só. */
export const VERSOS_TRECHO_CURTO = 4;
export const MAX_CARACTERES_VERSO_CURTO = 40;

const trechoCurto = (linhas: Linha[]) =>
  linhas.length === VERSOS_TRECHO_CURTO && linhas.every((l) => [...l.texto].length <= MAX_CARACTERES_VERSO_CURTO);

function emPares(linhas: Linha[]): Slide[] {
  if (trechoCurto(linhas)) return [linhas];
  const out: Slide[] = [];
  for (let i = 0; i < linhas.length; i += VERSOS_POR_SLIDE) out.push(linhas.slice(i, i + VERSOS_POR_SLIDE));
  return out;
}

/**
 * Slides de um canto: cada bloco é dividido em slides de até dois versos;
 * um trecho de exatamente quatro versos curtos fica inteiro num slide.
 * Estrofe e refrão nunca dividem o mesmo slide, exceto no Ato Penitencial,
 * em que invocação e resposta ficam juntas.
 */
export function slidesDoCanto(canto: Canto): Slide[] {
  const out: Slide[] = [];
  for (const bloco of canto.blocos) {
    if (canto.marcador === MARCADOR_ATO_PENITENCIAL) {
      out.push(...emPares(bloco));
      continue;
    }
    let trecho: Linha[] = [];
    for (const linha of bloco) {
      if (trecho.length && linha.bold !== trecho[0].bold) {
        out.push(...emPares(trecho));
        trecho = [];
      }
      trecho.push(linha);
    }
    out.push(...emPares(trecho));
  }
  return out;
}

/** Canto de aclamação com o texto padrão, para quando o arquivo não traz a aclamação. */
export const aclamacaoPadrao = (): Canto => ({
  marcador: 'CANTO DE ACLAMAÇÃO',
  blocos: [[{ texto: ACLAMACAO_PADRAO, bold: true }]],
});
