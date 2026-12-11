import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DESLIZE_DA_LINHA,
  RECUO_MINIMO,
  comecouDeslize,
  concluiAoSoltar,
  pendentesPorLista,
  recuoDoArraste,
  rotuloDoChip,
  soltarArraste,
} from '../../www/js/nucleo/tarefas-lista.js';
import { LIMITE_DE_SUBTAREFAS } from '../../www/js/nucleo/subtarefas.js';

const HOJE = '2026-11-12'; // quinta-feira

test('chip da data: Hoje, Amanhã e Ontem pelo nome; os outros dias pela data, com o horário', () => {
  assert.equal(rotuloDoChip('2026-11-12', null, HOJE), 'Hoje');
  assert.equal(rotuloDoChip('2026-11-13', null, HOJE), 'Amanhã');
  assert.equal(rotuloDoChip('2026-11-11', null, HOJE), 'Ontem');
  assert.equal(rotuloDoChip('2026-11-12', '14:30', HOJE), 'Hoje, 14:30');
  assert.equal(rotuloDoChip('2026-11-20', null, HOJE), 'sex., 20 de nov.');
  assert.equal(rotuloDoChip('2026-11-10', '08:00', HOJE), 'ter., 10 de nov., 08:00');
  assert.equal(rotuloDoChip('2027-01-05', null, HOJE), '5 de jan. de 2027');
});

test('contador das abas: só as pendentes, por lista', () => {
  const tarefas = [
    { listaId: 'a', feita: false },
    { listaId: 'a', feita: false },
    { listaId: 'a', feita: true },
    { listaId: 'b', feita: false },
    { listaId: 'c', feita: true },
  ];
  assert.deepEqual(pendentesPorLista(tarefas), { a: 2, b: 1 });
  assert.deepEqual(pendentesPorLista([]), {});
});

test('deslize da linha: começa para a direita e mais de lado que na vertical', () => {
  const { inicio } = DESLIZE_DA_LINHA;
  assert.equal(comecouDeslize(inicio, 0), true);
  assert.equal(comecouDeslize(inicio - 1, 0), false); // pouco ainda é toque
  assert.equal(comecouDeslize(-40, 0), false); // para a esquerda não conclui
  assert.equal(comecouDeslize(30, 20), true); // 30 >= 20 x 1,5
  assert.equal(comecouDeslize(30, 21), false); // mais vertical: é rolagem
  assert.equal(comecouDeslize(30, -21), false);
});

test('deslize da linha: solta depois de 35% da largura conclui; antes, volta', () => {
  assert.equal(concluiAoSoltar(140, 400), true);
  assert.equal(concluiAoSoltar(139, 400), false);
  assert.equal(concluiAoSoltar(0, 400), false);
});

test('arraste para o lado: só a partir do recuo mínimo, para cada lado', () => {
  assert.equal(recuoDoArraste(RECUO_MINIMO), 1);
  assert.equal(recuoDoArraste(RECUO_MINIMO - 1), 0);
  assert.equal(recuoDoArraste(0), 0);
  assert.equal(recuoDoArraste(-RECUO_MINIMO + 1), 0);
  assert.equal(recuoDoArraste(-RECUO_MINIMO), -1);
});

// ------------------------------------------------------------- soltar o arraste

const tarefa = (id, extra = {}) => ({
  id,
  listaId: 'l',
  titulo: `Tarefa ${id}`,
  notas: '',
  prazo: null,
  hora: null,
  repeticao: null,
  avisos: [],
  estrela: false,
  feita: false,
  criadaEm: 1,
  feitaEm: null,
  subtarefas: [],
  ...extra,
});
const sub = (id, feita = false) => ({ id, titulo: `Sub ${id}`, feita });
const T = (id) => ({ id, mae: null });
const S = (id, mae) => ({ id, mae });
let contador = 0;
const gerar = { gerarId: () => `novo${++contador}`, agora: 99 };
const resumo = (tarefas) => tarefas.map((t) => [t.id, t.subtarefas.map((s) => s.id)]);

test('soltar: tarefa sem recuo só muda de lugar, e a recebida não muda', () => {
  const tarefas = [tarefa('a'), tarefa('b'), tarefa('c')];
  const copia = structuredClone(tarefas);
  const { tarefas: novas, motivo } = soltarArraste(
    tarefas,
    { ordem: [T('c'), T('a'), T('b')], id: 'c', recuo: 0 },
    gerar,
  );
  assert.deepEqual(resumo(novas), [
    ['c', []],
    ['a', []],
    ['b', []],
  ]);
  assert.equal(motivo, null);
  assert.deepEqual(tarefas, copia);
});

test('soltar: tarefa para a esquerda continua tarefa (já está no nível de cima)', () => {
  const tarefas = [tarefa('a'), tarefa('b')];
  const { tarefas: novas } = soltarArraste(tarefas, { ordem: [T('a'), T('b')], id: 'b', recuo: -1 }, gerar);
  assert.deepEqual(resumo(novas), [
    ['a', []],
    ['b', []],
  ]);
});

test('soltar: tarefa para a direita, logo abaixo de outra, vira a primeira subtarefa dela', () => {
  const tarefas = [tarefa('a', { subtarefas: [sub('s1')] }), tarefa('b', { titulo: 'Comprar pão' })];
  const { tarefas: novas, motivo } = soltarArraste(
    tarefas,
    { ordem: [T('a'), T('b'), S('s1', 'a')], id: 'b', recuo: 1 },
    gerar,
  );
  assert.equal(motivo, null);
  assert.equal(novas.length, 1);
  const [mae] = novas;
  assert.deepEqual(
    mae.subtarefas.map((s) => [s.titulo, s.feita]),
    [
      ['Comprar pão', false],
      ['Sub s1', false],
    ],
  );
  assert.notEqual(mae, tarefas[0]); // mãe nova; a recebida fica como estava
  assert.equal(tarefas[0].subtarefas.length, 1);
});

test('soltar: tarefa para a direita, abaixo de uma subtarefa, entra logo depois dela', () => {
  const tarefas = [tarefa('a', { subtarefas: [sub('s1'), sub('s2')] }), tarefa('b'), tarefa('c')];
  const { tarefas: novas } = soltarArraste(
    tarefas,
    { ordem: [T('a'), S('s1', 'a'), T('b'), S('s2', 'a'), T('c')], id: 'b', recuo: 1 },
    gerar,
  );
  assert.deepEqual(
    novas[0].subtarefas.map((s) => s.titulo),
    ['Sub s1', 'Tarefa b', 'Sub s2'],
  );
  assert.equal(novas[1], tarefas[2]); // a outra tarefa fica como estava
});

test('soltar: tarefa para a direita no alto da lista não tem de quem ser subtarefa', () => {
  const tarefas = [tarefa('a'), tarefa('b')];
  const { tarefas: novas, motivo } = soltarArraste(
    tarefas,
    { ordem: [T('b'), T('a')], id: 'b', recuo: 1 },
    gerar,
  );
  assert.equal(motivo, null);
  assert.deepEqual(
    novas.map((t) => t.id),
    ['b', 'a'],
  );
});

test('soltar: tarefa com data, detalhes, estrela ou subtarefas não vira subtarefa, mas muda de lugar', () => {
  for (const extra of [
    { prazo: '2026-11-20' },
    { notas: 'Levar o RG' },
    { estrela: true },
    { subtarefas: [sub('x')] },
  ]) {
    const tarefas = [tarefa('a'), tarefa('b'), tarefa('c', extra)];
    const { tarefas: novas, motivo } = soltarArraste(
      tarefas,
      { ordem: [T('a'), T('c'), T('b')], id: 'c', recuo: 1 },
      gerar,
    );
    assert.equal(motivo, 'campos');
    assert.deepEqual(
      novas.map((t) => t.id),
      ['a', 'c', 'b'],
    );
  }
});

test('soltar: a tarefa de cima já cheia de subtarefas não recebe outra', () => {
  const cheia = Array.from({ length: LIMITE_DE_SUBTAREFAS }, (_, i) => sub(`s${i}`));
  const tarefas = [tarefa('a', { subtarefas: cheia }), tarefa('b')];
  const { tarefas: novas, motivo } = soltarArraste(
    tarefas,
    { ordem: [T('a'), T('b')], id: 'b', recuo: 1 },
    gerar,
  );
  assert.equal(motivo, 'cheia');
  assert.equal(novas.length, 2);
  assert.equal(novas[0].subtarefas.length, LIMITE_DE_SUBTAREFAS);
});

test('soltar: subtarefa para a esquerda vira tarefa da mesma lista, no lugar em que ficou', () => {
  const tarefas = [
    tarefa('a', { listaId: 'casa', subtarefas: [sub('s1'), sub('s2')] }),
    tarefa('b', { listaId: 'casa' }),
  ];
  const { tarefas: novas, motivo } = soltarArraste(
    tarefas,
    { ordem: [T('a'), S('s1', 'a'), T('b'), S('s2', 'a')], id: 's2', recuo: -1 },
    { gerarId: () => 'n', agora: 42 },
  );
  assert.equal(motivo, null);
  assert.deepEqual(
    novas.map((t) => t.id),
    ['a', 'b', 'n'],
  );
  assert.deepEqual(
    novas[0].subtarefas.map((s) => s.id),
    ['s1'],
  );
  assert.deepEqual(novas[2], {
    id: 'n',
    listaId: 'casa',
    titulo: 'Sub s2',
    notas: '',
    prazo: null,
    hora: null,
    repeticao: null,
    avisos: [],
    estrela: false,
    feita: false,
    criadaEm: 42,
    feitaEm: null,
    subtarefas: [],
  });
});

test('soltar: subtarefa levada ao alto da lista vira tarefa, a primeira', () => {
  const tarefas = [tarefa('a', { subtarefas: [sub('s1', true)] })];
  const { tarefas: novas } = soltarArraste(
    tarefas,
    { ordem: [S('s1', 'a'), T('a')], id: 's1', recuo: 0 },
    { gerarId: () => 'n', agora: 7 },
  );
  assert.deepEqual(
    novas.map((t) => [t.id, t.feita, t.feitaEm]),
    [
      ['n', true, 7],
      ['a', false, null],
    ],
  );
});

test('soltar: subtarefa sem recuo muda de lugar entre as irmãs', () => {
  const tarefas = [tarefa('a', { subtarefas: [sub('s1'), sub('s2'), sub('s3')] })];
  const { tarefas: novas, motivo } = soltarArraste(
    tarefas,
    { ordem: [T('a'), S('s3', 'a'), S('s1', 'a'), S('s2', 'a')], id: 's3', recuo: 0 },
    gerar,
  );
  assert.equal(motivo, null);
  assert.deepEqual(resumo(novas), [['a', ['s3', 's1', 's2']]]);
  // Para a direita, uma subtarefa continua subtarefa (não há um terceiro nível).
  const depois = soltarArraste(
    tarefas,
    { ordem: [T('a'), S('s1', 'a'), S('s3', 'a'), S('s2', 'a')], id: 's3', recuo: 1 },
    gerar,
  );
  assert.deepEqual(resumo(depois.tarefas), [['a', ['s1', 's3', 's2']]]);
});

test('soltar: subtarefa levada para debaixo de outra tarefa troca de mãe', () => {
  const tarefas = [
    tarefa('a', { subtarefas: [sub('s1'), sub('s2')] }),
    tarefa('b', { subtarefas: [sub('t1')] }),
  ];
  const { tarefas: novas } = soltarArraste(
    tarefas,
    { ordem: [T('a'), S('s1', 'a'), T('b'), S('t1', 'b'), S('s2', 'a')], id: 's2', recuo: 0 },
    gerar,
  );
  assert.deepEqual(resumo(novas), [
    ['a', ['s1']],
    ['b', ['t1', 's2']],
  ]);
  const naFrente = soltarArraste(
    tarefas,
    { ordem: [T('a'), S('s1', 'a'), T('b'), S('s2', 'a'), S('t1', 'b')], id: 's2', recuo: 0 },
    gerar,
  );
  assert.deepEqual(resumo(naFrente.tarefas), [
    ['a', ['s1']],
    ['b', ['s2', 't1']],
  ]);
});

test('soltar: subtarefa não entra numa tarefa já cheia; nada muda', () => {
  const cheia = Array.from({ length: LIMITE_DE_SUBTAREFAS }, (_, i) => sub(`c${i}`));
  const tarefas = [tarefa('a', { subtarefas: [sub('s1')] }), tarefa('b', { subtarefas: cheia })];
  const { tarefas: novas, motivo } = soltarArraste(
    tarefas,
    { ordem: [T('a'), T('b'), S('s1', 'a')], id: 's1', recuo: 0 },
    gerar,
  );
  assert.equal(motivo, 'cheia');
  assert.equal(novas, tarefas);
});

test('soltar: a subtarefa que vira tarefa ocupa o lugar logo depois da mãe, também entre as que não estão à vista', () => {
  // x está guardada entre a e b, mas não aparece (concluída, por exemplo).
  const tarefas = [tarefa('a', { subtarefas: [sub('s1')] }), tarefa('x', { feita: true }), tarefa('b')];
  const { tarefas: novas } = soltarArraste(
    tarefas,
    { ordem: [T('a'), T('b'), S('s1', 'a')], id: 's1', recuo: -1 },
    { gerarId: () => 'n', agora: 1 },
  );
  assert.deepEqual(
    novas.map((t) => t.id),
    ['a', 'b', 'x', 'n'],
  );
});

test('soltar: numa tarefa já cheia, as subtarefas dela ainda mudam de lugar entre si', () => {
  const cheia = Array.from({ length: LIMITE_DE_SUBTAREFAS }, (_, i) => sub(`c${i}`));
  const tarefas = [tarefa('a', { subtarefas: cheia })];
  const ordem = [T('a'), S('c1', 'a'), ...cheia.filter((s) => s.id !== 'c1').map((s) => S(s.id, 'a'))];
  const { tarefas: novas, motivo } = soltarArraste(tarefas, { ordem, id: 'c1', recuo: 0 }, gerar);
  assert.equal(motivo, null);
  assert.deepEqual(
    novas[0].subtarefas.slice(0, 3).map((s) => s.id),
    ['c1', 'c0', 'c2'],
  );
});

test('soltar: a mãe pode estar em qualquer lugar da lista, e as outras tarefas não mudam', () => {
  const tarefas = [
    tarefa('x'),
    tarefa('a', { subtarefas: [sub('s1'), sub('s2'), sub('s3')] }),
    tarefa('b'),
    tarefa('m', { subtarefas: [sub('t1')] }),
  ];
  // Tarefa vira subtarefa de a, depois da segunda subtarefa.
  const virou = soltarArraste(
    tarefas,
    {
      ordem: [T('x'), T('a'), S('s1', 'a'), S('s2', 'a'), T('b'), S('s3', 'a'), T('m'), S('t1', 'm')],
      id: 'b',
      recuo: 1,
    },
    gerar,
  ).tarefas;
  assert.deepEqual(
    virou[1].subtarefas.map((s) => s.titulo),
    ['Sub s1', 'Sub s2', 'Tarefa b', 'Sub s3'],
  );
  assert.equal(virou[0], tarefas[0]);
  // Subtarefa de m troca para a; x fica a mesma.
  const trocou = soltarArraste(
    tarefas,
    { ordem: [T('x'), T('a'), S('t1', 'm'), S('s1', 'a'), T('b'), T('m')], id: 't1', recuo: 0 },
    gerar,
  ).tarefas;
  assert.deepEqual(resumo(trocou), [
    ['x', []],
    ['a', ['t1', 's1', 's2', 's3']],
    ['b', []],
    ['m', []],
  ]);
  assert.equal(trocou[0], tarefas[0]);
  assert.equal(trocou[2], tarefas[2]);
  // Subtarefa de m volta a tarefa, logo depois de m.
  const voltou = soltarArraste(
    tarefas,
    { ordem: [T('x'), T('a'), T('b'), T('m'), S('t1', 'm')], id: 't1', recuo: -1 },
    { gerarId: () => 'n', agora: 1 },
  ).tarefas;
  assert.deepEqual(
    voltou.map((t) => t.id),
    ['x', 'a', 'b', 'm', 'n'],
  );
  assert.deepEqual(voltou[3].subtarefas, []);
});

test('soltar: subtarefa com o mesmo id de uma tarefa não atrapalha a ordem das tarefas', () => {
  const tarefas = [tarefa('a', { subtarefas: [sub('c')] }), tarefa('c'), tarefa('b')];
  const { tarefas: novas } = soltarArraste(
    tarefas,
    { ordem: [T('a'), S('c', 'a'), T('b'), T('c')], id: 'b', recuo: 0 },
    gerar,
  );
  assert.deepEqual(
    novas.map((t) => t.id),
    ['a', 'b', 'c'],
  );
});
