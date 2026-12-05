// Geração do PPTX no navegador. O .pptx é um ZIP de XMLs (OOXML): abrimos o
// modelo (rito) com JSZip e editamos o XML diretamente - presentation.xml
// (ordem dos slides), os .rels (ligações entre partes) e [Content_Types].xml.
//
// Regra (seção 5 do padrão): a letra de cada canto entra NO LUGAR do slide de
// título do canto no modelo; cada slide tem até dois versos, em Verdana, com
// refrão em negrito e estrofe normal. Os slides fixos mantêm a ordem do modelo.

import JSZip from 'jszip';
import { MARCADORES, TITULOS_ALTERNATIVOS, type Marcador } from './docx';
import type { Slide } from './cantos';

const NS = {
  p: 'http://schemas.openxmlformats.org/presentationml/2006/main',
  a: 'http://schemas.openxmlformats.org/drawingml/2006/main',
  r: 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
  rels: 'http://schemas.openxmlformats.org/package/2006/relationships',
  ct: 'http://schemas.openxmlformats.org/package/2006/content-types',
};
const REL_SLIDE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide';
const REL_LAYOUT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout';
const REL_NOTES = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide';
const CT_SLIDE = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';

const TEXT_COLOR = '000000';
const BG_COLOR = 'FFFFFF';
const FONT_NAME = 'Verdana';
/** Tamanho da fonte da letra; diminui só quando dois versos longos não cabem no slide. */
const FONTE_MAX = 55;
const FONTE_MIN = 32;
/** Índice do layout usado nos slides novos (no modelo padrão, "Em Branco"). */
const LAYOUT_INDEX = 6;
/** Margem interna da caixa de texto, em cada lado (EMU; 360000 EMU = 1 cm). */
const MARGEM_EMU = 0.5 * 360000;

/** Tamanho do slide do modelo, em EMU. A caixa de texto ocupa o slide todo. */
interface Tamanho { largura: number; altura: number }

export interface ResultadoGeracao {
  ok: boolean;
  msg: string;
  arquivo?: Uint8Array;
}

export type Log = (msg: string) => void;

export interface OpcoesGeracao {
  log?: Log;
  /** Cantos a retirar: o slide de título sai e a letra não entra. */
  ocultar?: Iterable<Marcador>;
}

/** Slide de título de canto encontrado no modelo. */
export interface TituloNoRito {
  marcador: Marcador;
  /** Posição (1-based) do slide no modelo. */
  slide: number;
}

type Arquivo = ArrayBuffer | Uint8Array | Blob;

// -- Utilitários de XML / pacote ---------------------------------------------

async function lerXml(zip: JSZip, caminho: string): Promise<Document> {
  const f = zip.file(caminho);
  if (!f) throw new Error(`Parte ausente no PPTX: ${caminho}`);
  return new DOMParser().parseFromString(await f.async('string'), 'application/xml');
}

function gravarXml(zip: JSZip, caminho: string, doc: Document): void {
  let xml = new XMLSerializer().serializeToString(doc);
  if (!xml.startsWith('<?xml')) xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + xml;
  zip.file(caminho, xml);
}

function filhos(el: Element, ns: string, nome: string): Element[] {
  const out: Element[] = [];
  for (let n = el.firstChild; n; n = n.nextSibling) {
    if (n.nodeType === 1 && (n as Element).namespaceURI === ns && (n as Element).localName === nome) out.push(n as Element);
  }
  return out;
}

const filho = (el: Element | undefined, ns: string, nome: string): Element | undefined =>
  el ? filhos(el, ns, nome)[0] : undefined;

function dirDe(caminho: string): string {
  const i = caminho.lastIndexOf('/');
  return i === -1 ? '' : caminho.slice(0, i);
}

function resolver(base: string, alvo: string): string {
  if (alvo.startsWith('/')) return alvo.slice(1);
  const partes = base ? base.split('/') : [];
  for (const seg of alvo.split('/')) {
    if (seg === '..') partes.pop();
    else if (seg !== '.') partes.push(seg);
  }
  return partes.join('/');
}

function caminhoRelativo(deDir: string, para: string): string {
  const a = deDir.split('/');
  const b = para.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...Array(a.length - i).fill('..'), ...b.slice(i)].join('/');
}

const caminhoRels = (parte: string) => `${dirDe(parte)}/_rels/${parte.split('/').pop()}.rels`;

interface Rel { id: string; type: string; caminho: string }

async function lerRels(zip: JSZip, parte: string): Promise<{ doc: Document; rels: Map<string, Rel> }> {
  const doc = await lerXml(zip, caminhoRels(parte));
  const rels = new Map<string, Rel>();
  for (const el of filhos(doc.documentElement, NS.rels, 'Relationship')) {
    if (el.getAttribute('TargetMode') === 'External') continue;
    const id = el.getAttribute('Id')!;
    rels.set(id, { id, type: el.getAttribute('Type')!, caminho: resolver(dirDe(parte), el.getAttribute('Target')!) });
  }
  return { doc, rels };
}

const rId = (el: Element) => el.getAttributeNS(NS.r, 'id') ?? '';

function escaparXml(s: string): string {
  return s
    // Caracteres de controle são proibidos em XML
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// -- Leitura do modelo -------------------------------------------------------

/** Texto dos shapes de nível superior do slide. */
function textoDoSlide(slide: Document): string {
  const spTree = filho(filho(slide.documentElement, NS.p, 'cSld'), NS.p, 'spTree');
  if (!spTree) return '';
  const partes: string[] = [];
  for (const sp of filhos(spTree, NS.p, 'sp')) {
    const txBody = filho(sp, NS.p, 'txBody');
    if (!txBody) continue;
    for (const par of filhos(txBody, NS.a, 'p')) {
      let t = '';
      for (let n = par.firstChild; n; n = n.nextSibling) {
        if (n.nodeType !== 1) continue;
        const el = n as Element;
        if (el.namespaceURI !== NS.a) continue;
        if (el.localName === 'r' || el.localName === 'fld') t += filho(el, NS.a, 't')?.textContent ?? '';
        else if (el.localName === 'br') t += ' ';
      }
      if (t.trim()) partes.push(t.trim());
    }
  }
  return partes.join(' ');
}

/**
 * Texto comparável: sem acentos e com espaços simples ("CANTO DO GLORIA" = "CANTO DO GLÓRIA").
 * Maiúsculas NÃO são toleradas: pelo padrão, o nome do canto é sempre em maiúsculas.
 */
const comparavel = (s: string) => s.normalize('NFD').replace(/\p{Mn}/gu, '').replace(/\s+/g, ' ').trim();

const MARCADOR_POR_TEXTO = new Map<string, Marcador>(
  MARCADORES.flatMap((m) => [m, ...(TITULOS_ALTERNATIVOS[m] ?? [])].map((t) => [comparavel(t), m] as const)),
);

/** Marcador do slide, se o texto dele for o de um marcador em maiúsculas (acentos e espaços são tolerados). */
function marcadorDoSlide(slide: Document): Marcador | null {
  return MARCADOR_POR_TEXTO.get(comparavel(textoDoSlide(slide))) ?? null;
}

/** Cor de fundo sólida RGB do slide; branco nos demais casos. */
function corDeFundo(slide: Document): string {
  const cSld = filho(slide.documentElement, NS.p, 'cSld');
  const srgb = filho(filho(filho(filho(cSld, NS.p, 'bg'), NS.p, 'bgPr'), NS.a, 'solidFill'), NS.a, 'srgbClr');
  return srgb?.getAttribute('val')?.toUpperCase() ?? BG_COLOR;
}

interface Modelo {
  zip: JSZip;
  pres: Document;
  presRelsDoc: Document;
  presRels: Map<string, Rel>;
  sldIdLst: Element;
  sldIds: Element[];
  /** Marcador de cada slide do modelo (null nos slides fixos). */
  marcadores: (Marcador | null)[];
}

const PRES = 'ppt/presentation.xml';

async function abrirModelo(rito: Arquivo): Promise<Modelo> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(rito);
  } catch {
    throw new Error('O modelo não parece ser um arquivo .pptx válido.');
  }
  const pres = await lerXml(zip, PRES);
  const { doc: presRelsDoc, rels: presRels } = await lerRels(zip, PRES);
  const sldIdLst = filho(pres.documentElement, NS.p, 'sldIdLst');
  if (!sldIdLst) throw new Error('O modelo não tem slides.');
  const sldIds = filhos(sldIdLst, NS.p, 'sldId');
  const marcadores: (Marcador | null)[] = [];
  for (const sldId of sldIds) {
    const rel = presRels.get(rId(sldId));
    marcadores.push(rel ? marcadorDoSlide(await lerXml(zip, rel.caminho)) : null);
  }
  return { zip, pres, presRelsDoc, presRels, sldIdLst, sldIds, marcadores };
}

/** Slides de título de canto do modelo, na ordem em que aparecem. */
export async function listarTitulosDoRito(rito: Arquivo): Promise<TituloNoRito[]> {
  const { marcadores } = await abrirModelo(rito);
  return marcadores.flatMap((marcador, i) => (marcador ? [{ marcador, slide: i + 1 }] : []));
}

// -- Criação do slide de letra -----------------------------------------------

/** Linhas que o texto ocupa na caixa (estimativa calibrada para Verdana). */
function linhasOcupadas(slide: Slide, fontePt: number, larguraEmu: number): number {
  return slide.reduce((acc, { texto, bold }) => {
    const charsPorLinha = larguraEmu / (fontePt * (bold ? 0.65 : 0.6) * 12700);
    return acc + Math.max(1, Math.ceil([...texto].length / charsPorLinha));
  }, 0);
}

function tamanhoDaFonte(slide: Slide, { largura, altura }: Tamanho): number {
  const larguraUtil = largura - 2 * MARGEM_EMU;
  const alturaUtil = altura - 2 * MARGEM_EMU;
  for (let fonte = FONTE_MAX; fonte > FONTE_MIN; fonte -= 1) {
    const cabem = Math.trunc(alturaUtil / (fonte * 1.25 * 12700));
    if (linhasOcupadas(slide, fonte, larguraUtil) <= cabem) return fonte;
  }
  return FONTE_MIN;
}

function xmlSlideLetra(slide: Slide, corFundo: string, tamanho: Tamanho): string {
  const sz = tamanhoDaFonte(slide, tamanho) * 100;
  const paragrafos = slide
    .map(
      ({ texto, bold }) =>
        `<a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="pt-BR" sz="${sz}" b="${bold ? 1 : 0}" dirty="0">` +
        `<a:solidFill><a:srgbClr val="${TEXT_COLOR}"/></a:solidFill><a:latin typeface="${FONT_NAME}"/>` +
        `</a:rPr><a:t>${escaparXml(texto)}</a:t></a:r></a:p>`,
    )
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    `<p:sld xmlns:a="${NS.a}" xmlns:r="${NS.r}" xmlns:p="${NS.p}"><p:cSld>` +
    `<p:bg><p:bgPr><a:solidFill><a:srgbClr val="${corFundo}"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>` +
    '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>' +
    '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>' +
    '<p:sp><p:nvSpPr><p:cNvPr id="2" name="TextBox 1"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>' +
    `<p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${tamanho.largura}" cy="${tamanho.altura}"/></a:xfrm>` +
    '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr>' +
    `<p:txBody><a:bodyPr wrap="square" lIns="${MARGEM_EMU}" tIns="${MARGEM_EMU}" rIns="${MARGEM_EMU}" bIns="${MARGEM_EMU}" rtlCol="0" anchor="ctr"><a:normAutofit/></a:bodyPr><a:lstStyle/>${paragrafos}</p:txBody>` +
    '</p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'
  );
}

function xmlRelsSlide(caminhoSlide: string, caminhoLayout: string): string {
  const alvo = caminhoRelativo(dirDe(caminhoSlide), caminhoLayout);
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
    `<Relationships xmlns="${NS.rels}"><Relationship Id="rId1" Type="${REL_LAYOUT}" Target="${alvo}"/></Relationships>`
  );
}

/**
 * Apaga um slide do pacote: a parte, seus .rels, a anotação (notesSlide) que só
 * ele usa, os Overrides em [Content_Types].xml e a relação na apresentação.
 */
async function removerSlide(zip: JSZip, caminho: string, presRelsDoc: Document, relId: string, ctDoc: Document): Promise<void> {
  const apagarParte = (parte: string) => {
    zip.remove(parte);
    zip.remove(caminhoRels(parte));
    for (const ov of filhos(ctDoc.documentElement, NS.ct, 'Override')) {
      if (ov.getAttribute('PartName') === '/' + parte) ctDoc.documentElement.removeChild(ov);
    }
  };
  if (zip.file(caminhoRels(caminho))) {
    const { rels } = await lerRels(zip, caminho);
    for (const rel of rels.values()) if (rel.type === REL_NOTES) apagarParte(rel.caminho);
  }
  apagarParte(caminho);
  for (const el of filhos(presRelsDoc.documentElement, NS.rels, 'Relationship')) {
    if (el.getAttribute('Id') === relId) presRelsDoc.documentElement.removeChild(el);
  }
}

// -- Geração -----------------------------------------------------------------

/**
 * Monta a apresentação: cada slide de título de canto do modelo é trocado
 * pelos slides da letra. Canto em `ocultar` tem o título removido; canto sem
 * letra mantém o slide de título como está.
 */
export async function gerarApresentacao(
  letras: Map<Marcador, Slide[]>,
  rito: Arquivo,
  { log = () => {}, ocultar = [] }: OpcoesGeracao = {},
): Promise<ResultadoGeracao> {
  try {
    const { zip, pres, presRelsDoc, presRels, sldIdLst, sldIds, marcadores } = await abrirModelo(rito);
    log(`Modelo com ${sldIds.length} slides`);
    if (!marcadores.some(Boolean)) {
      return { ok: false, msg: 'Nenhum slide de título de canto foi encontrado no modelo.' };
    }

    const sldSz = filho(pres.documentElement, NS.p, 'sldSz')!;
    const tamanho: Tamanho = { largura: Number(sldSz.getAttribute('cx')), altura: Number(sldSz.getAttribute('cy')) };

    // Layout dos slides novos: layout[6] do primeiro master
    const masterRef = filho(filho(pres.documentElement, NS.p, 'sldMasterIdLst'), NS.p, 'sldMasterId');
    const masterPath = presRels.get(masterRef ? rId(masterRef) : '')?.caminho;
    if (!masterPath) throw new Error('O modelo não tem slide mestre.');
    const master = await lerXml(zip, masterPath);
    const { rels: masterRels } = await lerRels(zip, masterPath);
    const layouts = filhos(filho(master.documentElement, NS.p, 'sldLayoutIdLst')!, NS.p, 'sldLayoutId')
      .map((el) => masterRels.get(rId(el))!.caminho);
    const layoutPath = layouts[LAYOUT_INDEX] ?? layouts[layouts.length - 1];

    // Próximos números livres: arquivo de slide, rId e id de slide
    let proxSlide = 1 + Math.max(0, ...Object.keys(zip.files).map((f) => Number(/^ppt\/slides\/slide(\d+)\.xml$/.exec(f)?.[1] ?? 0)));
    let proxRid = 1 + Math.max(0, ...filhos(presRelsDoc.documentElement, NS.rels, 'Relationship').map((e) => Number(/^rId(\d+)$/.exec(e.getAttribute('Id') ?? '')?.[1] ?? 0)));
    let proxSldId = Math.max(255, ...sldIds.map((e) => Number(e.getAttribute('id')))) + 1;

    const ctDoc = await lerXml(zip, '[Content_Types].xml');

    const criarSlide = (slide: Slide, corFundo: string): Element => {
      const caminho = `ppt/slides/slide${proxSlide++}.xml`;
      zip.file(caminho, xmlSlideLetra(slide, corFundo, tamanho));
      zip.file(caminhoRels(caminho), xmlRelsSlide(caminho, layoutPath));

      const ov = ctDoc.createElementNS(NS.ct, 'Override');
      ov.setAttribute('PartName', '/' + caminho);
      ov.setAttribute('ContentType', CT_SLIDE);
      ctDoc.documentElement.appendChild(ov);

      const id = `rId${proxRid++}`;
      const rel = presRelsDoc.createElementNS(NS.rels, 'Relationship');
      rel.setAttribute('Id', id);
      rel.setAttribute('Type', REL_SLIDE);
      rel.setAttribute('Target', caminhoRelativo(dirDe(PRES), caminho));
      presRelsDoc.documentElement.appendChild(rel);

      const sldId = pres.createElementNS(NS.p, 'p:sldId');
      sldId.setAttribute('id', String(proxSldId++));
      sldId.setAttributeNS(NS.r, 'r:id', id);
      return sldId;
    };

    const ocultos = new Set(ocultar);
    const novaOrdem: Element[] = [];
    let inseridos = 0;
    let removidos = 0;
    for (let i = 0; i < sldIds.length; i++) {
      const sldId = sldIds[i];
      const marcador = marcadores[i];
      const letra = marcador ? letras.get(marcador) : undefined;
      const caminhoTitulo = presRels.get(rId(sldId))?.caminho;

      if (!marcador || !caminhoTitulo || (!ocultos.has(marcador) && !letra?.length)) {
        if (marcador && !ocultos.has(marcador)) log(`[${marcador}] sem letra: o slide de título fica como está`);
        novaOrdem.push(sldId);
        continue;
      }

      const corFundo = corDeFundo(await lerXml(zip, caminhoTitulo));
      await removerSlide(zip, caminhoTitulo, presRelsDoc, rId(sldId), ctDoc);
      removidos++;
      if (ocultos.has(marcador)) {
        log(`[${marcador}] retirado`);
        continue;
      }
      for (const slide of letra!) novaOrdem.push(criarSlide(slide, corFundo));
      inseridos += letra!.length;
      log(`[${marcador}] ${letra!.length} slide(s) de letra`);
    }

    for (const el of sldIds) sldIdLst.removeChild(el);
    for (const el of novaOrdem) sldIdLst.appendChild(el);

    gravarXml(zip, PRES, pres);
    gravarXml(zip, caminhoRels(PRES), presRelsDoc);
    gravarXml(zip, '[Content_Types].xml', ctDoc);

    const arquivo = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
    const msg = `${inseridos} slides de letra no lugar de ${removidos} título(s). Total final: ${novaOrdem.length} slides.`;
    log(msg);
    return { ok: true, msg, arquivo };
  } catch (e) {
    return { ok: false, msg: 'Erro: ' + (e instanceof Error ? e.message : String(e)) };
  }
}
