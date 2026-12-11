// Contas da tela do hábito que moram em habito-calculo.js: a série da pontuação (gráfico de
// estabilidade), a visão geral e as correntes mais longas.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  correntes,
  maioresCorrentes,
  pontuacao,
  sequencias,
  serieDePontuacao,
  visaoGeral,
} from '../../www/js/nucleo/habito-calculo.js';
import { somaDias } from '../../www/js/nucleo/datas.js';

const simNao = { tipo: 'simnao' };
const copos = { tipo: 'numero', meta: 2, unidade: 'copos' };
const HOJE = '2026-11-12'; // quinta-feira
const perto = (a, b) => Math.abs(a - b) < 1e-12;

test('serieDePontuacao dá, a cada dia, a mesma pontuação que pontuacao()', () => {
  const registro = {
    '2026-10-01': 'feito',
    '2026-10-02': 'pulado',
    '2026-10-05': 'feito',
    '2026-10-20': 'feito',
    '2026-11-01': 'feito',
    '2026-11-12': 'feito',
  };
  const semanaUtil = { tipo: 'simnao', diasDaSemana: [1, 2, 3, 4, 5] };
  const pausas = [{ id: 'p', nome: 'Férias', de: '2026-10-10', ate: '2026-10-15' }];
  for (const [habito, ps] of [
    [simNao, undefined],
    [semanaUtil, pausas],
  ]) {
    const serie = serieDePontuacao(habito, registro, { de: '2026-09-25', ate: HOJE, pausas: ps });
    assert.equal(serie[0].dia, '2026-09-25');
    assert.equal(serie.at(-1).dia, HOJE);
    assert.equal(serie.length, 49);
    for (const { dia, valor } of serie) {
      assert.ok(perto(valor, pontuacao(habito, registro, dia, ps)), `${dia}: ${valor}`);
    }
  }
});

test('serieDePontuacao começa no dia pedido mesmo com registros antes dele', () => {
  const registro = { '2026-11-01': 'feito', '2026-11-02': 'feito', '2026-11-10': 3 };
  const serie = serieDePontuacao(copos, registro, { de: '2026-11-05', ate: '2026-11-11' });
  assert.deepEqual(
    serie.map((x) => x.dia),
    ['2026-11-05', '2026-11-06', '2026-11-07', '2026-11-08', '2026-11-09', '2026-11-10', '2026-11-11'],
  );
  for (const { dia, valor } of serie) assert.ok(perto(valor, pontuacao(copos, registro, dia)));
  assert.ok(serie[5].valor > serie[4].valor, 'a quantidade do dia 10 sobe a pontuação');
});

test('serieDePontuacao sem registro nenhum é zero em todos os dias', () => {
  const serie = serieDePontuacao(simNao, {}, { de: '2026-11-10', ate: HOJE });
  assert.deepEqual(serie, [
    { dia: '2026-11-10', valor: 0 },
    { dia: '2026-11-11', valor: 0 },
    { dia: '2026-11-12', valor: 0 },
  ]);
});

test('visaoGeral: pontuação de hoje, diferença do mês e do ano e o total cumprido', () => {
  const registro = {};
  for (let i = 0; i < 20; i += 1) registro[somaDias(HOJE, -i)] = 'feito';
  registro[somaDias(HOJE, -40)] = 'pulado';
  const visao = visaoGeral(simNao, registro, HOJE);
  assert.ok(perto(visao.pontuacao, pontuacao(simNao, registro, HOJE)));
  assert.ok(perto(visao.mes, visao.pontuacao)); // 30 dias atrás não havia nada
  assert.ok(perto(visao.ano, visao.pontuacao));
  assert.equal(visao.total, 20);

  // Numérico: o total conta só os dias que bateram a meta.
  const agua = { [HOJE]: 2, '2026-11-11': 1, '2026-11-10': 5, '2026-12-01': 9 };
  assert.equal(visaoGeral(copos, agua, HOJE, []).total, 2);
  assert.equal(visaoGeral(simNao, {}, HOJE).pontuacao, 0);
});

test('visaoGeral: a pontuação que caiu dá diferença negativa', () => {
  const registro = {};
  for (let i = 31; i < 90; i += 1) registro[somaDias(HOJE, -i)] = 'feito';
  const visao = visaoGeral(simNao, registro, HOJE);
  assert.ok(visao.mes < 0);
  assert.ok(visao.ano > 0);
});

test('correntes: lista cada sequência com o primeiro e o último dia cumprido', () => {
  const registro = {
    '2026-11-01': 'feito',
    '2026-11-02': 'feito',
    '2026-11-03': 'pulado', // folga não quebra nem conta
    '2026-11-04': 'feito',
    // 05 em branco quebra
    '2026-11-06': 'feito',
    '2026-11-07': 'pulado',
    '2026-11-09': 'pulado', // só folga: nenhuma corrente
    '2026-11-11': 'feito',
    '2026-11-12': 'feito',
    '2026-11-20': 'feito', // depois de hoje: fica fora
  };
  // 08 e 10 em branco: a corrente de 06 termina antes da folga do dia 09.
  assert.deepEqual(correntes(simNao, registro, HOJE), [
    { inicio: '2026-11-01', fim: '2026-11-04', tamanho: 3 },
    { inicio: '2026-11-06', fim: '2026-11-06', tamanho: 1 },
    { inicio: '2026-11-11', fim: '2026-11-12', tamanho: 2 },
  ]);
  assert.deepEqual(correntes(simNao, {}, HOJE), []);
});

test('correntes: numérico abaixo da meta quebra; dia fora da frequência e pausa não quebram', () => {
  const agua = { '2026-11-01': 2, '2026-11-02': 1, '2026-11-03': 3, '2026-11-04': 2 };
  assert.deepEqual(correntes(copos, agua, HOJE, []), [
    { inicio: '2026-11-01', fim: '2026-11-01', tamanho: 1 },
    { inicio: '2026-11-03', fim: '2026-11-04', tamanho: 2 },
  ]);
  // Segunda a sexta: o fim de semana (7 e 8 de nov.) fica fora; a pausa cobre a terça, dia 10.
  const util = { tipo: 'simnao', diasDaSemana: [1, 2, 3, 4, 5] };
  const pausas = [{ id: 'p', nome: 'Feriado', de: '2026-11-10', ate: '2026-11-10' }];
  const registro = { '2026-11-06': 'feito', '2026-11-09': 'feito', '2026-11-11': 'feito' };
  assert.deepEqual(correntes(util, registro, HOJE, pausas), [
    { inicio: '2026-11-06', fim: '2026-11-11', tamanho: 3 },
  ]);
});

test('correntes: a maior é sempre a melhor sequência', () => {
  const registro = {};
  for (let i = 0; i < 60; i += 1) if (i % 7 !== 3) registro[somaDias(HOJE, -i)] = 'feito';
  const lista = correntes(simNao, registro, HOJE);
  const { melhor } = sequencias(simNao, registro, HOJE);
  assert.equal(Math.max(...lista.map((c) => c.tamanho)), melhor);
});

test('maioresCorrentes: as dez maiores, da mais recente para a mais antiga', () => {
  const corrente = (fim, tamanho) => ({ inicio: fim, fim, tamanho });
  const lista = Array.from({ length: 12 }, (_, i) =>
    corrente(`2026-01-${String(i + 10)}`, i === 3 ? 50 : (i % 5) + 1),
  );
  const maiores = maioresCorrentes(lista);
  assert.equal(maiores.length, 10);
  assert.deepEqual(
    maiores.map((c) => c.fim),
    [...maiores.map((c) => c.fim)].sort().reverse(),
  );
  assert.ok(maiores.some((c) => c.tamanho === 50));
  // As duas de tamanho 1 que ficam fora são as mais antigas entre as de tamanho 1.
  assert.deepEqual(
    lista.filter((c) => !maiores.includes(c)).map((c) => c.fim),
    ['2026-01-10', '2026-01-15'],
  );
  assert.deepEqual(maioresCorrentes(lista, 1), [lista[3]]);
});
