import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAS_DA_AGENDA_NO_PAINEL,
  PROXIMOS_DA_ROTINA,
  TAREFAS_NO_PAINEL,
  resumoDoDia,
} from '../../www/js/nucleo/painel.js';

const HOJE = '2026-11-13';
const item = (id, hora = null) => ({ id, tipo: 'item', texto: id, hora });
const secao = (id) => ({ id, tipo: 'secao', texto: id, hora: null });
const vazio = {
  rotina: null,
  marcadas: new Set(),
  habitos: [],
  registros: {},
  tarefas: [],
  dia: HOJE,
  hora: '10:00',
};
const ids = (itens) => itens.map((i) => i.id);

let n = 0;
const tarefa = (titulo, prazo, extra = {}) => {
  n += 1;
  return { titulo, prazo, hora: null, feita: false, criadaEm: n, ...extra };
};

test('os limites do Painel', () => {
  assert.equal(PROXIMOS_DA_ROTINA, 3);
  assert.equal(TAREFAS_NO_PAINEL, 8);
  assert.equal(DIAS_DA_AGENDA_NO_PAINEL, 3);
});

test('dia sem nada: nenhum bloco, e a agenda vem vazia', () => {
  assert.deepEqual(resumoDoDia(vazio), {
    barras: null,
    rotina: null,
    habitos: null,
    tarefas: null,
    agenda: [],
    alarme: null,
    aviso: null,
  });
});

// ------------------------------------------------------------------ rotina

test('rotina sem itens (só seções) ou sem rotina: sem bloco', () => {
  assert.equal(resumoDoDia({ ...vazio, rotina: { nome: 'R', itens: [secao('MANHÃ')] } }).rotina, null);
  assert.equal(resumoDoDia({ ...vazio, rotina: { nome: 'R', itens: [] } }).rotina, null);
});

test('rotina sem horário: o destaque é o primeiro que falta e os próximos seguem a ordem, até o limite', () => {
  const rotina = {
    nome: 'Manhã',
    itens: [secao('MANHÃ'), item('a'), item('b'), item('c'), item('d'), item('e')],
  };
  const r = resumoDoDia({ ...vazio, rotina, marcadas: new Set(['a']) }).rotina;
  assert.equal(r.nome, 'Manhã');
  assert.deepEqual([r.feitos, r.total, r.feita], [1, 5, false]);
  assert.deepEqual([r.destaque.item.id, r.destaque.feito], ['b', false]);
  assert.deepEqual(ids(r.proximos), ['c', 'd', 'e']);
  assert.deepEqual([r.depois, r.atrasados], [null, 0]);
});

test('rotina toda feita: sem destaque nem próximos, só "feita"', () => {
  const rotina = { nome: 'R', itens: [item('a'), item('b')] };
  const r = resumoDoDia({ ...vazio, rotina, marcadas: new Set(['a', 'b']) }).rotina;
  assert.deepEqual([r.feita, r.destaque, r.proximos, r.feitos, r.total], [true, null, [], 2, 2]);
});

const COM_HORAS = {
  nome: 'Dia',
  itens: [
    secao('MANHÃ'),
    item('acordar', '06:30'),
    item('cama'),
    item('cafe', '07:00'),
    item('mochila'),
    item('chave'),
    item('onibus'),
    secao('TRABALHO'),
    item('ponto', '09:00'),
    item('almoco', '12:00'),
  ],
};
const noRelogio = (hora, marcadas = []) => {
  const r = resumoDoDia({ ...vazio, rotina: COM_HORAS, marcadas: new Set(marcadas), hora }).rotina;
  return { ...r, destaque: [r.destaque.item.id, r.destaque.feito], proximos: ids(r.proximos) };
};

test('rotina com horário: o destaque é o item do horário atual e traz o próximo horário', () => {
  assert.deepEqual(noRelogio('07:10', ['acordar', 'cama']), {
    nome: 'Dia',
    feitos: 2,
    total: 8,
    feita: false,
    destaque: ['cafe', false],
    proximos: ['mochila', 'chave', 'onibus', 'ponto'], // o das 09:00 entra além do limite
    depois: { id: 'ponto', faltam: 110 },
    atrasados: 0,
  });
});

test('rotina com horário: o que ficou para trás conta como atrasado e vem no fim da lista', () => {
  const r = noRelogio('09:30', ['acordar']);
  assert.deepEqual(r.destaque, ['ponto', false]);
  assert.deepEqual(r.proximos, ['almoco', 'cama', 'cafe']);
  assert.deepEqual([r.depois, r.atrasados], [{ id: 'almoco', faltam: 150 }, 1]);
});

test('rotina com horário: o item atual marcado continua no destaque, marcado, e dá para desmarcar', () => {
  const r = noRelogio('07:10', ['acordar', 'cama', 'cafe']);
  assert.deepEqual(r.destaque, ['cafe', true]);
  assert.deepEqual(r.proximos, ['mochila', 'chave', 'onibus', 'ponto']);
});

test('rotina com horário: próximo já marcado some do "depois"; antes do primeiro horário o destaque é o primeiro que falta', () => {
  const marcado = noRelogio('07:10', ['ponto']);
  assert.equal(marcado.depois, null);
  assert.deepEqual(marcado.proximos, ['mochila', 'chave', 'onibus']);
  const cedo = noRelogio('05:00');
  assert.deepEqual(cedo.destaque, ['acordar', false]);
  assert.deepEqual(cedo.proximos, ['cama', 'cafe', 'mochila']);
});

test('rotina com horário: o próximo horário que já é o destaque não repete na lista', () => {
  // Antes do primeiro horário, o destaque é "acordar", que também é o próximo item com horário.
  const cedo = noRelogio('05:00');
  assert.deepEqual(cedo.depois, { id: 'acordar', faltam: 90 });
  assert.equal(cedo.proximos.includes('acordar'), false);
});

test('virada de dia: à meia-noite ainda não chegou horário nenhum e as marcas do dia anterior não valem', () => {
  const r = resumoDoDia({
    ...vazio,
    rotina: COM_HORAS,
    marcadas: new Set(), // as marcas zeram na virada (store.js)
    hora: '00:00',
  }).rotina;
  assert.deepEqual([r.feitos, r.destaque.item.id, r.destaque.feito], [0, 'acordar', false]);
  assert.deepEqual(r.depois, { id: 'acordar', faltam: 390 });
});

// ----------------------------------------------------------------- hábitos

test('hábitos: só os que faltam hoje, na ordem da lista, com o contador; arquivado e pulado saem da conta', () => {
  const habitos = [
    { id: 'feito', tipo: 'simnao', arquivado: false },
    { id: 'falta', tipo: 'simnao', arquivado: false },
    { id: 'pulado', tipo: 'simnao', arquivado: false },
    { id: 'velho', tipo: 'simnao', arquivado: true },
    { id: 'agua', tipo: 'numero', meta: 2, arquivado: false },
    { id: 'pouca', tipo: 'numero', meta: 2, arquivado: false },
  ];
  const registros = {
    feito: { [HOJE]: 'feito' },
    pulado: { [HOJE]: 'pulado' },
    velho: { [HOJE]: 'feito' },
    agua: { [HOJE]: 3 },
    pouca: { [HOJE]: 1, '2026-11-12': 5 },
  };
  const r = resumoDoDia({ ...vazio, habitos, registros }).habitos;
  assert.deepEqual([r.feitos, r.total], [2, 4]);
  assert.deepEqual(
    r.pendentes.map((p) => p.habito.id),
    ['falta', 'pouca'],
  );
});

test('hábitos: tudo feito ou nada pedido hoje, o bloco some; o recém-marcado fica neste desenho', () => {
  const habitos = [{ id: 'a', tipo: 'simnao', arquivado: false }];
  const registros = { a: { [HOJE]: 'feito' } };
  assert.equal(resumoDoDia({ ...vazio, habitos, registros }).habitos, null);
  assert.equal(resumoDoDia({ ...vazio, habitos: [] }).habitos, null);
  const mantido = resumoDoDia({ ...vazio, habitos, registros, manter: 'a' }).habitos;
  assert.deepEqual([mantido.feitos, mantido.total, mantido.pendentes.length], [1, 1, 1]);
});

test('hábitos: sequência em risco vem na linha do hábito (dias até ontem); sem risco, null', () => {
  const seguidos = (dias) =>
    Object.fromEntries(
      Array.from({ length: dias }, (_, i) => [`2026-11-${String(12 - i).padStart(2, '0')}`, 'feito']),
    );
  const habitos = [
    { id: 'longa', tipo: 'simnao', arquivado: false },
    { id: 'curta', tipo: 'simnao', arquivado: false },
    { id: 'nova', tipo: 'simnao', arquivado: false },
  ];
  const registros = { longa: seguidos(5), curta: seguidos(1) };
  const r = resumoDoDia({ ...vazio, habitos, registros }).habitos;
  assert.deepEqual(
    r.pendentes.map((p) => [p.habito.id, p.emRisco]),
    [
      ['longa', 5],
      ['curta', null], // um dia só não é sequência
      ['nova', null],
    ],
  );
});

test('hábitos: fora dos dias da semana do hábito, ele sai da conta do dia', () => {
  const habitos = [
    { id: 'uteis', tipo: 'simnao', diasDaSemana: [1, 2, 3, 4, 5] },
    { id: 'sabado', tipo: 'simnao', diasDaSemana: [6] },
  ];
  // 14/11/2026 é sábado.
  const r = resumoDoDia({
    ...vazio,
    habitos,
    registros: { sabado: { '2026-11-14': 'feito' } },
    dia: '2026-11-14',
  });
  assert.equal(r.habitos, null);
  assert.deepEqual(r.barras[0], { ...r.barras[0], feitos: 1, total: 1 });
});

test('hábitos: em dia de pausa (férias ou feriado) saem da conta do dia, menos o que foi feito', () => {
  const habitos = [
    { id: 'a', tipo: 'simnao', diasDaSemana: [0, 1, 2, 3, 4, 5, 6] },
    { id: 'b', tipo: 'simnao', diasDaSemana: [0, 1, 2, 3, 4, 5, 6] },
  ];
  const pausas = [{ id: 'p', nome: 'Férias', de: '2026-11-10', ate: '2026-11-20' }];
  const registros = { b: { [HOJE]: 'feito' } };
  const sem = resumoDoDia({ ...vazio, habitos, registros }).habitos;
  assert.deepEqual([sem.feitos, sem.total], [1, 2]);
  const com = resumoDoDia({ ...vazio, habitos, registros, pausas });
  assert.equal(com.habitos, null);
  assert.deepEqual([com.barras[0].feitos, com.barras[0].total], [1, 1]);
});

// ----------------------------------------------------------------- tarefas

test('tarefas: atrasadas primeiro, depois as de hoje; amanhã só conta; sem data e futuras ficam fora', () => {
  const tarefas = [
    tarefa('amanhã', '2026-11-14'),
    tarefa('sem data', null),
    tarefa('feita hoje', HOJE, { feita: true }),
    tarefa('hoje à tarde', HOJE, { hora: '15:00' }),
    tarefa('hoje sem hora', HOJE),
    tarefa('atrasada', '2026-11-10', { hora: '08:30' }),
    tarefa('mais tarde', '2026-11-20'),
  ];
  const r = resumoDoDia({ ...vazio, tarefas }).tarefas;
  assert.deepEqual([r.total, r.atrasadas, r.restantes, r.amanha], [3, 1, 0, 1]);
  assert.deepEqual(
    r.linhas.map((l) => [l.tarefa.titulo, l.atrasada, l.sub]),
    [
      ['atrasada', true, 'ter., 10 de nov., 08:30'],
      ['hoje à tarde', false, '15:00'],
      ['hoje sem hora', false, ''],
    ],
  );
});

test('tarefas: passando do limite, as que sobram viram "restantes"', () => {
  const tarefas = Array.from({ length: TAREFAS_NO_PAINEL + 3 }, (_, i) => tarefa(`t${i}`, HOJE));
  const r = resumoDoDia({ ...vazio, tarefas }).tarefas;
  assert.deepEqual([r.total, r.linhas.length, r.restantes], [TAREFAS_NO_PAINEL + 3, TAREFAS_NO_PAINEL, 3]);
});

test('tarefas: só com tarefa para amanhã o bloco traz a contagem; nada disso, o bloco some', () => {
  const soAmanha = resumoDoDia({ ...vazio, tarefas: [tarefa('x', '2026-11-14'), tarefa('y', '2026-11-14')] });
  assert.deepEqual([soAmanha.tarefas.total, soAmanha.tarefas.linhas, soAmanha.tarefas.amanha], [0, [], 2]);
  assert.equal(
    resumoDoDia({ ...vazio, tarefas: [tarefa('x', '2026-11-20'), tarefa('y', null)] }).tarefas,
    null,
  );
});

test('tarefas: na virada do mês, amanhã é o dia 1', () => {
  const r = resumoDoDia({ ...vazio, dia: '2026-11-30', tarefas: [tarefa('x', '2026-12-01')] });
  assert.equal(r.tarefas.amanha, 1);
});

// ------------------------------------------------------------------ barras

test('barras: Disciplina conta os hábitos pedidos, Execução a rotina e Entrega as tarefas com prazo até hoje', () => {
  // A meia-noite local de HOJE, em milissegundos, separa o que foi concluído hoje.
  const meiaNoite = new Date(2026, 10, 13).getTime();
  const feita = (prazo, feitaEm) => tarefa('f', prazo, { feita: true, feitaEm });
  const { barras } = resumoDoDia({
    ...vazio,
    rotina: { nome: 'R', itens: [secao('MANHÃ'), item('a'), item('b'), item('c'), item('d')] },
    marcadas: new Set(['a', 'b', 'c']),
    habitos: [
      { id: 'feito', tipo: 'simnao', arquivado: false },
      { id: 'falta', tipo: 'simnao', arquivado: false },
      { id: 'folga', tipo: 'simnao', arquivado: false },
      { id: 'velho', tipo: 'simnao', arquivado: true },
    ],
    registros: { feito: { [HOJE]: 'feito' }, folga: { [HOJE]: 'pulado' }, velho: { [HOJE]: 'feito' } },
    tarefas: [
      tarefa('t', HOJE), // pendente para hoje
      tarefa('t', '2026-11-10'), // pendente atrasada
      tarefa('t', '2026-11-20'), // futura: não entra
      tarefa('t', null), // sem data: não entra
      feita(HOJE, meiaNoite + 3_600_000), // concluída hoje, com prazo de hoje
      feita('2026-11-10', meiaNoite), // atrasada concluída hoje, no primeiro instante do dia
      feita(HOJE, meiaNoite - 1), // concluída ontem: não entra
      feita('2026-11-20', meiaNoite + 1), // adiantada, com prazo futuro: não entra
      feita(null, meiaNoite + 1), // sem data: não entra
    ],
  });
  assert.deepEqual(
    barras.map(({ chave, nome, feitos, total }) => [chave, nome, feitos, total]),
    [
      ['disciplina', 'Disciplina', 1, 2],
      ['execucao', 'Execução', 3, 4],
      ['entrega', 'Entrega', 2, 4],
    ],
  );
  assert.deepEqual(
    barras.map((b) => b.parcelas),
    [
      [
        { rotulo: 'Hábitos cumpridos hoje', valor: 1 },
        { rotulo: 'Hábitos que o dia pede', valor: 2 },
      ],
      [
        { rotulo: 'Itens da rotina marcados', valor: 3 },
        { rotulo: 'Itens da rotina', valor: 4 },
      ],
      [
        { rotulo: 'Tarefas concluídas hoje', valor: 2 },
        { rotulo: 'Tarefas atrasadas e de hoje que faltam', valor: 2 },
      ],
    ],
  );
});

test('barras: um eixo sem nada pedido fica em 0 de 0 e as outras seguem; os três zerados, sem bloco', () => {
  const habitos = [{ id: 'a', tipo: 'simnao', arquivado: false }];
  const { barras } = resumoDoDia({ ...vazio, habitos });
  assert.deepEqual(
    barras.map((b) => [b.feitos, b.total]),
    [
      [0, 1],
      [0, 0],
      [0, 0],
    ],
  );
  assert.equal(resumoDoDia(vazio).barras, null);
});

test('tudo feito: barras cheias, e só a rotina diz que acabou', () => {
  const r = resumoDoDia({
    ...vazio,
    rotina: { nome: 'R', itens: [item('a')] },
    marcadas: new Set(['a']),
    habitos: [{ id: 'h', tipo: 'simnao', arquivado: false }],
    registros: { h: { [HOJE]: 'feito' } },
    tarefas: [tarefa('t', HOJE, { feita: true, feitaEm: new Date(2026, 10, 13, 9).getTime() })],
  });
  assert.deepEqual(
    r.barras.map((b) => [b.feitos, b.total]),
    [
      [1, 1],
      [1, 1],
      [1, 1],
    ],
  );
  assert.deepEqual([r.rotina.feita, r.habitos, r.tarefas], [true, null, null]);
});

// ------------------------------------------------------------------ agenda

test('agenda: hoje e os 2 dias seguintes, agrupados por dia, sem o que é de calendário removido', () => {
  const calendarios = [{ id: 'c', nome: 'Pessoal' }];
  const evento = (titulo, dia, hora = null, calendarioId = 'c') => ({ calendarioId, titulo, dia, hora });
  const eventos = [
    evento('Depois', '2026-11-15', '09:00'),
    evento('Hoje 2', HOJE, '14:00'),
    evento('Hoje 1', HOJE),
    evento('Longe', '2026-11-16'),
    evento('Removido', HOJE, null, 'apagado'),
  ];
  const { agenda } = resumoDoDia({ ...vazio, eventos, calendarios });
  assert.deepEqual(
    agenda.map((g) => [g.rotulo, g.eventos.map((e) => e.titulo)]),
    [
      ['Hoje', ['Hoje 1', 'Hoje 2']],
      ['dom., 15 de nov.', ['Depois']],
    ],
  );
});

// ------------------------------------------------------------ próximo aviso

test('próximo aviso: o primeiro do plano que ainda não passou, com hora, título e origem', () => {
  const avisos = [
    { quando: '2026-11-13T09:00', titulo: 'Já foi', tipo: 'tarefa' },
    { quando: '2026-11-13T10:00', titulo: 'Agora mesmo', tipo: 'tarefa' }, // a hora de agora já passou
    { quando: '2026-11-13T15:30', titulo: 'Entregar o relatório', tipo: 'tarefa' },
    { quando: '2026-11-13T22:00', titulo: 'Revisão do dia', tipo: 'noite' },
  ];
  assert.deepEqual(resumoDoDia({ ...vazio, avisos }).aviso, {
    quando: '2026-11-13T15:30',
    hora: '15:30',
    titulo: 'Entregar o relatório',
    origem: 'tarefa',
    rotuloDaOrigem: 'Tarefa',
    rotuloDoDia: '',
  });
});

test('próximo aviso: com a lista fora de ordem, o de menor momento (tarefas e depois avisos do dia)', () => {
  // Como o plano chega do app: os avisos das tarefas e, colados depois, os do dia.
  const avisos = [
    { quando: '2026-11-14T09:00', titulo: 'Ligar para o banco', tipo: 'tarefa' },
    { quando: '2026-11-13T22:00', titulo: 'Revisão do dia', tipo: 'noite' },
  ];
  const aviso = resumoDoDia({ ...vazio, avisos }).aviso;
  assert.equal(aviso.quando, '2026-11-13T22:00');
  assert.equal(aviso.titulo, 'Revisão do dia');
  assert.equal(aviso.rotuloDoDia, '');
});

test('próximo aviso: empate de momento fica com o primeiro da lista', () => {
  const avisos = [
    { quando: '2026-11-13T19:00', titulo: 'Depois', tipo: 'noite' },
    { quando: '2026-11-13T18:00', titulo: 'Primeiro', tipo: 'tarefa' },
    { quando: '2026-11-13T18:00', titulo: 'Segundo', tipo: 'habito' },
  ];
  assert.equal(resumoDoDia({ ...vazio, avisos }).aviso.titulo, 'Primeiro');
});

test('próximo aviso: de amanhã diz "amanhã"; de outro dia, a data; sem plano ou tudo passado, nada', () => {
  const de = (quando, tipo) => resumoDoDia({ ...vazio, avisos: [{ quando, titulo: 'x', tipo }] }).aviso;
  assert.equal(de('2026-11-14T07:00', 'manha').rotuloDoDia, 'amanhã');
  assert.equal(de('2026-11-14T07:00', 'manha').rotuloDaOrigem, 'Resumo do dia');
  assert.equal(de('2026-11-16T07:00', 'habito').rotuloDoDia, 'seg., 16 de nov.');
  assert.deepEqual(
    ['noite', 'rotina', 'habito', 'desconhecido'].map((tipo) => de('2026-11-13T22:00', tipo).rotuloDaOrigem),
    ['Revisão do dia', 'Rotina', 'Hábito', 'Aviso'],
  );
  assert.equal(resumoDoDia({ ...vazio, avisos: [] }).aviso, null);
  assert.equal(de('2026-11-13T08:00', 'tarefa'), null);
});

test('próximo aviso: o aviso de alarme não entra; vale o seguinte que não é de alarme', () => {
  const avisos = [
    { quando: '2026-11-13T11:00', titulo: 'Acordar', tipo: 'alarme' },
    { quando: '2026-11-13T12:00', titulo: 'Almoço', tipo: 'tarefa' },
  ];
  assert.equal(resumoDoDia({ ...vazio, avisos }).aviso.titulo, 'Almoço');
  assert.equal(resumoDoDia({ ...vazio, avisos: avisos.slice(0, 1) }).aviso, null);
});

// ----------------------------------------------------------- próximo alarme

const proximo = (extra = {}) => ({
  dia: HOJE,
  hora: '18:30',
  quando: `${HOJE}T18:30`,
  alarmeId: 'a',
  rotulo: 'Aula',
  grupoId: 'g',
  grupoNome: 'Facul',
  sequencia: [],
  ...extra,
});

test('próximo alarme: sem alarme ativo, nada', () => {
  assert.equal(resumoDoDia(vazio).alarme, null);
  assert.equal(resumoDoDia({ ...vazio, alarme: null }).alarme, null);
});

test('próximo alarme: a hora, o rótulo, o grupo e as horas seguintes; hoje não leva dia', () => {
  assert.deepEqual(resumoDoDia({ ...vazio, alarme: proximo({ sequencia: ['18:40', '18:50'] }) }).alarme, {
    hora: '18:30',
    rotuloDoDia: '',
    rotulo: 'Aula',
    grupo: 'Facul',
    depois: ['18:40', '18:50'],
    semAviso: false,
  });
  const solto = proximo({ rotulo: '', grupoId: null, grupoNome: null });
  assert.deepEqual(resumoDoDia({ ...vazio, alarme: solto }).alarme, {
    hora: '18:30',
    rotuloDoDia: '',
    rotulo: '',
    grupo: null,
    depois: [],
    semAviso: false,
  });
});

test('próximo alarme: com a chave "Lembretes" desligada o bloco avisa que nada vai tocar', () => {
  const alarme = (lembretes) => resumoDoDia({ ...vazio, alarme: proximo(), lembretes }).alarme;
  assert.equal(alarme(false).semAviso, true);
  assert.equal(alarme(true).semAviso, false);
  assert.equal(resumoDoDia({ ...vazio, alarme: proximo() }).alarme.semAviso, false);
  // Sem alarme ativo não há bloco para avisar nada.
  assert.equal(resumoDoDia({ ...vazio, lembretes: false }).alarme, null);
});

test('próximo alarme: de amanhã diz "amanhã"; de outro dia, a data curta', () => {
  const de = (dia) => resumoDoDia({ ...vazio, alarme: proximo({ dia }) }).alarme.rotuloDoDia;
  assert.equal(de('2026-11-14'), 'amanhã');
  assert.equal(de('2026-11-16'), 'seg., 16 de nov.');
  assert.equal(de('2027-01-10'), '10 de jan. de 2027');
});
