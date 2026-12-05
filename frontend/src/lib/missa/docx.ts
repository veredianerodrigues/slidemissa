// Leitura do DOCX de cantos no navegador: abre word/document.xml com JSZip e
// devolve os parágrafos com texto e negrito. Lê também texto de hyperlinks,
// tabelas e content controls, e ignora texto excluído no controle de alterações.

import JSZip from 'jszip';

/** Marcadores do padrão, na ordem da missa; os extras, sem lugar fixo, ficam no fim. Precisam ser idênticos aos títulos do modelo. */
export const MARCADORES = [
  'CANTO DE ENTRADA',
  'ACENDER A VELA',
  'CANTO DO ATO PENITENCIAL',
  'CANTO DO GLÓRIA',
  'CANTO DE ACLAMAÇÃO',
  'CANTO DO OFERTÓRIO',
  'CANTO SANTO',
  'CANTO DE COMUNHÃO',
  'CANTO FINAL',
  'CANTO EXTRA 1',
  'CANTO EXTRA 2',
  'CANTO EXTRA 3',
  'CANTO EXTRA 4',
  'CANTO EXTRA 5',
] as const;

export type Marcador = (typeof MARCADORES)[number];

/** Nomes alternativos, usados só para apontar marcadores fora do padrão. */
const KEYWORDS_MAP: [Marcador, string[]][] = [
  ['CANTO DE ENTRADA', ['entrada', 'inicio', 'início', 'abertura', 'procissao', 'procissão', 'canto inicial']],
  ['CANTO DO ATO PENITENCIAL', ['penitencial', 'ato penitencial', 'canto penitencial']],
  ['CANTO DO GLÓRIA', ['gloria', 'glória', 'hino de louvor']],
  ['CANTO DE ACLAMAÇÃO', ['aclamacao', 'aclamação', 'evangelho']],
  ['CANTO DO OFERTÓRIO', ['ofertorio', 'ofertório', 'ofertas', 'oferendas', 'apresentacao das oferendas', 'apresentação das oferendas']],
  ['CANTO SANTO', ['santo', 'hosana']],
  ['CANTO DE COMUNHÃO', ['comunhao', 'comunhão', 'hino de comunhão']],
  ['CANTO FINAL', ['final', 'saida', 'saída', 'envio', 'despedida', 'canto final']],
  ['ACENDER A VELA', ['acender a vela', 'ascender a vela', 'coroa do advento', 'vela do advento']],
  ['CANTO EXTRA 1', ['extra 1']],
  ['CANTO EXTRA 2', ['extra 2']],
  ['CANTO EXTRA 3', ['extra 3']],
  ['CANTO EXTRA 4', ['extra 4']],
  ['CANTO EXTRA 5', ['extra 5']],
];

/**
 * Outros títulos aceitos no slide do modelo (.pptx), em maiúsculas, para o mesmo
 * canto. A grafia antiga continua valendo para os modelos já prontos.
 */
export const TITULOS_ALTERNATIVOS: Partial<Record<Marcador, string[]>> = {
  'ACENDER A VELA': ['COROA DO ADVENTO', 'CANTO VELA DO ADVENTO', 'ASCENDER A VELA'],
};

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const PKG_RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const REL_OFFICE_DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument';

/** Um parágrafo do Word. Quebras suaves (Shift+Enter) viram linhas separadas. */
export interface Paragrafo {
  linhas: string[];
  bold: boolean;
}

export function normalizar(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{Mn}/gu, '');
}

function filhos(el: Element, nome: string): Element[] {
  const out: Element[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1 && (n as Element).namespaceURI === W && (n as Element).localName === nome) out.push(n as Element);
  }
  return out;
}

/** ST_OnOff do OOXML: <w:b/> = true; w:val="0|false|off" = false. */
function negrito(r: Element): boolean {
  const rPr = filhos(r, 'rPr')[0];
  const b = rPr && filhos(rPr, 'b')[0];
  if (!b) return false;
  const val = b.getAttributeNS(W, 'val');
  return !val || !['0', 'false', 'off'].includes(val);
}

/** Texto de um run: w:t, w:tab → \t, w:br/w:cr → \n. */
function textoDoRun(r: Element): string {
  let t = '';
  for (let n = r.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1 || (n as Element).namespaceURI !== W) continue;
    const nome = (n as Element).localName;
    if (nome === 't') t += n.textContent ?? '';
    else if (nome === 'tab') t += '\t';
    else if (nome === 'br' || nome === 'cr') t += '\n';
  }
  return t;
}

/** Parágrafos em ordem de leitura, incluindo os de tabelas e content controls. */
function paragrafosXml(container: Element): Element[] {
  const out: Element[] = [];
  for (let n = container.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1 || (n as Element).namespaceURI !== W) continue;
    const el = n as Element;
    if (el.localName === 'p') out.push(el);
    else if (['tbl', 'tr', 'tc', 'sdt', 'sdtContent', 'customXml'].includes(el.localName)) out.push(...paragrafosXml(el));
  }
  return out;
}

/** Elementos inline que envolvem runs visíveis. */
const CONTEINERES_DE_RUN = ['hyperlink', 'ins', 'moveTo', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'customXml'];

/** Runs do parágrafo, incluindo os de hyperlinks etc. Texto excluído (w:del, w:moveFrom) fica de fora. */
function runsDoParagrafo(el: Element): Element[] {
  const out: Element[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType !== 1 || (n as Element).namespaceURI !== W) continue;
    const filho = n as Element;
    if (filho.localName === 'r') out.push(filho);
    else if (CONTEINERES_DE_RUN.includes(filho.localName)) out.push(...runsDoParagrafo(filho));
  }
  return out;
}

async function caminhoDocumentoPrincipal(zip: JSZip): Promise<string> {
  const rels = await zip.file('_rels/.rels')?.async('string');
  if (rels) {
    const doc = new DOMParser().parseFromString(rels, 'application/xml');
    for (const el of Array.from(doc.getElementsByTagNameNS(PKG_RELS, 'Relationship'))) {
      if (el.getAttribute('Type') === REL_OFFICE_DOC) return el.getAttribute('Target')!.replace(/^\//, '');
    }
  }
  return 'word/document.xml';
}

/**
 * Parágrafos do documento. Um parágrafo vazio tem `linhas: []` (é a linha em
 * branco que separa estrofes, refrões e cantos). O negrito do parágrafo é o
 * da maioria dos seus runs com texto.
 */
export async function extrairParagrafos(docx: ArrayBuffer | Uint8Array | Blob): Promise<Paragrafo[]> {
  const zip = await JSZip.loadAsync(docx);
  const caminho = await caminhoDocumentoPrincipal(zip);
  const xml = await zip.file(caminho)?.async('string');
  if (xml === undefined) throw new Error(`O arquivo não parece ser um DOCX válido (falta ${caminho}).`);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const body = filhos(doc.documentElement, 'body')[0];
  if (!body) throw new Error('O arquivo não parece ser um DOCX válido (sem corpo do documento).');

  return paragrafosXml(body).map((p) => {
    const runs = runsDoParagrafo(p);
    const texto = runs.map(textoDoRun).join('');
    const linhas = texto.split('\n').map((l) => l.trim()).filter(Boolean);
    // O negrito conta só os runs com texto (um run de quebra de linha não tem formatação relevante)
    const comTexto = runs.filter((r) => textoDoRun(r).trim());
    const bold = comTexto.length > 0 && comTexto.filter(negrito).length > comTexto.length / 2;
    return { linhas, bold };
  });
}

/** Marcador do padrão sugerido por um nome alternativo ("Entrada" → CANTO DE ENTRADA). */
export function matchKeyword(texto: string): Marcador | null {
  const norm = normalizar(texto);
  for (const [marcador, keywords] of KEYWORDS_MAP) {
    for (const kw of keywords) {
      if (new RegExp(`(^|[^\\p{L}])${normalizar(kw)}([^\\p{L}\\p{N}]|$)`, 'u').test(norm)) return marcador;
    }
  }
  return null;
}

/** Palavras que podem compor um título além das keywords ("Canto de", "Rito da"...). */
const PALAVRAS_CONECTORAS = ['canto', 'cantico', 'hino', 'rito', 'ritos', 'momento', 'de', 'do', 'da', 'dos', 'das', 'ao', 'aos', 'a', 'o', 'e', 'para'];

const tokens = (s: string) => normalizar(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

const PALAVRAS_DE_TITULO = new Set([
  ...PALAVRAS_CONECTORAS,
  ...KEYWORDS_MAP.flatMap(([titulo, kws]) => [...tokens(titulo), ...kws.flatMap(tokens)]),
]);

/** Separador entre título e nome do canto: "Entrada – Eu venho, Senhor", "ENTRADA: Eu venho". */
const SEPARADOR_RE = /\s*:\s*|\s+[-–—|]\s+/;

/**
 * Se a linha parece um marcador de canto escrito fora do padrão ("Canto de
 * Entrada", "ENTRADA:", "Comunhão II"), devolve o marcador correspondente.
 * Um verso como "Glória a Deus nas alturas" tem keyword mas outras palavras,
 * então não é considerado marcador.
 */
export function marcadorSugerido(linha: string): Marcador | null {
  const texto = linha.trim();
  if (!texto || [...texto].length > 60) return null;
  const cabeca = texto.split(SEPARADOR_RE)[0];
  const marcador = matchKeyword(cabeca);
  if (!marcador || /[.!?,]/.test(cabeca)) return null;
  const soTitulo = tokens(cabeca).every((t) => PALAVRAS_DE_TITULO.has(t) || /^(\d+|[ivx]+)$/.test(t));
  return soTitulo ? marcador : null;
}
