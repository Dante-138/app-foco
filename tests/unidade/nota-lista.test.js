import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LINHAS_DA_PREVIA,
  combinaComABusca,
  comNiveis,
  emOrdemDeCartoes,
  juntarComACima,
  marcasQueMudaram,
  marcasValidas,
  previa,
  recuar,
  tirarRecuo,
} from '../../www/js/nucleo/nota-lista.js';

const secao = (id, texto = id) => ({ id, tipo: 'secao', texto, hora: null, habitoId: null });
const item = (id, texto = id, extra = {}) => ({
  id,
  tipo: 'item',
  texto,
  hora: null,
  habitoId: null,
  ...extra,
});
const ids = (lista) => lista.map((i) => i.id);

// solto | ACORDAR: a, b | SAIR: c
const ROTINA = [item('solto'), secao('ACORDAR'), item('a'), item('b'), secao('SAIR'), item('c')];

test('níveis: seção e item solto são principais; item de seção é subitem', () => {
  assert.deepEqual(
    comNiveis(ROTINA).map(({ item: linha, nivel }) => [linha.id, nivel]),
    [
      ['solto', 0],
      ['ACORDAR', 0],
      ['a', 1],
      ['b', 1],
      ['SAIR', 0],
      ['c', 1],
    ],
  );
  assert.deepEqual(comNiveis([]), []);
});

test('recuar a seção: vira item da seção de cima e os itens dela vão junto', () => {
  const comHora = [secao('ACORDAR'), item('a'), secao('s', '7:00 Sair de casa'), item('b')];
  const depois = recuar(comHora, 's');
  assert.deepEqual(ids(depois), ['ACORDAR', 'a', 's', 'b']);
  assert.deepEqual(depois[2], {
    id: 's',
    tipo: 'item',
    texto: 'Sair de casa',
    hora: '07:00',
    habitoId: null,
  });
  assert.deepEqual(
    comNiveis(depois).map((l) => l.nivel),
    [0, 1, 1, 1],
  );
  assert.equal(comHora[2].tipo, 'secao'); // a lista recebida não muda
});

test('recuar não mexe no que não tem onde entrar: subitem, item solto, primeira seção, id que não existe', () => {
  for (const id of ['a', 'solto', 'ACORDAR', 'nao-existe']) assert.equal(recuar(ROTINA, id), ROTINA);
});

test('tirar o recuo: o subitem vira seção, leva os de baixo e perde horário e hábito', () => {
  const comHabito = [
    secao('ACORDAR'),
    item('a'),
    item('b', 'Beber água', { hora: '06:30', habitoId: 'agua' }),
    item('c'),
  ];
  const depois = tirarRecuo(comHabito, 'b');
  assert.deepEqual(depois[2], {
    id: 'b',
    tipo: 'secao',
    texto: '06:30 Beber água',
    hora: null,
    habitoId: null,
  });
  assert.deepEqual(
    comNiveis(depois).map((l) => l.nivel),
    [0, 1, 0, 1],
  );
});

test('tirar o recuo não mexe no que já é principal', () => {
  for (const id of ['solto', 'ACORDAR', 'nao-existe']) assert.equal(tirarRecuo(ROTINA, id), ROTINA);
});

test('juntar com a de cima: o texto vai para o fim da linha de cima, que fica com id e hábito', () => {
  const rotina = [
    secao('ACORDAR'),
    item('a', 'Levantar', { hora: '07:00', habitoId: 'cedo' }),
    item('b', 'cedo'),
    secao('SAIR'),
  ];
  const { itens, cursor } = juntarComACima(rotina, 'a', 'b', 300);
  assert.deepEqual(ids(itens), ['ACORDAR', 'a', 'SAIR']);
  assert.deepEqual(itens[1], {
    id: 'a',
    tipo: 'item',
    texto: 'Levantarcedo',
    hora: '07:00',
    habitoId: 'cedo',
  });
  assert.equal(cursor, '07:00 Levantar'.length); // onde as duas se juntaram
  assert.equal(rotina.length, 4); // a lista recebida não muda

  // O item principal de cima recebe o texto inteiro, horário junto; ao subitem que sobe para a
  // de cima, um horário que fica no começo vira o horário dele.
  const naSecao = juntarComACima(rotina, 'ACORDAR', 'a', 300);
  assert.equal(naSecao.itens[0].texto, 'ACORDAR07:00 Levantar');
  assert.equal(naSecao.cursor, 'ACORDAR'.length);
  const vazio = [item('x', ''), item('y', '8:00 Sair')];
  const comHora = juntarComACima(vazio, 'x', 'y', 300);
  assert.deepEqual([comHora.itens[0].hora, comHora.itens[0].texto, comHora.cursor], ['08:00', 'Sair', 0]);
});

test('juntar com a de cima corta o texto no limite, e o cursor não passa do fim', () => {
  const { itens, cursor } = juntarComACima([item('a', 'abcdef'), item('b', 'ghij')], 'a', 'b', 4);
  assert.equal(itens[0].texto, 'abcd');
  assert.equal(cursor, 4);
});

test('juntar com a de cima não faz nada sem as duas linhas', () => {
  for (const [cima, id] of [
    ['nao-existe', 'a'],
    ['a', 'nao-existe'],
    ['a', 'a'],
  ])
    assert.equal(juntarComACima(ROTINA, cima, id, 300), null);
});

test('marcas válidas: só de itens que existem, na mesma ordem', () => {
  assert.deepEqual(marcasValidas(ROTINA, ['c', 'ACORDAR', 'sumiu', 'a']), ['c', 'a']);
});

test('marcas que mudaram entre duas fotos: só itens que existem nas duas', () => {
  const antes = { itens: [secao('S'), item('a'), item('b'), item('c')], marcas: ['a', 'c'] };
  const depois = { itens: [secao('S'), item('a'), item('b'), item('novo')], marcas: ['b', 'novo'] };
  assert.deepEqual(
    marcasQueMudaram(antes, depois).map(({ item: i, marcou }) => [i.id, marcou]),
    [
      ['a', false],
      ['b', true],
    ],
  );
  assert.deepEqual(marcasQueMudaram(antes, antes), []);
});

test('prévia com os marcados no fim: o que falta, com níveis, e a conta dos marcados', () => {
  const rotina = [...ROTINA, secao('VAZIA'), item('d', 'Ler', { hora: '21:00' })];
  const marcadas = new Set(['a', 'c']);
  assert.deepEqual(previa(rotina, marcadas, true), {
    linhas: [
      { id: 'solto', nivel: 0, texto: 'solto', marcada: false },
      { id: 'ACORDAR', nivel: 0, texto: 'ACORDAR', marcada: false },
      { id: 'b', nivel: 1, texto: 'b', marcada: false },
      { id: 'VAZIA', nivel: 0, texto: 'VAZIA', marcada: false },
      { id: 'd', nivel: 1, texto: '21:00 Ler', marcada: false },
    ],
    cortou: false,
    marcados: 2,
  });
});

test('prévia sem os marcados no fim: tudo na ordem, a seção completa aparece marcada', () => {
  const { linhas, marcados } = previa(ROTINA, new Set(['c']), false);
  assert.deepEqual(
    linhas.map((l) => [l.id, l.marcada]),
    [
      ['solto', false],
      ['ACORDAR', false],
      ['a', false],
      ['b', false],
      ['SAIR', true],
      ['c', true],
    ],
  );
  assert.equal(marcados, 0);
});

test('prévia corta no limite e avisa que cortou', () => {
  const longa = [secao('S'), ...Array.from({ length: LINHAS_DA_PREVIA + 2 }, (_, n) => item(`i${n}`))];
  const cortada = previa(longa, new Set(), true);
  assert.equal(cortada.linhas.length, LINHAS_DA_PREVIA);
  assert.equal(cortada.cortou, true);
  const justa = previa(longa, new Set(), true, longa.length);
  assert.equal(justa.cortou, false);
});

test('busca: nome ou texto de linha, sem acento nem maiúscula; em branco acha todas', () => {
  const rotina = {
    nome: 'Home Office',
    itens: [secao('s', 'TRABALHO'), item('a', 'Café', { hora: '08:10' })],
  };
  assert.equal(combinaComABusca(rotina, 'office'), true);
  assert.equal(combinaComABusca(rotina, 'trabalho'), true);
  assert.equal(combinaComABusca(rotina, 'CAFE'), true);
  assert.equal(combinaComABusca(rotina, '08:10 caf'), true);
  assert.equal(combinaComABusca(rotina, 'viagem'), false);
  assert.equal(combinaComABusca(rotina, '   '), true);
});

test('ordem dos cartões: a rotina do dia primeiro; sem ela, a ordem guardada', () => {
  const rotinas = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assert.deepEqual(ids(emOrdemDeCartoes(rotinas, 'c')), ['c', 'a', 'b']);
  assert.deepEqual(ids(emOrdemDeCartoes(rotinas, 'a')), ['a', 'b', 'c']);
  assert.equal(emOrdemDeCartoes(rotinas, null), rotinas);
});
