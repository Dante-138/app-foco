import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SECOES,
  listarSecoes,
  resumoDaAgenda,
  resumoDaAparencia,
  resumoDaSincronia,
  resumoDasNotificacoes,
  resumoDosAlarmes,
  resumoDasPausas,
  resumoDoSobre,
  resumoDosDados,
} from '../../www/js/nucleo/ajustes.js';
import { ERRO } from '../../www/js/nucleo/sincronia-firebase.js';

const DIA = '2026-12-12';

test('aparência: o nome do tema; tema desconhecido vale como escuro', () => {
  assert.deepEqual(['escuro', 'claro', 'sistema'].map(resumoDaAparencia), ['Escuro', 'Claro', 'Sistema']);
  assert.equal(resumoDaAparencia('roxo'), 'Escuro');
});

test('notificações: conta o lembrete das tarefas e cada aviso do dia ligado', () => {
  const avisos = { manha: true, noite: true, rotina: false, habitos: true };
  const resumo = (parte) => resumoDasNotificacoes({ disponivel: true, lembretes: true, avisos, ...parte });
  assert.equal(resumo({}), '4 ligadas');
  assert.equal(resumo({ avisos: { ...avisos, rotina: true } }), '5 ligadas');
  assert.equal(resumo({ avisos: { manha: false, noite: false, rotina: false, habitos: false } }), '1 ligada');
  // Só o valor verdadeiro conta.
  assert.equal(resumo({ avisos: { manha: 'sim', noite: 1 } }), '1 ligada');
  // Lembretes desligados: nada avisa, qualquer que seja a escolha de cada aviso.
  assert.equal(resumo({ lembretes: false }), 'Desligadas');
  assert.equal(resumo({ disponivel: false }), 'Indisponível');
});

test('alarmes: quantos estão ligados, ou "Nenhum"', () => {
  assert.equal(resumoDosAlarmes(0), 'Nenhum');
  assert.equal(resumoDosAlarmes(1), '1 ligado');
  assert.equal(resumoDosAlarmes(5), '5 ligados');
});

test('pausas: a em curso, senão a próxima, senão nada', () => {
  const ferias = { id: 'a', nome: 'Férias', de: '2026-12-21', ate: '2027-01-03' };
  const feriado = { id: 'b', nome: 'Feriado', de: '2026-12-25', ate: '2026-12-25' };
  const velha = { id: 'c', nome: 'Antiga', de: '2026-11-01', ate: '2026-11-05' };
  assert.equal(resumoDasPausas([], DIA), '');
  assert.equal(resumoDasPausas([velha], DIA), '');
  // A próxima é a que começa antes, na ordem em que vierem.
  assert.equal(resumoDasPausas([feriado, ferias, velha], DIA), 'Férias em seg., 21 de dez.');
  assert.equal(resumoDasPausas([ferias, feriado], DIA), 'Férias em seg., 21 de dez.');
  // Em curso: até quando; de um dia só, "hoje".
  assert.equal(resumoDasPausas([ferias, velha], '2026-12-30'), 'Férias até 3 de jan. de 2027');
  assert.equal(resumoDasPausas([ferias, feriado], '2026-12-25'), 'Férias até 3 de jan. de 2027');
  assert.equal(resumoDasPausas([feriado], '2026-12-25'), 'Feriado hoje');
  // Duas em curso: vale a que termina por último, em qualquer ordem.
  const curta = { id: 'd', nome: 'Curta', de: '2026-12-20', ate: '2026-12-24' };
  const longa = { id: 'e', nome: 'Longa', de: '2026-12-22', ate: '2026-12-28' };
  assert.equal(resumoDasPausas([curta, longa], '2026-12-23'), 'Longa até seg., 28 de dez.');
  assert.equal(resumoDasPausas([longa, curta], '2026-12-23'), 'Longa até seg., 28 de dez.');
});

test('agenda e clima: quantos calendários', () => {
  const resumo = (calendarios, disponivel = true) => resumoDaAgenda({ disponivel, calendarios });
  assert.deepEqual(
    [0, 1, 2].map((n) => resumo(n)),
    ['Nenhum calendário', '1 calendário', '2 calendários'],
  );
  assert.equal(resumo(2, false), 'Indisponível');
});

test('sincronia: desligada, em curso, com falha ou há quanto tempo sincronizou', () => {
  const AGORA = Date.UTC(2026, 11, 12, 15, 0, 0);
  const base = { disponivel: true, ligada: true, rodando: false, ultima: null, erro: null };
  const resumo = (parte) => resumoDaSincronia({ ...base, ...parte }, AGORA);
  assert.equal(resumo({ disponivel: false }), 'Indisponível');
  assert.equal(resumo({ ligada: false }), 'Desligada');
  assert.equal(resumo({ ligada: false, erro: ERRO.CREDENCIAIS }), 'Desligada');
  assert.equal(resumo({ rodando: true }), 'Sincronizando');
  assert.equal(resumo({ erro: ERRO.REDE }), 'Sem internet');
  assert.equal(resumo({ erro: ERRO.RECUSADO }), 'Acesso recusado');
  assert.equal(resumo({ erro: ERRO.GRANDE }), 'Dados grandes demais');
  assert.equal(resumo({ erro: ERRO.STATUS }), 'Falha no Firebase');
  assert.equal(resumo({ erro: ERRO.SEM_COMPRESSAO }), 'Indisponível neste navegador');
  assert.equal(resumo({ erro: ERRO.ARQUIVO }), 'Arquivo ilegível');
  assert.equal(resumo({ erro: ERRO.VERSAO }), 'Atualize o app');
  assert.equal(resumo({}), 'Ainda não sincronizou');
  const antes = (ms) => resumo({ ultima: AGORA - ms });
  const MIN = 60_000;
  assert.equal(antes(0), 'Sincronizou agora');
  assert.equal(antes(59_999), 'Sincronizou agora');
  assert.equal(antes(MIN), 'Sincronizou há 1 min');
  assert.equal(antes(59 * MIN + 59_000), 'Sincronizou há 59 min');
  assert.equal(antes(60 * MIN), 'Sincronizou há 1 h');
  assert.equal(antes(23 * 60 * MIN + 59 * MIN), 'Sincronizou há 23 h');
  assert.equal(antes(24 * 60 * MIN), 'Sincronizou há 1 dia');
  assert.equal(antes(50 * 60 * MIN), 'Sincronizou há 2 dias');
  // Relógio que voltou no tempo.
  assert.equal(antes(-5 * MIN), 'Sincronizou agora');
});

test('dados: a data da última cópia, se houver', () => {
  assert.equal(resumoDosDados('2026-12-12'), 'Copiado em 12/12/2026');
  assert.equal(resumoDosDados('2027-01-05'), 'Copiado em 05/01/2027');
  for (const invalido of [null, undefined, '', 'ontem', '2026-02-30', 20261212]) {
    assert.equal(resumoDosDados(invalido), '');
  }
});

test('sobre: a versão', () => {
  assert.equal(resumoDoSobre('0.1.0'), 'Versão 0.1.0');
});

const CONTEXTO = {
  tema: 'claro',
  notificacoes: {
    disponivel: true,
    lembretes: true,
    avisos: { manha: true, noite: true, rotina: false, habitos: true },
  },
  pausas: [{ id: 'a', nome: 'Férias', de: '2026-12-21', ate: '2027-01-03' }],
  dia: DIA,
  agenda: { disponivel: true, calendarios: 2 },
  sincronia: { disponivel: true, ligada: false, rodando: false, ultima: null, erro: null },
  agora: Date.UTC(2026, 11, 12, 15, 0, 0),
  ultimaCopia: '2026-12-10',
  versao: '0.1.0',
};

test('a lista monta as sete seções na ordem, cada uma com o seu resumo', () => {
  assert.deepEqual(listarSecoes(CONTEXTO), [
    { id: 'aparencia', nome: 'Aparência', resumo: 'Claro' },
    { id: 'notificacoes', nome: 'Notificações', resumo: '4 ligadas' },
    { id: 'pausas', nome: 'Pausas', resumo: 'Férias em seg., 21 de dez.' },
    { id: 'agenda', nome: 'Agenda e clima', resumo: '2 calendários' },
    { id: 'sincronia', nome: 'Sincronia', resumo: 'Desligada' },
    { id: 'dados', nome: 'Dados', resumo: 'Copiado em 10/12/2026' },
    { id: 'sobre', nome: 'Sobre', resumo: 'Versão 0.1.0' },
  ]);
});

test('toda seção tem id único, nome e um resumo em texto: seção nova é só uma entrada', () => {
  assert.equal(new Set(SECOES.map((s) => s.id)).size, SECOES.length);
  for (const secao of SECOES) {
    assert.match(secao.id, /^[a-z]+$/);
    assert.ok(secao.nome.trim() !== '');
    assert.equal(typeof secao.resumo(CONTEXTO), 'string');
  }
  assert.throws(() => SECOES.push({}), TypeError);
});
