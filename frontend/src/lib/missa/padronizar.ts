// Padronização automática do arquivo de cantos: corrige o que é seguro corrigir
// sem alguém olhar (marcadores, Cordeiro de Deus, espaços, numeração/rótulos e
// repetições) e grava o DOCX padronizado. O que depende de julgamento
// (maiúsculas, negrito do refrão, linhas em branco, versos longos) fica como
// aviso na conferência.

import JSZip from 'jszip';
import { MARCADORES, marcadorSugerido, normalizar, type Marcador, type Paragrafo } from './docx';
import type { Canto } from './cantos';

export interface Correcao {
  canto: Marcador | null;
  mensagem: string;
  /** Texto original. */
  de: string;
  /** Texto corrigido (null = retirado). */
  para: string | null;
  /** Corrigida sem aparecer na lista da página. */
  oculta?: boolean;
}

/** Motivos corrigidos sem aparecer na lista da página. */
const MOTIVOS_OCULTOS = new Set(['espaços duplos', 'repetição']);

const chave = (s: string) => normalizar(s).replace(/\s+/g, ' ').trim();
const MARCADOR_POR_CHAVE = new Map<string, Marcador>(MARCADORES.map((m) => [chave(m), m]));
const ehMarcador = (s: string): s is Marcador => (MARCADORES as readonly string[]).includes(s);

/** Marcador do padrão para uma linha escrita fora dele ("Canto do Gloria", "Entrada:"), ou null. */
export function marcadorCorrigido(linha: string): Marcador | null {
  return MARCADOR_POR_CHAVE.get(chave(linha)) ?? marcadorSugerido(linha);
}

/** Numeração ou rótulo no início do verso: "1.", "2)", "Refrão:", "Estrofe 1 -", "Est.", "R:". */
const ROTULO_RE = /^(?:\d+\s*[.)\-–:]|(?:estrofe|refr[aã]o)\b\s*\d*\s*[.)\-–:]?|est\.\s*\d*\s*[.)\-–:]?|r\s*[:.)])\s*/i;

/** Corrige um verso e diz o que mudou. Texto vazio = o verso era só um rótulo. */
export function padronizarVerso(original: string): { texto: string; motivos: string[] } {
  const motivos: string[] = [];
  let t = original;

  const semEspacos = t.replace(/\t/g, ' ').replace(/ {2,}/g, ' ').trim();
  if (semEspacos !== t.trim()) motivos.push('espaços duplos');
  t = semEspacos;

  const semRotulo = t.replace(ROTULO_RE, '');
  if (semRotulo !== t) motivos.push('numeração ou rótulo');
  t = semRotulo;

  const repeticao = t
    .replace(/\(?\s*\b(\d+)\s*[xX]\b\s*\)?/g, ' ($1x) ')
    .replace(/\(?\s*\bbis\b\s*\)?/gi, ' (Bis) ')
    .replace(/ {2,}/g, ' ')
    .trim();
  if (repeticao !== t) motivos.push('repetição');
  t = repeticao;

  return { texto: t, motivos };
}

/**
 * Corrige os parágrafos do arquivo. Texto antes do primeiro marcador fica como
 * está (a conferência avisa que é ignorado).
 */
export function padronizar(paragrafos: Paragrafo[]): { paragrafos: Paragrafo[]; correcoes: Correcao[] } {
  const out: Paragrafo[] = [];
  const correcoes: Correcao[] = [];
  let atual: Marcador | null = null;
  let noCordeiro = false;

  for (const p of paragrafos) {
    if (!p.linhas.length) {
      if (!noCordeiro) out.push(p);
      continue;
    }

    const unica = p.linhas.length === 1 ? p.linhas[0].replace(/\s+/g, ' ').trim() : null;
    if (unica !== null) {
      if (/^cordeiro\s+de\s+deus$/i.test(unica)) {
        correcoes.push({ canto: null, mensagem: 'Cordeiro de Deus retirado, com a letra (não é cantado).', de: unica, para: null });
        noCordeiro = true;
        continue;
      }
      const marcador = ehMarcador(unica) ? unica : marcadorCorrigido(unica);
      if (marcador) {
        if (marcador !== unica) correcoes.push({ canto: marcador, mensagem: 'Marcador escrito fora do padrão.', de: unica, para: marcador, oculta: true });
        out.push({ linhas: [marcador], bold: p.bold });
        atual = marcador;
        noCordeiro = false;
        continue;
      }
    }

    if (noCordeiro) continue;
    if (!atual) {
      out.push(p);
      continue;
    }
    const linhas: string[] = [];
    for (const linha of p.linhas) {
      const { texto, motivos } = padronizarVerso(linha);
      if (motivos.length) {
        const visiveis = motivos.filter((m) => !MOTIVOS_OCULTOS.has(m));
        correcoes.push({
          canto: atual,
          mensagem: texto ? `Verso corrigido: ${(visiveis.length ? visiveis : motivos).join(', ')}.` : 'Rótulo retirado.',
          de: linha,
          para: texto || null,
          ...(texto && !visiveis.length && { oculta: true }),
        });
      }
      if (texto) linhas.push(texto);
    }
    // Um parágrafo que era só rótulo ("Refrão:") some; não vira linha em branco.
    if (linhas.length) out.push({ linhas, bold: p.bold });
  }
  return { paragrafos: out, correcoes };
}

// -- Gravação do DOCX padronizado ---------------------------------------------

const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const paragrafoXml = (texto = '', bold = false) =>
  texto
    ? `<w:p><w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${escapar(texto)}</w:t></w:r></w:p>`
    : '<w:p/>';

/**
 * DOCX no padrão: cada canto começa com o marcador, uma linha em branco separa
 * o marcador, as estrofes/refrões e os cantos; refrão em negrito.
 */
export async function gerarDocxPadronizado(cantos: Canto[]): Promise<Uint8Array> {
  const corpo = cantos
    .map((c) => [paragrafoXml(c.marcador), ...c.blocos.map((b) => b.map((l) => paragrafoXml(l.texto, l.bold)).join(''))].join(paragrafoXml()))
    .join(paragrafoXml());

  const zip = new JSZip();
  zip.file('[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
    '</Types>');
  zip.file('_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
    '</Relationships>');
  zip.file('word/document.xml',
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
    corpo +
    '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1701" w:bottom="1417" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr>' +
    '</w:body></w:document>');
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
