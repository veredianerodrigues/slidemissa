// Regras do "Padrão do arquivo de cantos da missa": lê o DOCX padronizado,
// separa os cantos pelos marcadores, monta os slides (até dois versos cada)
// e confere o arquivo contra o padrão SEM alterar nada — só aponta.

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
  apontamentos: Apontamento[];
}

export const VERSOS_POR_SLIDE = 2;
export const MAX_CARACTERES_VERSO = 55;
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
  for (const canto of cantos.values()) apontamentos.push(...conferirCanto(canto));
  return { cantos, apontamentos };
}

/** Confere as regras de texto e estrutura de um canto (seções 2 e 3 do padrão). */
export function conferirCanto(canto: Canto): Apontamento[] {
  const out: Apontamento[] = [];
  const apontar = (mensagem: string, trecho?: string) =>
    out.push({ gravidade: 'aviso', canto: canto.marcador, mensagem, trecho });

  if (!canto.blocos.length) apontar('Canto sem letra: só o marcador.');

  for (const bloco of canto.blocos) {
    if (canto.marcador !== MARCADOR_ATO_PENITENCIAL && bloco.some((l) => l.bold !== bloco[0].bold)) {
      apontar('Estrofe e refrão sem linha em branco entre eles.', bloco.map((l) => l.texto).join(' / '));
    }
    for (const { texto } of bloco) {
      const semRepeticao = texto.replace(/\((\d+x|Bis)\)/g, '');
      if (/^(\d+\s*[.)\-–:]|estrofe\b|est\.|refr[aã]o\b|r\s*[:.)])/i.test(texto)) {
        apontar('Numeração ou rótulo de estrofe/refrão no início do verso.', texto);
      }
      if (/\p{L}{2}/u.test(semRepeticao) && semRepeticao === semRepeticao.toUpperCase()) {
        apontar('Verso em maiúsculas: deve estar em letra normal.', texto);
      }
      if (/ {2,}|\t/.test(texto)) apontar('Espaços duplos ou tabulação.', texto);
      if (/\b\d+\s*[xX]\b|\bbis\b/i.test(semRepeticao)) apontar('Repetição fora do padrão: use "(2x)" ou "(Bis)".', texto);
      if (/[^\p{L}\p{N}\p{M}\s.,;:!?'"’“”()\-–—…]/u.test(texto)) apontar('Caractere especial no verso.', texto);
      const tamanho = [...texto].length;
      if (tamanho > MAX_CARACTERES_VERSO) apontar(`Verso com ${tamanho} caracteres (o padrão é até cerca de ${MAX_CARACTERES_VERSO}).`, texto);
    }
  }
  return out;
}

function emPares(linhas: Linha[]): Slide[] {
  const out: Slide[] = [];
  for (let i = 0; i < linhas.length; i += VERSOS_POR_SLIDE) out.push(linhas.slice(i, i + VERSOS_POR_SLIDE));
  return out;
}

/**
 * Slides de um canto: cada bloco é dividido em slides de até dois versos.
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
