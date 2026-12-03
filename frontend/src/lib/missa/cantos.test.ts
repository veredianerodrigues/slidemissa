import { describe, expect, it } from 'vitest';
import { lerCantos, ordenarMarcadores, slidesDoCanto, type Canto } from './cantos';
import type { Paragrafo } from './docx';

/** Monta parágrafos a partir de um texto: linha vazia = parágrafo vazio, `*` = negrito. */
const doc = (texto: string): Paragrafo[] =>
  texto.split('\n').map((l) => (l.trim() ? { linhas: [l.replace(/^\* /, '')], bold: l.startsWith('* ') } : { linhas: [], bold: false }));

const textos = (slides: { texto: string; bold: boolean }[][]) =>
  slides.map((s) => s.map((l) => (l.bold ? '* ' : '') + l.texto));

describe('ordenarMarcadores', () => {
  it('mantém a ordem do arquivo, inclusive a dos extras', () => {
    const arquivo = ['CANTO DE ENTRADA', 'CANTO EXTRA 1', 'ASCENDER A VELA', 'CANTO FINAL'] as const;
    expect(ordenarMarcadores(arquivo, arquivo, [])).toEqual([...arquivo]);
  });

  it('canto escrito na prévia entra no lugar dele na missa', () => {
    const arquivo = ['CANTO DE ENTRADA', 'CANTO DO ATO PENITENCIAL'] as const;
    expect(ordenarMarcadores(['CANTO DO ATO PENITENCIAL', 'ASCENDER A VELA', 'CANTO DE ENTRADA'], arquivo, []))
      .toEqual(['CANTO DE ENTRADA', 'ASCENDER A VELA', 'CANTO DO ATO PENITENCIAL']);
  });

  it('a ordem do modelo decide o lugar do canto escrito na prévia', () => {
    expect(ordenarMarcadores(['CANTO DE ENTRADA', 'CANTO FINAL', 'CANTO EXTRA 1'], ['CANTO DE ENTRADA', 'CANTO FINAL'], ['CANTO DE ENTRADA', 'CANTO EXTRA 1', 'CANTO FINAL']))
      .toEqual(['CANTO DE ENTRADA', 'CANTO EXTRA 1', 'CANTO FINAL']);
  });

  it('canto apagado sai da lista', () => {
    expect(ordenarMarcadores(['CANTO FINAL'], ['CANTO DE ENTRADA', 'CANTO FINAL'], [])).toEqual(['CANTO FINAL']);
  });
});

describe('lerCantos', () => {
  it.each(['ASCENDER A VELA', ...[1, 2, 3, 4, 5].map((n) => `CANTO EXTRA ${n}`)])('%s é um canto, separado do anterior', (marcador) => {
    const { cantos, apontamentos } = lerCantos(doc(`CANTO DE ENTRADA

Eu venho

${marcador}

Luz de Cristo`));
    expect([...cantos.keys()]).toEqual(['CANTO DE ENTRADA', marcador]);
    expect(apontamentos).toEqual([]);
  });

  it('separa os cantos pelos marcadores e os blocos pelas linhas em branco', () => {
    const { cantos, apontamentos } = lerCantos(doc([
      'CANTO DE ENTRADA', '', 'Verso 1', 'Verso 2', '', '* Coro', '', 'CANTO FINAL', '', '* Ide em paz',
    ].join('\n')));
    expect([...cantos.keys()]).toEqual(['CANTO DE ENTRADA', 'CANTO FINAL']);
    expect(cantos.get('CANTO DE ENTRADA')!.blocos).toHaveLength(2);
    expect(apontamentos).toEqual([]);
  });

  it('marcador fora do padrão é erro; a letra dele é conferida como desse canto, não do anterior', () => {
    const { cantos, apontamentos } = lerCantos(doc('CANTO DE ENTRADA\nVerso\n\nCanto de Comunhão\nOutro  verso'));
    expect(apontamentos).toContainEqual(expect.objectContaining({
      gravidade: 'erro', canto: 'CANTO DE COMUNHÃO', trecho: 'Canto de Comunhão',
    }));
    expect(apontamentos).toContainEqual(expect.objectContaining({ canto: 'CANTO DE COMUNHÃO', trecho: 'Outro  verso' }));
    expect(cantos.get('CANTO DE ENTRADA')!.blocos.flat().map((l) => l.texto)).toEqual(['Verso']);
  });

  it('Cordeiro de Deus é erro e o texto dele não entra no canto anterior', () => {
    const { cantos, apontamentos } = lerCantos(doc('CANTO SANTO\nSanto, santo\n\nCORDEIRO DE DEUS\nCordeiro\n\nCANTO FINAL\nIde'));
    expect(apontamentos.some((a) => a.gravidade === 'erro' && /Cordeiro/.test(a.mensagem))).toBe(true);
    expect(cantos.get('CANTO SANTO')!.blocos.flat().map((l) => l.texto)).toEqual(['Santo, santo']);
    expect(cantos.get('CANTO FINAL')!.blocos.flat().map((l) => l.texto)).toEqual(['Ide']);
  });

  it('marcador repetido é erro; texto antes do primeiro marcador é aviso', () => {
    const { apontamentos } = lerCantos(doc('Missa do 1º domingo\n\nCANTO FINAL\nA\n\nCANTO FINAL\nB'));
    expect(apontamentos.map((a) => a.gravidade).sort()).toEqual(['aviso', 'erro']);
  });

  it('arquivo sem nenhum marcador é erro', () => {
    expect(lerCantos(doc('Só letra\nsem marcador')).apontamentos.map((a) => a.gravidade)).toContain('erro');
  });

  it.each([
    ['1. Eu venho, Senhor', /Numeração/],
    ['Refrão: Eu venho', /Numeração/],
    ['Eu venho,  Senhor', /Espaços duplos/],
    ['Eu venho, Senhor 2x', /Repetição/],
    ['Eu venho, Senhor bis', /Repetição/],
    ['Eu venho & Senhor', /Caractere especial/],
  ])('aponta "%s"', (verso, regra) => {
    const { apontamentos } = lerCantos(doc(`CANTO DE ENTRADA\n${verso}`));
    expect(apontamentos.map((a) => a.mensagem)).toContainEqual(expect.stringMatching(regra));
    expect(apontamentos.every((a) => a.gravidade === 'aviso')).toBe(true);
  });

  it('não aponta versos no padrão', () => {
    const { apontamentos } = lerCantos(doc('CANTO DE ENTRADA\nEu venho, Senhor, à tua casa (2x)\nVem, Senhor! (Bis)\n\n* Ó Deus, “bendito” seja – amém…'));
    expect(apontamentos).toEqual([]);
  });

  it('estrofe e refrão sem linha em branco entre eles é aviso (exceto no Ato Penitencial)', () => {
    expect(lerCantos(doc('CANTO DE ENTRADA\nVerso da estrofe\n* Verso do coro')).apontamentos).toHaveLength(1);
    expect(lerCantos(doc('CANTO DO ATO PENITENCIAL\nSenhor, que viestes salvar\n* Senhor, tende piedade de nós')).apontamentos).toEqual([]);
  });
});

describe('slidesDoCanto', () => {
  const canto = (marcador: Canto['marcador'], texto: string) => lerCantos(doc(`${marcador}\n${texto}`)).cantos.get(marcador)!;

  it('até dois versos por slide; bloco ímpar termina com um verso só', () => {
    expect(textos(slidesDoCanto(canto('CANTO DE ENTRADA', 'A\nB\nC\n\n* R1\n* R2')))).toEqual([
      ['A', 'B'], ['C'], ['* R1', '* R2'],
    ]);
  });

  it('trecho de exatamente quatro versos curtos fica num slide só', () => {
    const quatro = 'Uma entre todas foi a escolhida,\nfoste tu, Maria, a serva preferida,\nMãe do meu Senhor,\nMãe do meu Salvador.';
    expect(slidesDoCanto(canto('CANTO FINAL', quatro))).toHaveLength(1);
    // Um verso com mais de 40 caracteres: volta a dividir de dois em dois
    expect(slidesDoCanto(canto('CANTO FINAL', quatro.replace('Mãe do meu Senhor,', 'Mãe do meu Senhor e Rei de toda a criação,')))).toHaveLength(2);
    // Cinco versos curtos: dois em dois
    expect(slidesDoCanto(canto('CANTO FINAL', 'A\nB\nC\nD\nE'))).toHaveLength(3);
    // Estrofe de 2 + refrão de 2 no mesmo bloco não se juntam
    expect(slidesDoCanto(canto('CANTO FINAL', 'A\nB\n* R1\n* R2'))).toHaveLength(2);
  });

  it('estrofe e refrão não dividem o mesmo slide', () => {
    expect(textos(slidesDoCanto(canto('CANTO DE ENTRADA', 'A\n* R1\n* R2')))).toEqual([['A'], ['* R1', '* R2']]);
  });

  it('no Ato Penitencial, invocação e resposta ficam juntas', () => {
    expect(textos(slidesDoCanto(canto('CANTO DO ATO PENITENCIAL', 'Senhor, que viestes\n* Tende piedade\n\nCristo, que viestes\n* Tende piedade')))).toEqual([
      ['Senhor, que viestes', '* Tende piedade'],
      ['Cristo, que viestes', '* Tende piedade'],
    ]);
  });
});
