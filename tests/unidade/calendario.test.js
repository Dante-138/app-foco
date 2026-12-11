import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CORES_DOS_CALENDARIOS,
  doDia,
  doMes,
  gradeDoMes,
  mesDe,
  somaMeses,
} from '../../www/js/nucleo/calendario.js';
import { corValida } from '../../www/js/nucleo/paleta.js';
import { MAXIMO_DE_CALENDARIOS } from '../../www/js/nucleo/rede.js';

const HOJE = '2026-11-16'; // segunda-feira
const vazio = {
  eventos: [],
  calendarios: [],
  tarefas: [],
  rotinas: [],
  habitos: [],
  registros: {},
  pausas: [],
};
const habito = (id, extra = {}) => ({
  id,
  nome: id,
  cor: 'azul',
  tipo: 'simnao',
  arquivado: false,
  ...extra,
});
const tarefa = (id, prazo, extra = {}) => ({ id, titulo: id, prazo, hora: null, feita: false, ...extra });
const calendario = (id) => ({ id, nome: `Agenda ${id}`, url: 'https://calendar.google.com/x.ics' });

test('mês: o mês de um dia e a soma de meses, virando o ano para os dois lados', () => {
  assert.equal(mesDe(HOJE), '2026-11');
  assert.equal(somaMeses('2026-11', 1), '2026-12');
  assert.equal(somaMeses('2026-12', 1), '2027-01');
  assert.equal(somaMeses('2026-01', -1), '2025-12');
  assert.equal(somaMeses('2026-11', -13), '2025-10');
  assert.equal(somaMeses('2026-11', 0), '2026-11');
});

test('grade: semanas de domingo a sábado, com os dias dos meses vizinhos nas pontas', () => {
  // Dezembro de 2026 começa numa terça e termina numa quinta.
  const dezembro = gradeDoMes('2026-12');
  assert.equal(dezembro.length, 5);
  assert.deepEqual(dezembro[0], [
    '2026-11-29',
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
  ]);
  assert.deepEqual(dezembro.at(-1), [
    '2026-12-27',
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    '2027-01-01',
    '2027-01-02',
  ]);
  // Fevereiro de 2026 começa num domingo e termina num sábado: quatro semanas, sem vizinhos.
  const fevereiro = gradeDoMes('2026-02');
  assert.deepEqual(
    fevereiro.map((semana) => [semana[0], semana[6]]),
    [
      ['2026-02-01', '2026-02-07'],
      ['2026-02-08', '2026-02-14'],
      ['2026-02-15', '2026-02-21'],
      ['2026-02-22', '2026-02-28'],
    ],
  );
  // Agosto de 2026 começa num sábado e tem 31 dias: seis semanas.
  assert.equal(gradeDoMes('2026-08').length, 6);
  assert.deepEqual(gradeDoMes('2026-08')[0].slice(5), ['2026-07-31', '2026-08-01']);
});

test('eventos: só do dia, com o nome e a cor do calendário pela posição dele na lista', () => {
  assert.equal(CORES_DOS_CALENDARIOS.length, MAXIMO_DE_CALENDARIOS);
  assert.equal(new Set(CORES_DOS_CALENDARIOS).size, CORES_DOS_CALENDARIOS.length);
  // Cada cor é uma chave da paleta dos hábitos: a tela usa a variável --cor-<chave> do CSS.
  assert.ok(CORES_DOS_CALENDARIOS.every(corValida));
  const calendarios = ['a', 'b', 'c', 'd', 'e', 'f'].map(calendario);
  const eventos = [
    { calendarioId: 'b', titulo: 'Do segundo', dia: HOJE, hora: '09:00' },
    { calendarioId: 'f', titulo: 'Do sexto', dia: HOJE, hora: '10:00' },
    { calendarioId: 'a', titulo: 'Amanhã', dia: '2026-11-17', hora: null },
    { calendarioId: 'removido', titulo: 'Calendário que saiu', dia: HOJE, hora: null },
  ];
  assert.deepEqual(doDia({ ...vazio, eventos, calendarios }, HOJE, HOJE).agenda, [
    {
      tipo: 'evento',
      hora: '09:00',
      titulo: 'Do segundo',
      calendario: 'Agenda b',
      cor: CORES_DOS_CALENDARIOS[1],
    },
    // O sexto (dado guardado fora do limite) volta para a primeira cor em vez de ficar sem.
    {
      tipo: 'evento',
      hora: '10:00',
      titulo: 'Do sexto',
      calendario: 'Agenda f',
      cor: CORES_DOS_CALENDARIOS[0],
    },
  ]);
});

test('agenda do dia: eventos e tarefas em ordem de horário, sem hora primeiro', () => {
  const dados = {
    ...vazio,
    calendarios: [calendario('a')],
    eventos: [
      { calendarioId: 'a', titulo: 'Reunião', dia: HOJE, hora: '14:00' },
      { calendarioId: 'a', titulo: 'Feriado', dia: HOJE, hora: null },
      { calendarioId: 'a', titulo: 'Aula', dia: HOJE, hora: '08:00' },
    ],
    tarefas: [
      tarefa('Pagar conta', HOJE, { hora: '14:00' }),
      tarefa('Comprar pão', HOJE),
      tarefa('Abrir caixa', HOJE, { feita: true }),
      tarefa('Outro dia', '2026-11-17'),
      tarefa('Sem data', null),
    ],
  };
  const agenda = doDia(dados, HOJE, HOJE).agenda;
  assert.deepEqual(
    agenda.map((item) => [item.tipo, item.hora, item.titulo]),
    [
      ['evento', null, 'Feriado'],
      ['tarefa', null, 'Abrir caixa'],
      ['tarefa', null, 'Comprar pão'],
      ['evento', '08:00', 'Aula'],
      ['evento', '14:00', 'Reunião'],
      ['tarefa', '14:00', 'Pagar conta'],
    ],
  );
  assert.deepEqual(agenda[1], {
    tipo: 'tarefa',
    id: 'Abrir caixa',
    hora: null,
    titulo: 'Abrir caixa',
    feita: true,
  });
});

test('rotina do dia: a que abre naquele dia da semana, ou nenhuma', () => {
  const rotinas = [
    { id: 'r1', nome: 'Manhã', diasDaSemana: [1, 2, 3, 4, 5], itens: [] },
    { id: 'r2', nome: 'Sábado', diasDaSemana: [6], itens: [] },
  ];
  const dados = { ...vazio, rotinas };
  assert.deepEqual(doDia(dados, HOJE, HOJE).rotina, { id: 'r1', nome: 'Manhã' });
  assert.deepEqual(doDia(dados, '2026-11-21', HOJE).rotina, { id: 'r2', nome: 'Sábado' });
  assert.equal(doDia(dados, '2026-11-22', HOJE).rotina, null); // domingo
});

test('hábitos: contam os do dia, como no Painel; a fração é dos feitos e só até hoje', () => {
  const habitos = [
    habito('feito'),
    habito('falta'),
    habito('pulado'),
    habito('arquivado', { arquivado: true }),
    habito('fim de semana', { diasDaSemana: [0, 6] }),
    habito('agua', { tipo: 'numero', meta: 2, cor: 'ciano' }),
  ];
  const ontem = '2026-11-15'; // domingo
  const registros = {
    feito: { [HOJE]: 'feito', [ontem]: 'feito' },
    pulado: { [HOJE]: 'pulado' },
    arquivado: { [HOJE]: 'feito' },
    agua: { [HOJE]: 2, [ontem]: 1 },
  };
  const dados = { ...vazio, habitos, registros };

  const segunda = doDia(dados, HOJE, HOJE);
  assert.deepEqual(segunda.habitos, [
    { id: 'feito', nome: 'feito', cor: 'azul', feito: true },
    { id: 'falta', nome: 'falta', cor: 'azul', feito: false },
    { id: 'agua', nome: 'agua', cor: 'ciano', feito: true },
  ]);
  assert.equal(segunda.fracao, 2 / 3);

  // Domingo: o de fim de semana conta; a água abaixo da meta não está feita.
  const domingo = doDia(dados, ontem, HOJE);
  assert.deepEqual(
    domingo.habitos.map((h) => [h.id, h.feito]),
    [
      ['feito', true],
      ['falta', false],
      ['pulado', false],
      ['fim de semana', false],
      ['agua', false],
    ],
  );
  assert.equal(domingo.fracao, 1 / 5);

  // Dia futuro: os hábitos que contam aparecem, ainda não feitos, e não há fração.
  const amanha = doDia(dados, '2026-11-17', HOJE);
  assert.equal(amanha.habitos.length, 4);
  assert.equal(amanha.fracao, null);

  // Dia de pausa (férias): nenhum hábito conta, e sem hábito não há fração.
  const pausas = [{ id: 'p', nome: 'Férias', de: '2026-11-10', ate: '2026-11-12' }];
  assert.deepEqual(doDia({ ...dados, pausas }, '2026-11-11', HOJE).habitos, []);
  assert.equal(doDia({ ...dados, pausas }, '2026-11-11', HOJE).fracao, null);
  assert.equal(doDia(vazio, HOJE, HOJE).fracao, null);
});

test('mês: cada dia da grade com o que tem, os de fora do mês e o de hoje marcados', () => {
  const dados = { ...vazio, tarefas: [tarefa('Entrega', '2026-12-01')], habitos: [habito('h')] };
  const semanas = doMes(dados, '2026-12', HOJE);
  assert.equal(semanas.length, 5);
  const [domingo, segunda, terca] = semanas[0];
  assert.deepEqual([domingo.dia, domingo.foraDoMes, domingo.hoje], ['2026-11-29', true, false]);
  assert.equal(segunda.foraDoMes, true);
  assert.deepEqual([terca.dia, terca.foraDoMes], ['2026-12-01', false]);
  assert.deepEqual(
    terca.agenda.map((item) => item.titulo),
    ['Entrega'],
  );
  assert.equal(terca.fracao, null); // futuro

  const novembro = doMes(dados, '2026-11', HOJE).flat();
  assert.deepEqual(
    novembro.filter((dia) => dia.hoje).map((dia) => [dia.dia, dia.fracao]),
    [[HOJE, 0]],
  );
});
