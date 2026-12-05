import { DOMParser, XMLSerializer } from '@xmldom/xmldom';
import { beforeAll, describe, expect, it } from 'vitest';
import { blocosParaLinhas, lerCantos, linhasParaBlocos } from './cantos';
import { extrairParagrafos, type Paragrafo } from './docx';
import { gerarDocxPadronizado, marcadorCorrigido, padronizar, padronizarVerso } from './padronizar';

beforeAll(() => {
  Object.assign(globalThis, { DOMParser, XMLSerializer });
});

/** Linha vazia = parágrafo vazio, `* ` = negrito. */
const doc = (texto: string): Paragrafo[] =>
  texto.split('\n').map((l) => (l.trim() ? { linhas: [l.replace(/^\* /, '')], bold: l.startsWith('* ') } : { linhas: [], bold: false }));

describe('padronizarVerso', () => {
  it.each([
    ['Eu venho,  Senhor', 'Eu venho, Senhor'],
    ['Eu venho,\tSenhor', 'Eu venho, Senhor'],
    ['1. Eu venho, Senhor', 'Eu venho, Senhor'],
    ['2) Eu venho', 'Eu venho'],
    ['Refrão: Eu venho', 'Eu venho'],
    ['Estrofe 2 - Eu venho', 'Eu venho'],
    ['R. Senhor, tende piedade', 'Senhor, tende piedade'],
    ['Aleluia 2x', 'Aleluia (2x)'],
    ['Aleluia (2 X)', 'Aleluia (2x)'],
    ['Aleluia bis', 'Aleluia (Bis)'],
    ['Aleluia (BIS)', 'Aleluia (Bis)'],
    ['Refrão:', ''],
  ])('"%s" → "%s"', (de, para) => {
    expect(padronizarVerso(de).texto).toBe(para);
  });

  it.each(['Eu venho, Senhor (2x)', 'Vem, Senhor! (Bis)', 'Minha bisavó cantava', 'Refrãozinho de criança', 'Eram 12 apóstolos'])(
    'não mexe em "%s"',
    (verso) => {
      expect(padronizarVerso(verso)).toEqual({ texto: verso, motivos: [] });
    },
  );
});

describe('marcadorCorrigido', () => {
  it.each([
    ['Canto do Gloria', 'CANTO DO GLÓRIA'],
    ['canto de comunhão', 'CANTO DE COMUNHÃO'],
    ['Entrada:', 'CANTO DE ENTRADA'],
  ])('"%s" → %s', (linha, marcador) => {
    expect(marcadorCorrigido(linha)).toBe(marcador);
  });
});

describe('padronizar', () => {
  it('corrige marcadores e versos, tira o Cordeiro e os rótulos, e lista as correções', () => {
    const { paragrafos, correcoes } = padronizar(doc([
      'Canto de Entrada', '', '1. Eu venho,  Senhor 2x', '', 'Refrão:', '* Vem, Senhor',
      '', 'Cordeiro de Deus', '', 'Cordeiro de Deus que tirais', '', 'Final', '', 'Ide em paz',
    ].join('\n')));
    const { cantos, apontamentos } = lerCantos(paragrafos);
    expect(apontamentos).toEqual([]);
    expect([...cantos.keys()]).toEqual(['CANTO DE ENTRADA', 'CANTO FINAL']);
    expect(cantos.get('CANTO DE ENTRADA')!.blocos).toEqual([
      [{ texto: 'Eu venho, Senhor (2x)', bold: false }],
      [{ texto: 'Vem, Senhor', bold: true }],
    ]);
    expect(correcoes.map((c) => [c.de, c.para])).toEqual([
      ['Canto de Entrada', 'CANTO DE ENTRADA'],
      ['1. Eu venho,  Senhor 2x', 'Eu venho, Senhor (2x)'],
      ['Refrão:', null],
      ['Cordeiro de Deus', null],
      ['Final', 'CANTO FINAL'],
    ]);
  });

  it('correção de marcador, espaços duplos e repetição fica oculta; as outras aparecem', () => {
    const { correcoes } = padronizar(doc('Entrada\n\nEu  venho\nIde em paz 2x\n1. Senhor  2x\nRefrão:'));
    expect(correcoes.map((c) => [c.mensagem, !!c.oculta])).toEqual([
      ['Marcador escrito fora do padrão.', true],
      ['Verso corrigido: espaços duplos.', true],
      ['Verso corrigido: repetição.', true],
      ['Verso corrigido: numeração ou rótulo.', false],
      ['Rótulo retirado.', false],
    ]);
  });

  it('arquivo já no padrão não tem correções', () => {
    expect(padronizar(doc('CANTO FINAL\n\nIde em paz (2x)\n\n* Aleluia')).correcoes).toEqual([]);
  });

  it('o que precisa de alguém olhar continua como aviso', () => {
    const { apontamentos } = lerCantos(padronizar(doc('CANTO FINAL\nVerso da estrofe\n* Verso do refrão')).paragrafos);
    expect(apontamentos.map((a) => a.mensagem)).toContainEqual(expect.stringMatching(/sem linha em branco/));
  });

  it('verso em maiúsculas não é apontado', () => {
    expect(lerCantos(padronizar(doc('CANTO FINAL\nIDE EM PAZ')).paragrafos).apontamentos).toEqual([]);
  });
});

describe('linhas do editor', () => {
  it('ida e volta entre blocos e linhas', () => {
    const blocos = [[{ texto: 'A', bold: false }, { texto: 'B', bold: false }], [{ texto: 'R', bold: true }]];
    const linhas = blocosParaLinhas(blocos);
    expect(linhas.map((l) => l.texto)).toEqual(['A', 'B', '', 'R']);
    expect(linhasParaBlocos(linhas)).toEqual(blocos);
  });

  it('várias linhas em branco e espaços nas pontas não criam blocos vazios', () => {
    expect(linhasParaBlocos([
      { texto: '', bold: false }, { texto: ' A ', bold: false }, { texto: '', bold: false }, { texto: '  ', bold: false }, { texto: 'B', bold: true },
    ])).toEqual([[{ texto: 'A', bold: false }], [{ texto: 'B', bold: true }]]);
  });
});

describe('gerarDocxPadronizado', () => {
  it('o DOCX gravado é lido de volta com os mesmos cantos, blocos e negrito', async () => {
    const original = lerCantos(doc('CANTO DE ENTRADA\n\nEu venho & volto\n<Senhor>\n\n* Vem, Senhor\n\nCANTO FINAL\n\nIde em paz'));
    const arquivo = await gerarDocxPadronizado([...original.cantos.values()]);
    const relido = lerCantos(await extrairParagrafos(arquivo));
    expect(relido.estrutura).toEqual([]);
    expect([...relido.cantos.entries()]).toEqual([...original.cantos.entries()]);
  });
});
