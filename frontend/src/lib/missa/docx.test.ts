import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import JSZip from 'jszip';
import { beforeAll, describe, expect, it } from 'vitest';
import { extrairParagrafos, marcadorSugerido } from './docx';

beforeAll(() => {
  // No navegador são nativos; no Node usamos o xmldom.
  Object.assign(globalThis, { DOMParser, XMLSerializer });
});

describe('marcadorSugerido (marcador escrito fora do padrão)', () => {
  it.each([
    ['Ato penitencial', 'CANTO DO ATO PENITENCIAL'],
    ['Aclamação ao Evangelho', 'CANTO DE ACLAMAÇÃO'],
    ['Canto de Comunhão', 'CANTO DE COMUNHÃO'],
    ['Apresentação das Oferendas', 'CANTO DO OFERTÓRIO'],
    ['Comunhão II', 'CANTO DE COMUNHÃO'],
    ['Entrada – Eu venho, Senhor, à tua casa', 'CANTO DE ENTRADA'],
    ['Canto Final: Ide em paz', 'CANTO FINAL'],
    ['Abertura', 'CANTO DE ENTRADA'],
    ['Hino de louvor', 'CANTO DO GLÓRIA'],
    ['SANTO', 'CANTO SANTO'],
    ['Final', 'CANTO FINAL'],
    ['Acender a vela', 'ACENDER A VELA'],
    ['Ascender a vela: Luz de Cristo', 'ACENDER A VELA'],
    ['Coroa do Advento', 'ACENDER A VELA'],
    ['Canto vela do advento', 'ACENDER A VELA'],
    ['Oferendas', 'CANTO DO OFERTÓRIO'],
    ['Canto Extra 1', 'CANTO EXTRA 1'],
    ['Extra 5 - Ave Maria', 'CANTO EXTRA 5'],
  ])('"%s" → %s', (linha, esperado) => {
    expect(marcadorSugerido(linha)).toBe(esperado);
  });

  it.each([
    'Glória a Deus nas alturas',
    'Santo, santo, santo é o Senhor',
    'Vem, Espírito Santo',
    'Veja este link no final',
    'Deus Pai todo-poderoso',
    'AMÉM',
    'Vou acender a vela no altar',
    'Canto Extra 12',
  ])('"%s" é verso, não marcador', (linha) => {
    expect(marcadorSugerido(linha)).toBeNull();
  });
});

// -- Extração a partir de um DOCX mínimo -------------------------------------

async function docx(corpo: string): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('_rels/.rels',
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file('word/document.xml',
    '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:body>' + corpo + '</w:body></w:document>');
  return zip.generateAsync({ type: 'uint8array' });
}

const run = (t: string, bold = false) => `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r>`;
const p = (...conteudo: string[]) => `<w:p>${conteudo.join('')}</w:p>`;

describe('extrairParagrafos', () => {
  it('parágrafo vazio vira linha em branco; quebra suave separa linhas', async () => {
    const paragrafos = await extrairParagrafos(await docx(
      p(run('Verso 1'), '<w:r><w:br/></w:r>', run('Verso 2')) + p() + p(run('Refrão', true)),
    ));
    expect(paragrafos).toEqual([
      { linhas: ['Verso 1', 'Verso 2'], bold: false },
      { linhas: [], bold: false },
      { linhas: ['Refrão'], bold: true },
    ]);
  });

  it('inclui o texto e o negrito de hyperlinks', async () => {
    const [par] = await extrairParagrafos(await docx(p(`<w:hyperlink r:id="rId9">${run('Ide', true)}${run(' em paz', true)}</w:hyperlink>`, run('!'))));
    expect(par).toEqual({ linhas: ['Ide em paz!'], bold: true });
  });

  it('inclui parágrafos de tabelas e content controls, na ordem do documento', async () => {
    const tabela = `<w:tbl><w:tr><w:tc>${p(run('Célula 1'))}</w:tc><w:tc>${p(run('Célula 2'))}</w:tc></w:tr></w:tbl>`;
    const sdt = `<w:sdt><w:sdtContent>${p(run('Dentro do controle'))}</w:sdtContent></w:sdt>`;
    const paragrafos = await extrairParagrafos(await docx(p(run('Antes')) + tabela + sdt + p(run('Depois'))));
    expect(paragrafos.map((x) => x.linhas[0])).toEqual(['Antes', 'Célula 1', 'Célula 2', 'Dentro do controle', 'Depois']);
  });

  it('inclui inserções controladas e ignora exclusões', async () => {
    const [par] = await extrairParagrafos(await docx(p(
      run('Prova de amor '),
      `<w:del w:id="1"><w:r><w:delText>velho </w:delText></w:r></w:del>`,
      `<w:ins w:id="2">${run('maior')}</w:ins>`,
    )));
    expect(par.linhas).toEqual(['Prova de amor maior']);
  });

  it('arquivo que não é DOCX dá erro claro', async () => {
    await expect(extrairParagrafos(new Uint8Array([1, 2, 3]))).rejects.toThrow();
  });
});
