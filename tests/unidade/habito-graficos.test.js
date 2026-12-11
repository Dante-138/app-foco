import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAS_CURTOS,
  MESES_CURTOS,
  PERIODOS,
  diasDaSemanaNoMes,
  escalaDaFrequencia,
  frequencia,
  historico,
  inicioDoPeriodo,
  mesesEntre,
  periodosDoHistorico,
  porPeriodo,
  porcentagem,
  primeiroDia,
  quadradoDoDia,
  rotuloDaFrequencia,
  rotuloDoMesNaFrequencia,
  rotuloDoPeriodo,
  semanasDesde,
  semanasDoCalendario,
} from '../../www/js/nucleo/habito-graficos.js';

const simNao = { tipo: 'simnao' };
const copos = { tipo: 'numero', meta: 2, unidade: 'copos' };
const HOJE = '2026-12-11'; // sexta-feira

test('os períodos do seletor, e o histórico do sim ou não sem a opção Dia', () => {
  assert.deepEqual(
    PERIODOS.map((p) => p.rotulo),
    ['Dia', 'Semana', 'Mês', 'Trimestre', 'Ano'],
  );
  assert.deepEqual(
    periodosDoHistorico(simNao).map((p) => p.chave),
    ['semana', 'mes', 'trimestre', 'ano'],
  );
  assert.equal(periodosDoHistorico(copos), PERIODOS);
  assert.equal(MESES_CURTOS.length, 12);
  assert.deepEqual(DIAS_CURTOS, ['seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.', 'dom.']);
});

test('inicioDoPeriodo: a semana começa na segunda; mês, trimestre e ano no dia 1', () => {
  assert.equal(inicioDoPeriodo(HOJE, 'dia'), HOJE);
  assert.equal(inicioDoPeriodo(HOJE, 'semana'), '2026-12-07');
  assert.equal(inicioDoPeriodo('2026-12-07', 'semana'), '2026-12-07');
  assert.equal(inicioDoPeriodo('2026-12-13', 'semana'), '2026-12-07'); // domingo fecha a semana
  assert.equal(inicioDoPeriodo('2027-01-02', 'semana'), '2026-12-28');
  assert.equal(inicioDoPeriodo(HOJE, 'mes'), '2026-12-01');
  assert.equal(inicioDoPeriodo(HOJE, 'trimestre'), '2026-10-01');
  assert.equal(inicioDoPeriodo('2026-03-31', 'trimestre'), '2026-01-01');
  assert.equal(inicioDoPeriodo('2026-04-01', 'trimestre'), '2026-04-01');
  assert.equal(inicioDoPeriodo(HOJE, 'ano'), '2026-01-01');
});

test('porPeriodo junta pela média ou pela soma, do período mais antigo para o mais novo', () => {
  const serie = [
    { dia: '2026-11-29', valor: 1 },
    { dia: '2026-11-30', valor: 0.5 },
    { dia: '2026-12-01', valor: 0 },
    { dia: '2026-12-02', valor: 1 },
  ];
  assert.deepEqual(porPeriodo(serie, 'mes', 'media'), [
    { inicio: '2026-11-01', valor: 0.75 },
    { inicio: '2026-12-01', valor: 0.5 },
  ]);
  assert.deepEqual(porPeriodo(serie, 'semana', 'soma'), [
    { inicio: '2026-11-23', valor: 1 },
    { inicio: '2026-11-30', valor: 1.5 },
  ]);
  assert.deepEqual(porPeriodo([], 'ano', 'soma'), []);
});

test('primeiroDia: o registro mais antigo até a data, ou a própria data sem nenhum', () => {
  assert.equal(primeiroDia({ '2026-12-01': 'feito', '2026-11-03': 1, '2026-12-05': 2 }, HOJE), '2026-11-03');
  assert.equal(primeiroDia({ '2026-11-03': 1, '2026-12-01': 'feito' }, HOJE), '2026-11-03');
  assert.equal(primeiroDia({ '2027-01-01': 'feito' }, HOJE), HOJE);
  assert.equal(primeiroDia({}, HOJE), HOJE);
});

test('historico: dias feitos por período no sim ou não; quantidade somada no numérico', () => {
  const registro = {
    '2026-11-30': 'feito',
    '2026-12-01': 'pulado',
    '2026-12-02': 'feito',
    '2026-12-08': 'feito',
  };
  assert.deepEqual(historico(simNao, registro, HOJE, 'semana'), [
    { inicio: '2026-11-30', valor: 2 },
    { inicio: '2026-12-07', valor: 1 },
  ]);
  const agua = { '2026-11-30': 2, '2026-12-01': 'pulado', '2026-12-10': 1.5 };
  assert.deepEqual(historico(copos, agua, HOJE, 'mes'), [
    { inicio: '2026-11-01', valor: 2 },
    { inicio: '2026-12-01', valor: 1.5 },
  ]);
  // Sem registro, uma barra zerada no período de hoje.
  assert.deepEqual(historico(simNao, {}, HOJE, 'ano'), [{ inicio: '2026-01-01', valor: 0 }]);
});

test('mesesEntre lista os meses das duas pontas, virando o ano', () => {
  assert.deepEqual(mesesEntre('2026-11-20', '2027-02-01'), ['2026-11', '2026-12', '2027-01', '2027-02']);
  assert.deepEqual(mesesEntre(HOJE, HOJE), ['2026-12']);
});

test('frequencia conta por mês e dia da semana, de segunda a domingo', () => {
  const registro = {
    '2026-12-07': 'feito', // segunda
    '2026-12-14': 'feito', // segunda, depois de hoje: fica fora
    '2026-12-06': 'feito', // domingo
    '2026-12-05': 'pulado', // sábado
    '2026-11-30': 'feito', // segunda de novembro
  };
  assert.deepEqual(frequencia(simNao, registro, HOJE), {
    '2026-12': [1, 0, 0, 0, 0, 0, 1],
    '2026-11': [1, 0, 0, 0, 0, 0, 0],
  });
  assert.deepEqual(frequencia(copos, { '2026-12-07': 3, '2026-12-08': 'pulado' }, HOJE), {
    '2026-12': [3, 0, 0, 0, 0, 0, 0],
  });
});

test('diasDaSemanaNoMes e escalaDaFrequencia', () => {
  // Dezembro de 2026 começa numa terça e tem 31 dias: terça, quarta e quinta aparecem 5 vezes.
  assert.deepEqual(diasDaSemanaNoMes('2026-12'), [4, 5, 5, 5, 4, 4, 4]);
  assert.deepEqual(diasDaSemanaNoMes('2026-02'), [4, 4, 4, 4, 4, 4, 4]);
  // Sim ou não: a parte das terças do mês que foram feitas.
  assert.equal(escalaDaFrequencia(simNao, 5, { mes: '2026-12', posicao: 1, maior: 9 }), 1);
  assert.equal(escalaDaFrequencia(simNao, 2, { mes: '2026-12', posicao: 0, maior: 9 }), 0.5);
  // Numérico: perto da maior bolinha; valor negativo ou sem maior vira zero.
  assert.equal(escalaDaFrequencia(copos, 3, { mes: '2026-12', posicao: 0, maior: 12 }), 0.25);
  assert.equal(escalaDaFrequencia(copos, 20, { mes: '2026-12', posicao: 0, maior: 12 }), 1);
  assert.equal(escalaDaFrequencia(copos, -1, { mes: '2026-12', posicao: 0, maior: 12 }), 0);
  assert.equal(escalaDaFrequencia(copos, 0, { mes: '2026-12', posicao: 0, maior: 0 }), 0);
});

test('semanasDoCalendario: colunas de segunda a domingo, a última com hoje, e o rótulo do Loop', () => {
  const colunas = semanasDoCalendario(HOJE, 4);
  assert.equal(colunas.length, 4);
  assert.deepEqual(colunas.at(-1).dias, [
    '2026-12-07',
    '2026-12-08',
    '2026-12-09',
    '2026-12-10',
    '2026-12-11',
    '2026-12-12',
    '2026-12-13',
  ]);
  assert.equal(colunas[0].dias[0], '2026-11-16');
  // Primeira coluna: o mês; a seguinte: o ano; depois só na virada do mês.
  assert.deepEqual(
    colunas.map((c) => c.rotulo),
    ['nov.', '2026', '', 'dez.'],
  );
  // Virada do ano: o mês novo aparece; o ano, na coluna seguinte.
  assert.deepEqual(
    semanasDoCalendario('2027-01-12', 4).map((c) => c.rotulo),
    ['dez.', '2026', 'jan.', '2027'],
  );
});

test('semanasDesde: do primeiro registro até hoje, entre o mínimo e o máximo', () => {
  const limites = { minimo: 4, maximo: 10 };
  assert.equal(semanasDesde({}, HOJE, limites), 4);
  assert.equal(semanasDesde({ '2026-10-20': 'feito' }, HOJE, limites), 8);
  assert.equal(semanasDesde({ '2025-01-01': 'feito' }, HOJE, limites), 10);
});

test('quadradoDoDia: futuro, feito, parcial, folga e não feito', () => {
  const contexto = {
    hoje: HOJE,
    pausas: [{ id: 'p', nome: 'Feriado', de: '2026-12-02', ate: '2026-12-02' }],
  };
  const registro = { '2026-12-01': 'feito', '2026-12-03': 'pulado', '2026-12-12': 'feito' };
  const quadrado = (habito, dia, reg = registro) => quadradoDoDia(habito, reg, dia, contexto);
  assert.equal(quadrado(simNao, '2026-12-12'), 'futuro');
  assert.equal(quadrado(simNao, '2026-12-01'), 'feito');
  assert.equal(quadrado(simNao, '2026-12-02'), 'pulado'); // pausa
  assert.equal(quadrado(simNao, '2026-12-03'), 'pulado');
  assert.equal(quadrado(simNao, '2026-12-04'), 'nao');
  assert.equal(quadrado({ tipo: 'simnao', diasDaSemana: [1] }, '2026-12-04'), 'pulado'); // fora da frequência
  const agua = { '2026-12-01': 2, '2026-12-03': 1, '2026-12-04': 0 };
  assert.equal(quadrado(copos, '2026-12-01', agua), 'feito');
  assert.equal(quadrado(copos, '2026-12-03', agua), 'parcial');
  assert.equal(quadrado(copos, '2026-12-04', agua), 'nao');
});

test('rotuloDoPeriodo: dia do mês, o mês no começo dele e o ano embaixo de janeiro', () => {
  assert.deepEqual(rotuloDoPeriodo('2026-08-10', 'semana', { primeiro: true }), ['ago.', '2026']);
  assert.deepEqual(rotuloDoPeriodo('2026-08-17', 'semana'), ['17', '']);
  assert.deepEqual(rotuloDoPeriodo('2026-09-07', 'semana'), ['set.', '']);
  assert.deepEqual(rotuloDoPeriodo('2027-01-04', 'semana'), ['jan.', '2027']);
  assert.deepEqual(rotuloDoPeriodo('2026-12-01', 'dia'), ['dez.', '']);
  assert.deepEqual(rotuloDoPeriodo('2026-12-02', 'dia'), ['2', '']);
  assert.deepEqual(rotuloDoPeriodo('2026-11-01', 'mes'), ['nov.', '']);
  assert.deepEqual(rotuloDoPeriodo('2027-01-01', 'trimestre'), ['jan.', '2027']);
  assert.deepEqual(rotuloDoPeriodo('2026-01-01', 'ano'), ['2026', '']);
});

test('rotuloDaFrequencia: todo dia ou os dias de segunda a domingo', () => {
  assert.equal(rotuloDaFrequencia([0, 1, 2, 3, 4, 5, 6]), 'Todo dia');
  assert.equal(rotuloDaFrequencia([0, 1, 3, 5]), 'seg., qua., sex. e dom.');
  assert.equal(rotuloDaFrequencia([6]), 'sáb.');
});

test('rotuloDoMesNaFrequencia: o mês abreviado e, como no Loop, o ano só embaixo de fevereiro', () => {
  assert.deepEqual(rotuloDoMesNaFrequencia('2026-02'), ['fev.', '2026']);
  assert.deepEqual(rotuloDoMesNaFrequencia('2027-01'), ['jan.', '']);
  assert.deepEqual(rotuloDoMesNaFrequencia('2026-12'), ['dez.', '']);
});

test('porcentagem: arredonda e, com sinal, usa o sinal de menos', () => {
  assert.equal(porcentagem(0.254), '25%');
  assert.equal(porcentagem(-0.012, { sinal: true }), '\u22121%');
  assert.equal(porcentagem(0.03, { sinal: true }), '+3%');
  assert.equal(porcentagem(0, { sinal: true }), '+0%');
});
