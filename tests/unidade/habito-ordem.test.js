import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ORDEM_PADRAO,
  ORDENS_HABITOS,
  escolherOrdem,
  opcaoDaOrdem,
  ordemValida,
  ordenarHabitos,
} from '../../www/js/nucleo/habito-ordem.js';

const habito = (id, nome, cor, extra = {}) => ({ id, nome, cor, tipo: 'simnao', ...extra });
const lista = [
  habito('a', 'Leitura', 'azul'),
  habito('b', 'água', 'amarelo'),
  habito('c', 'Correr', 'azul'),
  habito('d', 'Copos', 'verde', { tipo: 'numero' }),
];
const hoje = {
  a: { pontuacao: 0.5, cumprido: true, valor: 'feito' },
  b: { pontuacao: 0.9, cumprido: false, valor: 'pulado' },
  c: { pontuacao: 0.1, cumprido: false, valor: undefined },
  d: { pontuacao: 0.5, cumprido: false, valor: 1 },
};
const info = (x) => hoje[x.id];
const ids = (ordem) => ordenarHabitos(lista, ordem, info).map((x) => x.id);

test('ordemValida aceita só as ordens conhecidas', () => {
  assert.deepEqual(ordemValida({ primaria: 'cor', secundaria: 'nome-desc' }), {
    primaria: 'cor',
    secundaria: 'nome-desc',
  });
  for (const ruim of [null, undefined, {}, { primaria: 'x', secundaria: 'nome' }, { primaria: 'cor' }]) {
    assert.deepEqual(ordemValida(ruim), ORDEM_PADRAO);
  }
  assert.equal(ORDENS_HABITOS.length, 9);
});

test('escolherOrdem: escolher de novo inverte; a ordem anterior vira a de desempate', () => {
  let ordem = { ...ORDEM_PADRAO };
  ordem = escolherOrdem(ordem, 'cor');
  assert.deepEqual(ordem, { primaria: 'cor', secundaria: 'manual' });
  ordem = escolherOrdem(ordem, 'cor');
  assert.deepEqual(ordem, { primaria: 'cor-desc', secundaria: 'manual' });
  ordem = escolherOrdem(ordem, 'cor');
  assert.deepEqual(ordem, { primaria: 'cor', secundaria: 'manual' }); // volta sem perder o desempate
  ordem = escolherOrdem(ordem, 'nome');
  assert.deepEqual(ordem, { primaria: 'nome', secundaria: 'cor' });
  ordem = escolherOrdem(ordem, 'manual');
  assert.deepEqual(ordem, { primaria: 'manual', secundaria: 'cor' });
});

test('opcaoDaOrdem diz qual opção do menu está valendo', () => {
  assert.equal(opcaoDaOrdem('nome-desc'), 'nome');
  assert.equal(opcaoDaOrdem('pontuacao-asc'), 'pontuacao');
  assert.equal(opcaoDaOrdem('status'), 'status');
  assert.equal(opcaoDaOrdem('manual'), 'manual');
});

test('ordenarHabitos: manual, por nome e por cor, nos dois sentidos', () => {
  assert.deepEqual(ids({ primaria: 'manual', secundaria: 'manual' }), ['a', 'b', 'c', 'd']);
  // Na ordem manual a segunda ordem não entra: não há empate.
  assert.deepEqual(ids({ primaria: 'manual', secundaria: 'nome' }), ['a', 'b', 'c', 'd']);
  // Nome sem diferenciar maiúscula nem acento.
  assert.deepEqual(ids({ primaria: 'nome', secundaria: 'manual' }), ['b', 'd', 'c', 'a']);
  assert.deepEqual(ids({ primaria: 'nome-desc', secundaria: 'manual' }), ['a', 'c', 'd', 'b']);
  // Cor na ordem da paleta; empate (as duas azuis) pela segunda ordem, depois a manual.
  assert.deepEqual(ids({ primaria: 'cor', secundaria: 'manual' }), ['b', 'a', 'c', 'd']);
  assert.deepEqual(ids({ primaria: 'cor', secundaria: 'nome' }), ['b', 'c', 'a', 'd']);
  assert.deepEqual(ids({ primaria: 'cor-desc', secundaria: 'manual' }), ['d', 'a', 'c', 'b']);
  assert.notEqual(ordenarHabitos(lista, ORDEM_PADRAO, info), lista);
});

test('ordenarHabitos: por pontuação e por status', () => {
  assert.deepEqual(ids({ primaria: 'pontuacao', secundaria: 'manual' }), ['b', 'a', 'd', 'c']);
  assert.deepEqual(ids({ primaria: 'pontuacao-asc', secundaria: 'manual' }), ['c', 'a', 'd', 'b']);
  // Status do Loop: cumprido hoje, depois numérico, depois o valor do dia (folga, feito, vazio).
  assert.deepEqual(ids({ primaria: 'status-desc', secundaria: 'manual' }), ['a', 'd', 'b', 'c']);
  // O padrão do menu é o inverso: o que falta fazer primeiro.
  assert.deepEqual(ids({ primaria: 'status', secundaria: 'manual' }), ['c', 'b', 'd', 'a']);
  // Dois numéricos: a maior quantidade de hoje primeiro.
  const numericos = [
    habito('x', 'X', 'azul', { tipo: 'numero' }),
    habito('y', 'Y', 'azul', { tipo: 'numero' }),
  ];
  const valores = {
    x: { pontuacao: 0, cumprido: false, valor: 1 },
    y: { pontuacao: 0, cumprido: false, valor: 3 },
  };
  assert.deepEqual(
    ordenarHabitos(numericos, { primaria: 'status-desc', secundaria: 'manual' }, (h) => valores[h.id]).map(
      (h) => h.id,
    ),
    ['y', 'x'],
  );
  // Dois cumpridos: empate no status.
  const feitos = { x: { cumprido: true, valor: 2 }, y: { cumprido: true, valor: 2 } };
  assert.deepEqual(
    ordenarHabitos(numericos, { primaria: 'status', secundaria: 'nome-desc' }, (h) => feitos[h.id]).map(
      (h) => h.id,
    ),
    ['y', 'x'],
  );
});
