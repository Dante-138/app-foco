import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAS_DA_AGENDA,
  agendaPorDia,
  eventosDoCalendario,
  trocarEventos,
} from '../../www/js/nucleo/agenda.js';
import { EVENTOS_POR_CALENDARIO, sanearRede } from '../../www/js/nucleo/rede.js';

const HOJE = '2026-11-16';
const GOOGLE = 'https://calendar.google.com/calendar/ical/exemplo/basic.ics';

const ical = (...linhas) => ['BEGIN:VCALENDAR', ...linhas, 'END:VCALENDAR'].join('\r\n');
const evento = (...linhas) => ['BEGIN:VEVENT', ...linhas, 'END:VEVENT'].join('\r\n');

test('do iCal para os eventos guardados: de 7 dias antes a 42 depois de hoje, com o id do calendário', () => {
  const texto = ical(
    evento('SUMMARY:Aula', 'DTSTART:20261102T193000', 'RRULE:FREQ=WEEKLY;COUNT=3'),
    evento('SUMMARY:Entrega', 'DTSTART;VALUE=DATE:20261117'),
    evento('SUMMARY:Semana que vem', 'DTSTART:20261123T193000'),
    evento('SUMMARY:Retrasado', 'DTSTART:20261108'),
  );
  assert.equal(DIAS_DA_AGENDA, 50);
  assert.deepEqual(eventosDoCalendario(texto, 'c1', HOJE), [
    { calendarioId: 'c1', titulo: 'Aula', dia: '2026-11-09', hora: '19:30' },
    { calendarioId: 'c1', titulo: 'Aula', dia: '2026-11-16', hora: '19:30' },
    { calendarioId: 'c1', titulo: 'Entrega', dia: '2026-11-17', hora: null },
    { calendarioId: 'c1', titulo: 'Semana que vem', dia: '2026-11-23', hora: '19:30' },
  ]);
});

test('a janela vai de 9/11 (7 dias antes) a 28/12 (42 depois): um evento daqui a 20 dias entra', () => {
  const texto = ical(
    evento('SUMMARY:Daqui a 20 dias', 'DTSTART:20261206T100000'),
    evento('SUMMARY:Primeiro dia', 'DTSTART:20261109'),
    evento('SUMMARY:Último dia', 'DTSTART:20261228'),
    evento('SUMMARY:Antes', 'DTSTART:20261108'),
    evento('SUMMARY:Depois', 'DTSTART:20261229'),
  );
  assert.deepEqual(
    eventosDoCalendario(texto, 'c1', HOJE).map((e) => [e.titulo, e.dia]),
    [
      ['Primeiro dia', '2026-11-09'],
      ['Daqui a 20 dias', '2026-12-06'],
      ['Último dia', '2026-12-28'],
    ],
  );
});

test('o teto por calendário aguenta a janela: um evento por dia e vários por dia cabem', () => {
  const diario = evento('SUMMARY:Diário', 'DTSTART:20261101T080000', 'RRULE:FREQ=DAILY');
  const tres = ['A', 'B', 'C'].map((n) =>
    evento(`SUMMARY:${n}`, 'DTSTART:20261101T090000', 'RRULE:FREQ=DAILY'),
  );
  assert.equal(eventosDoCalendario(ical(diario), 'c1', HOJE).length, DIAS_DA_AGENDA);
  assert.equal(eventosDoCalendario(ical(diario, ...tres), 'c1', HOJE).length, 4 * DIAS_DA_AGENDA);
  assert.ok(4 * DIAS_DA_AGENDA <= EVENTOS_POR_CALENDARIO);
});

test('o que foi lido do iCal passa pelo saneador do armazenamento sem mudar', () => {
  const texto = ical(evento('SUMMARY:Aula', 'DTSTART:20261116T193000'), evento('DTSTART:20261117'));
  const eventos = eventosDoCalendario(texto, 'c1', HOJE);
  const rede = {
    calendarios: [{ id: 'c1', nome: 'Pessoal', url: GOOGLE }],
    cache: { agenda: { em: 1, eventos } },
  };
  assert.deepEqual(sanearRede(rede).cache.agenda.eventos, eventos);
});

test('calendário vazio devolve lista vazia; resposta que não é calendário devolve null', () => {
  assert.deepEqual(eventosDoCalendario(ical(), 'c1', HOJE), []);
  for (const resposta of ['<html>Entrar</html>', '', null, { erro: true }]) {
    assert.equal(eventosDoCalendario(resposta, 'c1', HOJE), null);
  }
});

test('cada calendário guarda no máximo EVENTOS_POR_CALENDARIO eventos, os mais próximos', () => {
  const muitos = Array.from({ length: EVENTOS_POR_CALENDARIO + 20 }, (_, i) =>
    evento(`SUMMARY:E${i}`, `DTSTART:202611${i < 20 ? 17 : 16}`),
  );
  const eventos = eventosDoCalendario(ical(...muitos), 'c1', HOJE);
  assert.equal(eventos.length, EVENTOS_POR_CALENDARIO);
  assert.ok(eventos.every((e) => e.dia === '2026-11-16'));
});

test('trocar os eventos de um calendário não mexe nos dos outros', () => {
  const eventos = [
    { calendarioId: 'c1', titulo: 'Velho', dia: HOJE, hora: null },
    { calendarioId: 'c2', titulo: 'Do outro', dia: HOJE, hora: null },
  ];
  const novos = [{ calendarioId: 'c1', titulo: 'Novo', dia: HOJE, hora: '10:00' }];
  assert.deepEqual(trocarEventos(eventos, 'c1', novos), [eventos[1], novos[0]]);
  assert.deepEqual(trocarEventos(eventos, 'c1', []), [eventos[1]]);
  assert.equal(eventos.length, 2); // a lista original fica como estava
});

test('agenda por dia: dia inteiro primeiro, depois pelo relógio, com o nome do calendário; só dias com evento', () => {
  const calendarios = [
    { id: 'c1', nome: 'Pessoal', url: GOOGLE },
    { id: 'c2', nome: 'Faculdade', url: GOOGLE },
  ];
  const eventos = [
    { calendarioId: 'c1', titulo: 'Dentista', dia: HOJE, hora: '14:00' },
    { calendarioId: 'c2', titulo: 'Prova', dia: '2026-11-17', hora: '19:30' },
    { calendarioId: 'c2', titulo: 'Entrega do trabalho', dia: HOJE, hora: null },
    { calendarioId: 'c2', titulo: 'Aula', dia: HOJE, hora: '08:00' },
    { calendarioId: 'c1', titulo: 'Academia', dia: HOJE, hora: '08:00' },
    { calendarioId: 'c1', titulo: 'Aniversário', dia: HOJE, hora: null },
    { calendarioId: 'c1', titulo: 'Depois de amanhã', dia: '2026-11-18', hora: null },
    { calendarioId: 'c1', titulo: 'Fora da janela', dia: '2026-11-19', hora: null },
    { calendarioId: 'apagado', titulo: 'De calendário removido', dia: HOJE, hora: null },
  ];
  assert.deepEqual(agendaPorDia(eventos, calendarios, HOJE, 3), [
    {
      dia: HOJE,
      rotulo: 'Hoje',
      eventos: [
        { hora: null, titulo: 'Aniversário', calendario: 'Pessoal' },
        { hora: null, titulo: 'Entrega do trabalho', calendario: 'Faculdade' },
        { hora: '08:00', titulo: 'Academia', calendario: 'Pessoal' },
        { hora: '08:00', titulo: 'Aula', calendario: 'Faculdade' },
        { hora: '14:00', titulo: 'Dentista', calendario: 'Pessoal' },
      ],
    },
    {
      dia: '2026-11-17',
      rotulo: 'Amanhã',
      eventos: [{ hora: '19:30', titulo: 'Prova', calendario: 'Faculdade' }],
    },
    {
      dia: '2026-11-18',
      rotulo: 'qua., 18 de nov.',
      eventos: [{ hora: null, titulo: 'Depois de amanhã', calendario: 'Pessoal' }],
    },
  ]);
  assert.deepEqual(agendaPorDia([], calendarios, HOJE, 3), []);
  // Dia sem evento no meio não aparece; na virada do mês, amanhã é o dia 1.
  const virada = [{ calendarioId: 'c1', titulo: 'Dia 1', dia: '2026-12-01', hora: null }];
  assert.deepEqual(
    agendaPorDia(virada, calendarios, '2026-11-30', 3).map((g) => [g.dia, g.rotulo]),
    [['2026-12-01', 'Amanhã']],
  );
});
