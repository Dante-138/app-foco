import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIAS_A_FRENTE,
  INTERVALOS_DE_SEQUENCIA,
  LIMITE_DE_ALARMES,
  LIMITE_DE_GRUPOS,
  MAXIMO_DE_ALARMES_NO_PLANO,
  MAXIMO_NA_SEQUENCIA,
  MINIMO_NA_SEQUENCIA,
  MOTIVO,
  TEXTO_DO_MOTIVO,
  TIPO_DE_AVISO_DO_ALARME,
  alarmeAtivo,
  alarmesPorGrupo,
  chaveDoAlarme,
  contarAtivos,
  criarAlarme,
  criarGrupo,
  criarSequencia,
  devolverAlarme,
  editarAlarme,
  excluirAlarme,
  excluirGrupo,
  horasDaSequencia,
  ligarAlarme,
  ligarGrupo,
  listarAlarmes,
  ocorrencias,
  planejarAlarmes,
  proximoAlarme,
  renomearGrupo,
  resumoDeRepeticao,
  textoDoProximo,
} from '../../www/js/nucleo/alarmes.js';
import { LIMITES } from '../../www/js/nucleo/esquema.js';
import { idDaNotificacao } from '../../www/js/nucleo/lembretes.js';
import { mudancas as mudancasDosAvisos } from '../../www/js/nucleo/sincronia.js';

// 2026-12-13 é um domingo (0); 14 é segunda (1); 19 é sábado (6).
const DOMINGO = '2026-12-13T08:00';

const alarme = (id, hora, extra = {}) => ({
  id,
  grupoId: null,
  rotulo: '',
  hora,
  dias: [0, 1, 2, 3, 4, 5, 6],
  data: null,
  ligado: true,
  ...extra,
});
const umaVez = (id, hora, data, extra = {}) => alarme(id, hora, { dias: [], data, ...extra });
const grupo = (id, nome = id, ligado = true) => ({ id, nome, ligado });
const estadoCom = (alarmes, gruposDeAlarme = []) => ({ outro: 'fica', gruposDeAlarme, alarmes });

function congelar(valor) {
  if (valor !== null && typeof valor === 'object' && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    Object.values(valor).forEach(congelar);
  }
  return valor;
}

let seqDeIds = 0;
const gerarId = () => `n${++seqDeIds}`;

test('as constantes são as da ordem', () => {
  assert.equal(LIMITE_DE_GRUPOS, 30);
  assert.equal(LIMITE_DE_ALARMES, 100);
  assert.deepEqual(INTERVALOS_DE_SEQUENCIA, [5, 10, 15, 20, 30]);
  assert.equal(MINIMO_NA_SEQUENCIA, 2);
  assert.equal(MAXIMO_NA_SEQUENCIA, 6);
  assert.equal(DIAS_A_FRENTE, 7);
  assert.equal(MAXIMO_DE_ALARMES_NO_PLANO, 60);
  assert.equal(TIPO_DE_AVISO_DO_ALARME, 'alarme');
});

test('cada motivo tem um texto para a tela', () => {
  assert.deepEqual(TEXTO_DO_MOTIVO, {
    'limite-de-grupos': 'Limite de 30 grupos',
    'limite-de-alarmes': 'Limite de 100 alarmes',
    'hora-invalida': 'Hora inválida',
    'grupo-inexistente': 'Grupo não encontrado',
    'alarme-inexistente': 'Alarme não encontrado',
    'sequencia-invalida': 'Sequência inválida',
  });
  assert.deepEqual(Object.values(MOTIVO).sort(), Object.keys(TEXTO_DO_MOTIVO).sort());
});

// ------------------------------------------------------------ alarmeAtivo

test('alarmeAtivo: o alarme precisa estar ligado', () => {
  assert.equal(alarmeAtivo(alarme('a', '09:00'), [], DOMINGO), true);
  assert.equal(alarmeAtivo(alarme('a', '09:00', { ligado: false }), [], DOMINGO), false);
});

test('alarmeAtivo: grupo desligado cala o alarme; grupo que não existe vale como sem grupo', () => {
  const dele = alarme('a', '09:00', { grupoId: 'g' });
  assert.equal(alarmeAtivo(dele, [grupo('g')], DOMINGO), true);
  assert.equal(alarmeAtivo(dele, [grupo('g', 'G', false)], DOMINGO), false);
  assert.equal(alarmeAtivo(dele, [grupo('outro', 'O', false)], DOMINGO), true);
  assert.equal(alarmeAtivo(dele, [], DOMINGO), true);
  // O alarme desligado continua desligado com o grupo ligado.
  assert.equal(alarmeAtivo({ ...dele, ligado: false }, [grupo('g')], DOMINGO), false);
});

test('alarmeAtivo: "uma vez" vale antes da hora, não no minuto exato nem depois', () => {
  const hoje = umaVez('a', '08:00', '2026-12-13');
  assert.equal(alarmeAtivo(hoje, [], '2026-12-13T07:59'), true);
  assert.equal(alarmeAtivo(hoje, [], '2026-12-13T08:00'), false);
  assert.equal(alarmeAtivo(hoje, [], '2026-12-13T08:01'), false);
  assert.equal(alarmeAtivo(hoje, [], '2026-12-14T07:00'), false);
  assert.equal(alarmeAtivo(umaVez('b', '08:00', '2026-12-14'), [], '2026-12-13T23:59'), true);
});

test('alarmeAtivo: sem dias e sem data nunca está ativo', () => {
  assert.equal(alarmeAtivo(umaVez('a', '09:00', null), [], DOMINGO), false);
});

// ------------------------------------------------------------- ocorrencias

test('chaveDoAlarme: ligado, e "uma vez" só enquanto ainda por vir; não olha o grupo', () => {
  assert.equal(chaveDoAlarme(alarme('a', '09:00'), DOMINGO), true);
  assert.equal(chaveDoAlarme(alarme('a', '09:00', { ligado: false }), DOMINGO), false);
  // Semanal vale mesmo com a hora de hoje já passada.
  assert.equal(chaveDoAlarme(alarme('a', '07:00', { dias: [0] }), DOMINGO), true);
  assert.equal(chaveDoAlarme(umaVez('u', '09:00', '2026-12-13'), DOMINGO), true);
  assert.equal(chaveDoAlarme(umaVez('u', '08:00', '2026-12-13'), DOMINGO), false);
  assert.equal(chaveDoAlarme(umaVez('u', '07:00', '2026-12-13'), DOMINGO), false);
  assert.equal(chaveDoAlarme(umaVez('u', '09:00', null), DOMINGO), false);
  assert.equal(chaveDoAlarme(umaVez('u', '09:00', '2026-12-13', { ligado: false }), DOMINGO), false);
  // O grupo desligado não muda a chave do alarme (só o alarmeAtivo).
  const doGrupo = alarme('a', '09:00', { grupoId: 'g' });
  assert.equal(chaveDoAlarme(doGrupo, DOMINGO), true);
  assert.equal(alarmeAtivo(doGrupo, [grupo('g', 'G', false)], DOMINGO), false);
});

test('ocorrencias: o alarme semanal que acabou de tocar aparece de novo 7 dias à frente', () => {
  const estado = estadoCom([alarme('a', '08:00', { dias: [0] })]);
  assert.deepEqual(
    ocorrencias(estado, '2026-12-13T08:00').map((o) => o.quando),
    ['2026-12-20T08:00'],
  );
  // Um minuto antes, só toca hoje: a da semana seguinte passa do limite de 7 dias.
  assert.deepEqual(
    ocorrencias(estado, '2026-12-13T07:59').map((o) => o.quando),
    ['2026-12-13T08:00'],
  );
  // Um minuto depois do limite, a ocorrência de 7 dias à frente ainda está fora.
  assert.deepEqual(
    ocorrencias(estado, '2026-12-13T08:01').map((o) => o.quando),
    ['2026-12-20T08:00'],
  );
});

test('ocorrencias: traz o dia, a hora, o id e o rótulo do alarme e o id e o nome do grupo', () => {
  const estado = estadoCom(
    [alarme('a', '09:30', { rotulo: 'Aula', grupoId: 'g', dias: [1] }), alarme('b', '10:00', { dias: [1] })],
    [grupo('g', 'Facul')],
  );
  assert.deepEqual(ocorrencias(estado, DOMINGO).slice(0, 2), [
    {
      dia: '2026-12-14',
      hora: '09:30',
      quando: '2026-12-14T09:30',
      alarmeId: 'a',
      rotulo: 'Aula',
      grupoId: 'g',
      grupoNome: 'Facul',
    },
    {
      dia: '2026-12-14',
      hora: '10:00',
      quando: '2026-12-14T10:00',
      alarmeId: 'b',
      rotulo: '',
      grupoId: null,
      grupoNome: null,
    },
  ]);
});

test('ocorrencias: vira a meia-noite e a semana', () => {
  const noite = estadoCom([alarme('a', '00:00'), alarme('b', '23:59', { dias: [6] })]);
  const lista = ocorrencias(noite, '2026-12-13T23:59', 2);
  assert.deepEqual(
    lista.map((o) => o.quando),
    ['2026-12-14T00:00', '2026-12-15T00:00'],
  );
  // Sábado para domingo: só o que tem o dia certo aparece em cada data.
  const semana = estadoCom([alarme('d', '07:00', { dias: [0] }), alarme('s', '07:00', { dias: [6] })]);
  assert.deepEqual(
    ocorrencias(semana, '2026-12-19T12:00', 2).map((o) => [o.quando, o.alarmeId]),
    [['2026-12-20T07:00', 'd']],
  );
  assert.deepEqual(
    ocorrencias(semana, '2026-12-19T12:00', 7).map((o) => [o.quando, o.alarmeId]),
    [
      ['2026-12-20T07:00', 'd'],
      ['2026-12-26T07:00', 's'],
    ],
  );
  // Virada de ano.
  assert.deepEqual(
    ocorrencias(estadoCom([alarme('a', '06:00')]), '2026-12-31T23:00', 1).map((o) => o.quando),
    ['2027-01-01T06:00'],
  );
});

test('ocorrencias: em ordem de tempo; no empate, pelo rótulo e depois pelo id', () => {
  const estado = estadoCom([
    alarme('z', '09:00', { rotulo: 'B' }),
    alarme('y', '09:00', { rotulo: 'A' }),
    alarme('x', '09:00', { rotulo: 'A' }),
    alarme('w', '09:00', { rotulo: '' }),
    alarme('v', '08:30', { rotulo: 'Z' }),
  ]);
  const hoje = ocorrencias(estado, '2026-12-13T07:00', 1);
  assert.deepEqual(
    hoje.map((o) => o.alarmeId),
    ['v', 'w', 'x', 'y', 'z'],
  );
  // A mesma ordem, qualquer que seja a ordem em que os alarmes estão guardados.
  const invertido = ocorrencias(estadoCom([...estado.alarmes].reverse()), '2026-12-13T07:00', 1);
  assert.deepEqual(invertido, hoje);
});

test('ocorrencias: respeita o número de dias à frente e só olha para depois de agora', () => {
  const estado = estadoCom([alarme('a', '07:00')]);
  assert.deepEqual(ocorrencias(estado, '2026-12-13T08:00', 0), []);
  assert.deepEqual(
    ocorrencias(estado, '2026-12-13T06:00', 1).map((o) => o.quando),
    ['2026-12-13T07:00'],
  );
  assert.equal(ocorrencias(estado, '2026-12-13T08:00').length, 7);
  assert.equal(ocorrencias(estado, '2026-12-13T06:00').length, 7);
  assert.equal(ocorrencias(estado, '2026-12-13T08:00', 3).length, 3);
  assert.deepEqual(ocorrencias(estado, '2026-12-13T08:00', -1), []);
});

test('ocorrencias: grupo desligado cala os alarmes dele, e religar devolve o estado de cada um', () => {
  const alarmes = [
    alarme('a', '09:00', { grupoId: 'g' }),
    alarme('b', '10:00', { grupoId: 'g', ligado: false }),
    alarme('c', '11:00'),
  ];
  const ligado = estadoCom(alarmes, [grupo('g', 'G', true)]);
  const desligado = ligarGrupo(ligado, 'g', false).estado;
  const ids = (estado) => [...new Set(ocorrencias(estado, DOMINGO, 1).map((o) => o.alarmeId))];
  assert.deepEqual(ids(ligado), ['a', 'c']);
  assert.deepEqual(ids(desligado), ['c']);
  const religado = ligarGrupo(desligado, 'g', true).estado;
  assert.deepEqual(ids(religado), ['a', 'c']);
  assert.deepEqual(religado, ligado);
  // O "ligado" de cada alarme não foi tocado enquanto o grupo esteve desligado.
  assert.deepEqual(
    desligado.alarmes.map((a) => a.ligado),
    [true, false, true],
  );
});

test('ocorrencias: "uma vez" toca só na data guardada, e só se ainda não passou', () => {
  const estado = estadoCom([
    umaVez('hoje', '09:00', '2026-12-13'),
    umaVez('passou', '07:00', '2026-12-13'),
    umaVez('amanha', '07:00', '2026-12-14'),
    umaVez('longe', '07:00', '2027-02-01'),
    umaVez('sem-data', '07:00', null),
  ]);
  assert.deepEqual(
    ocorrencias(estado, DOMINGO).map((o) => o.alarmeId),
    ['hoje', 'amanha'],
  );
});

test('ocorrencias: alarme de grupo que não existe vale como sem grupo', () => {
  const estado = estadoCom([alarme('a', '09:00', { grupoId: 'fantasma' })]);
  const [primeira] = ocorrencias(estado, DOMINGO);
  assert.equal(primeira.grupoId, null);
  assert.equal(primeira.grupoNome, null);
});

// ----------------------------------------------------------- proximoAlarme

test('proximoAlarme: null sem alarme ativo', () => {
  assert.equal(proximoAlarme(estadoCom([]), DOMINGO), null);
  assert.equal(proximoAlarme(estadoCom([alarme('a', '09:00', { ligado: false })]), DOMINGO), null);
});

test('proximoAlarme: a primeira ocorrência e as horas seguintes do mesmo grupo no mesmo dia', () => {
  const estado = estadoCom(
    [
      alarme('a', '06:00', { grupoId: 'g', rotulo: 'Acordar' }),
      alarme('b', '06:10', { grupoId: 'g' }),
      alarme('c', '06:05', { grupoId: 'outro' }),
      alarme('d', '06:20', { grupoId: 'g' }),
      alarme('e', '06:15'),
    ],
    [grupo('g', 'Facul'), grupo('outro')],
  );
  const proximo = proximoAlarme(estado, '2026-12-13T05:00');
  assert.deepEqual(proximo, {
    dia: '2026-12-13',
    hora: '06:00',
    quando: '2026-12-13T06:00',
    alarmeId: 'a',
    rotulo: 'Acordar',
    grupoId: 'g',
    grupoNome: 'Facul',
    sequencia: ['06:10', '06:20'],
  });
});

test('proximoAlarme: sem grupo ou sozinho no dia, a sequência é vazia', () => {
  const semGrupo = estadoCom([alarme('a', '06:00'), alarme('b', '06:10')]);
  assert.deepEqual(proximoAlarme(semGrupo, '2026-12-13T05:00').sequencia, []);
  // Sozinho no dia: o seguinte do grupo é só amanhã.
  const sozinho = estadoCom([alarme('a', '06:00', { grupoId: 'g' })], [grupo('g')]);
  assert.deepEqual(proximoAlarme(sozinho, '2026-12-13T05:00').sequencia, []);
  // Com o grupo desligado, a sequência dele nem existe.
  const calado = estadoCom([alarme('a', '06:00', { grupoId: 'g' })], [grupo('g', 'G', false)]);
  assert.equal(proximoAlarme(calado, '2026-12-13T05:00'), null);
});

test('proximoAlarme: sem ocorrência na janela, vale o "uma vez" ativo mais próximo', () => {
  const estado = estadoCom(
    [
      umaVez('longe', '09:00', '2028-03-01', { rotulo: 'Depois' }),
      umaVez('perto', '10:30', '2027-06-15', { rotulo: 'Antes', grupoId: 'g' }),
      umaVez('venceu', '07:00', '2026-12-13'),
      umaVez('desligado', '07:00', '2026-12-20', { ligado: false }),
    ],
    [grupo('g', 'Facul')],
  );
  assert.deepEqual(proximoAlarme(estado, DOMINGO), {
    dia: '2027-06-15',
    hora: '10:30',
    quando: '2027-06-15T10:30',
    alarmeId: 'perto',
    rotulo: 'Antes',
    grupoId: 'g',
    grupoNome: 'Facul',
    sequencia: [],
  });
});

test('proximoAlarme: no empate do "uma vez" distante, pelo rótulo e depois pelo id', () => {
  const mesma = (id, rotulo) => umaVez(id, '09:00', '2027-01-10', { rotulo });
  const porRotulo = estadoCom([mesma('a', 'Zeta'), mesma('b', 'Alfa')]);
  assert.equal(proximoAlarme(porRotulo, DOMINGO).alarmeId, 'b');
  const porId = estadoCom([mesma('z', 'Igual'), mesma('y', 'Igual')]);
  assert.equal(proximoAlarme(porId, DOMINGO).alarmeId, 'y');
});

test('proximoAlarme: a sequência do "uma vez" distante são os outros do mesmo grupo no mesmo dia', () => {
  const estado = estadoCom(
    [
      umaVez('a', '06:00', '2027-01-10', { grupoId: 'g' }),
      umaVez('b', '06:20', '2027-01-10', { grupoId: 'g' }),
      umaVez('c', '06:10', '2027-01-10', { grupoId: 'g' }),
      umaVez('d', '06:15', '2027-01-10', { grupoId: 'h' }),
      umaVez('e', '06:30', '2027-01-10'),
      umaVez('f', '06:40', '2027-01-11', { grupoId: 'g' }),
      umaVez('i', '06:50', '2027-01-10', { grupoId: 'g', ligado: false }),
    ],
    [grupo('g'), grupo('h')],
  );
  assert.deepEqual(proximoAlarme(estado, DOMINGO).sequencia, ['06:10', '06:20']);
  const semGrupo = estadoCom([umaVez('a', '06:00', '2027-01-10'), umaVez('b', '06:10', '2027-01-10')]);
  assert.deepEqual(proximoAlarme(semGrupo, DOMINGO).sequencia, []);
});

test('proximoAlarme: grupo desligado cala o "uma vez" distante', () => {
  const estado = estadoCom([umaVez('a', '06:00', '2027-01-10', { grupoId: 'g' })], [grupo('g', 'G', false)]);
  assert.equal(proximoAlarme(estado, DOMINGO), null);
});

test('proximoAlarme: a ocorrência da janela vence o "uma vez" distante', () => {
  const estado = estadoCom([umaVez('longe', '06:00', '2027-01-10'), alarme('perto', '23:00')]);
  assert.equal(proximoAlarme(estado, DOMINGO).alarmeId, 'perto');
});

test('proximoAlarme: só devolve null quando não há alarme ativo', () => {
  const casos = [
    estadoCom([]),
    estadoCom([alarme('a', '09:00', { ligado: false })]),
    estadoCom([umaVez('a', '09:00', '2026-12-13')]),
    estadoCom([umaVez('a', '09:00', null)]),
    estadoCom([umaVez('a', '09:00', '2027-01-10', { grupoId: 'g' })], [grupo('g', 'G', false)]),
    estadoCom([alarme('a', '09:00')]),
    estadoCom([umaVez('a', '09:00', '2027-01-10')]),
    estadoCom([umaVez('a', '09:00', '2999-01-10'), alarme('b', '10:00', { dias: [3] })]),
    estadoCom([alarme('a', '08:00', { dias: [0] })]),
  ];
  for (const estado of casos) {
    assert.equal(proximoAlarme(estado, DOMINGO) === null, contarAtivos(estado, DOMINGO) === 0);
  }
});

// -------------------------------------------------------- horasDaSequencia

test('horasDaSequencia: a primeira é o início, depois uma por intervalo', () => {
  assert.deepEqual(horasDaSequencia({ inicio: '06:00', intervalo: 10, quantidade: 3 }), [
    '06:00',
    '06:10',
    '06:20',
  ]);
  assert.deepEqual(horasDaSequencia({ inicio: '06:50', intervalo: 15, quantidade: 2 }), ['06:50', '07:05']);
  assert.deepEqual(horasDaSequencia({ inicio: '00:00', intervalo: 30, quantidade: 6 }), [
    '00:00',
    '00:30',
    '01:00',
    '01:30',
    '02:00',
    '02:30',
  ]);
  assert.deepEqual(horasDaSequencia({ inicio: '09:05', intervalo: 5, quantidade: 2 }), ['09:05', '09:10']);
});

test('horasDaSequencia: para antes de passar de 23:59', () => {
  assert.deepEqual(horasDaSequencia({ inicio: '23:30', intervalo: 20, quantidade: 4 }), ['23:30', '23:50']);
  assert.deepEqual(horasDaSequencia({ inicio: '23:55', intervalo: 5, quantidade: 3 }), ['23:55']);
  assert.deepEqual(horasDaSequencia({ inicio: '23:54', intervalo: 5, quantidade: 3 }), ['23:54', '23:59']);
  assert.deepEqual(horasDaSequencia({ inicio: '23:59', intervalo: 5, quantidade: 2 }), ['23:59']);
});

test('horasDaSequencia: intervalo, quantidade ou início inválidos dão lista vazia', () => {
  const certo = { inicio: '06:00', intervalo: 10, quantidade: 3 };
  assert.equal(horasDaSequencia(certo).length, 3);
  for (const ruim of [
    { intervalo: 7 },
    { intervalo: 0 },
    { intervalo: '10' },
    { quantidade: 1 },
    { quantidade: 7 },
    { quantidade: 2.5 },
    { quantidade: '3' },
    { inicio: '6:00' },
    { inicio: '24:00' },
    { inicio: undefined },
  ]) {
    assert.deepEqual(horasDaSequencia({ ...certo, ...ruim }), [], JSON.stringify(ruim));
  }
  for (const quantidade of [2, 6]) {
    assert.equal(horasDaSequencia({ ...certo, quantidade }).length, quantidade);
  }
  for (const intervalo of INTERVALOS_DE_SEQUENCIA) {
    assert.equal(horasDaSequencia({ ...certo, intervalo }).length, 3);
  }
});

// ------------------------------------------------------ resumoDeRepeticao

test('resumoDeRepeticao: dias da semana', () => {
  const com = (dias) => resumoDeRepeticao(alarme('a', '09:00', { dias }), DOMINGO);
  assert.equal(com([0, 1, 2, 3, 4, 5, 6]), 'Todos os dias');
  assert.equal(com([1, 2, 3, 4, 5]), 'Dias úteis');
  assert.equal(com([0, 6]), 'Fim de semana');
  assert.equal(com([1, 3]), 'seg, qua');
  assert.equal(com([2]), 'ter');
  assert.equal(com([0, 1, 2, 3, 4, 5]), 'dom, seg, ter, qua, qui, sex');
  assert.equal(com([1, 2, 3, 4]), 'seg, ter, qua, qui');
  assert.equal(com([4, 5, 6]), 'qui, sex, sáb');
});

test('resumoDeRepeticao: "uma vez" é hoje, amanhã, a data ou só "Uma vez" quando venceu', () => {
  const com = (data, hora = '09:00') => resumoDeRepeticao(umaVez('a', hora, data), DOMINGO);
  assert.equal(com('2026-12-13'), 'Hoje');
  assert.equal(com('2026-12-14'), 'Amanhã');
  assert.equal(com('2026-12-20'), 'dom., 20 de dez.');
  assert.equal(com('2027-03-05'), '5 de mar. de 2027');
  assert.equal(com('2026-12-13', '08:00'), 'Uma vez'); // no minuto exato já passou
  assert.equal(com('2026-12-13', '07:00'), 'Uma vez');
  assert.equal(com('2026-12-12'), 'Uma vez');
  assert.equal(com(null), 'Uma vez');
});

// ------------------------------------------------------------- contagens

test('contarAtivos e alarmesPorGrupo', () => {
  const estado = estadoCom(
    [
      alarme('a', '09:00', { grupoId: 'g1' }),
      alarme('b', '09:00', { grupoId: 'g1', ligado: false }),
      alarme('c', '09:00', { grupoId: 'g2' }),
      alarme('d', '09:00'),
      alarme('e', '09:00', { grupoId: 'fantasma' }),
      umaVez('f', '07:00', '2026-12-13'),
    ],
    [grupo('g1'), grupo('g2', 'G2', false), grupo('g3')],
  );
  assert.equal(contarAtivos(estado, DOMINGO), 3); // a, d, e
  assert.equal(contarAtivos(estadoCom([]), DOMINGO), 0);
  assert.deepEqual(
    [...alarmesPorGrupo(estado)],
    [
      ['g1', 2],
      ['g2', 1],
      ['g3', 0],
    ],
  );
  assert.deepEqual([...alarmesPorGrupo(estadoCom([alarme('a', '09:00')]))], []);
});

// ------------------------------------------------------- planejarAlarmes

test('listarAlarmes: cada grupo na ordem guardada, com os alarmes em ordem de hora', () => {
  const estado = congelar(
    estadoCom(
      [
        alarme('a', '07:00', { grupoId: 'g2', rotulo: 'Zeta' }),
        alarme('b', '06:00', { grupoId: 'g1', ligado: false }),
        alarme('c', '07:00', { grupoId: 'g2', rotulo: 'Alfa' }),
        alarme('e', '07:00', { grupoId: 'g2', rotulo: 'Alfa' }),
        alarme('d', '05:00', { grupoId: 'g1' }),
        alarme('f', '08:00', { grupoId: 'g3' }),
      ],
      [grupo('g2', 'Segundo', false), grupo('g1', 'Primeiro'), grupo('g3', 'Terceiro')],
    ),
  );
  const { grupos, semGrupo } = listarAlarmes(estado);
  assert.deepEqual(
    grupos.map((g) => [g.id, g.nome, g.ligado, g.alarmes.map((a) => a.id)]),
    [
      ['g2', 'Segundo', false, ['c', 'e', 'a']],
      ['g1', 'Primeiro', true, ['d', 'b']],
      ['g3', 'Terceiro', true, ['f']],
    ],
  );
  assert.deepEqual(semGrupo, []);
  // Não mexe na lista recebida.
  assert.deepEqual(
    estado.alarmes.map((a) => a.id),
    ['a', 'b', 'c', 'e', 'd', 'f'],
  );
});

test('listarAlarmes: sem grupo e de grupo que não existe vão juntos, em ordem de hora; grupo vazio fica', () => {
  const estado = estadoCom(
    [
      alarme('a', '09:00'),
      alarme('b', '08:00', { grupoId: 'fantasma' }),
      alarme('c', '08:00', { rotulo: 'A' }),
      alarme('d', '07:00', { grupoId: 'g' }),
    ],
    [grupo('g'), grupo('vazio')],
  );
  const { grupos, semGrupo } = listarAlarmes(estado);
  assert.deepEqual(
    semGrupo.map((a) => a.id),
    ['b', 'c', 'a'],
  );
  assert.deepEqual(
    grupos.map((g) => [g.id, g.alarmes.length]),
    [
      ['g', 1],
      ['vazio', 0],
    ],
  );
  assert.deepEqual(listarAlarmes(estadoCom([])), { grupos: [], semGrupo: [] });
});

test('textoDoProximo: o dia, a hora e o rótulo; hoje não leva dia', () => {
  const proximo = (dia, rotulo = 'Acordar') => ({ dia, hora: '06:00', rotulo });
  assert.equal(textoDoProximo(null, '2026-12-13'), 'Nenhum alarme ligado');
  assert.equal(textoDoProximo(proximo('2026-12-13'), '2026-12-13'), 'Próximo: 06:00 · Acordar');
  assert.equal(textoDoProximo(proximo('2026-12-14'), '2026-12-13'), 'Próximo: amanhã 06:00 · Acordar');
  assert.equal(
    textoDoProximo(proximo('2026-12-16'), '2026-12-13'),
    'Próximo: qua., 16 de dez. 06:00 · Acordar',
  );
  assert.equal(textoDoProximo(proximo('2026-12-14', ''), '2026-12-13'), 'Próximo: amanhã 06:00');
  assert.equal(textoDoProximo(proximo('2026-12-13', ''), '2026-12-13'), 'Próximo: 06:00');
});

test('planejarAlarmes: o formato dos avisos, com id estável', () => {
  const estado = estadoCom(
    [
      alarme('a1', '09:00', { rotulo: 'Aula', grupoId: 'g', dias: [1] }),
      alarme('a2', '10:15', { dias: [1] }),
    ],
    [grupo('g', 'Facul')],
  );
  const plano = planejarAlarmes(estado, DOMINGO);
  assert.deepEqual(plano, [
    {
      id: idDaNotificacao('alarme:a1:2026-12-14:09:00'),
      tipo: 'alarme',
      dia: '2026-12-14',
      titulo: 'Aula',
      corpo: '09:00 · Facul',
      quando: '2026-12-14T09:00',
      habitoId: null,
      comFeito: false,
    },
    {
      id: idDaNotificacao('alarme:a2:2026-12-14:10:15'),
      tipo: 'alarme',
      dia: '2026-12-14',
      titulo: 'Alarme',
      corpo: '10:15',
      quando: '2026-12-14T10:15',
      habitoId: null,
      comFeito: false,
    },
  ]);
  assert.ok(plano.every((aviso) => Number.isInteger(aviso.id) && aviso.id > 0));
  // O mesmo estado e o mesmo minuto dão o mesmo plano; outra gravação não troca os ids.
  assert.deepEqual(planejarAlarmes(structuredClone(estado), DOMINGO), plano);
  assert.deepEqual(
    planejarAlarmes(estado, '2026-12-13T08:30').map((a) => a.id),
    plano.map((a) => a.id),
  );
});

test('planejarAlarmes: o id muda de um dia para o outro e de um alarme para o outro', () => {
  const plano = planejarAlarmes(estadoCom([alarme('a', '09:00'), alarme('b', '09:00')]), DOMINGO);
  assert.equal(new Set(plano.map((a) => a.id)).size, plano.length);
});

test('planejarAlarmes: o id muda quando a hora muda e fica o mesmo para o mesmo alarme, dia e hora', () => {
  const idsDe = (hora, agora = DOMINGO) =>
    planejarAlarmes(estadoCom([alarme('a', hora, { dias: [1] })]), agora).map((aviso) => aviso.id);
  assert.notDeepEqual(idsDe('09:00'), idsDe('09:01'));
  assert.deepEqual(idsDe('09:00'), idsDe('09:00', '2026-12-13T08:30'));
});

test('planejarAlarmes: hora editada para antes de agora, no mesmo dia, cancela o aviso da hora velha', () => {
  // Hoje 06:00; o alarme diário das 07:00 já está agendado (o plano de antes da edição).
  const agora = '2026-12-13T06:00';
  const antes = planejarAlarmes(estadoCom([alarme('a', '07:00')]), agora);
  const aplicado = new Map(antes.map((aviso) => [aviso.id, JSON.stringify(aviso)]));
  const velhoDeHoje = antes.find((aviso) => aviso.dia === '2026-12-13').id;
  // A hora vira 05:30, que hoje já passou: o plano novo não tem a de hoje, mas os "vivos", contados
  // do início do dia, têm.
  const editado = estadoCom([alarme('a', '05:30')]);
  const plano = planejarAlarmes(editado, agora);
  const vivos = new Set(planejarAlarmes(editado, '2026-12-13T00:00', Infinity).map((aviso) => aviso.id));
  assert.equal(
    plano.some((aviso) => aviso.dia === '2026-12-13'),
    false,
  );
  assert.ok(mudancasDosAvisos(aplicado, plano, vivos).cancelar.includes(velhoDeHoje));
});

test('planejarAlarmes: em ordem de tempo, só as primeiras "maximo"', () => {
  const estado = estadoCom([alarme('a', '07:00'), alarme('b', '23:00')]);
  const plano = planejarAlarmes(estado, DOMINGO, 3);
  assert.deepEqual(
    plano.map((a) => a.quando),
    ['2026-12-13T23:00', '2026-12-14T07:00', '2026-12-14T23:00'],
  );
  assert.deepEqual(planejarAlarmes(estado, DOMINGO, 0), []);
  // O padrão é o teto do plano.
  const muitos = estadoCom(Array.from({ length: 20 }, (_, i) => alarme(`a${i}`, '23:00')));
  assert.equal(planejarAlarmes(muitos, DOMINGO).length, MAXIMO_DE_ALARMES_NO_PLANO);
  assert.equal(planejarAlarmes(muitos, DOMINGO, 5).length, 5);
});

test('planejarAlarmes: alarme desligado, de grupo desligado ou vencido não entra', () => {
  const estado = estadoCom(
    [
      alarme('a', '09:00', { ligado: false }),
      alarme('b', '09:00', { grupoId: 'g' }),
      umaVez('c', '07:00', '2026-12-13'),
    ],
    [grupo('g', 'G', false)],
  );
  assert.deepEqual(planejarAlarmes(estado, DOMINGO), []);
});

// ----------------------------------------------------------------- grupos

test('criarGrupo: nome aparado e cortado, vazio vira "Grupo", nasce ligado', () => {
  const base = congelar(estadoCom([alarme('a', '09:00')]));
  const feito = criarGrupo(base, '  Facul  ', () => 'g1');
  assert.deepEqual(feito, {
    ok: true,
    id: 'g1',
    estado: { ...base, gruposDeAlarme: [{ id: 'g1', nome: 'Facul', ligado: true }] },
  });
  const longo = criarGrupo(base, 'x'.repeat(50), () => 'g2');
  assert.equal(longo.estado.gruposDeAlarme[0].nome.length, LIMITES.nomeGrupoDeAlarme);
  for (const nome of ['', '   ', undefined, 7]) {
    assert.equal(criarGrupo(base, nome, () => 'g3').estado.gruposDeAlarme[0].nome, 'Grupo');
  }
  // Os grupos novos entram no fim.
  const dois = criarGrupo(feito.estado, 'B', () => 'g4');
  assert.deepEqual(
    dois.estado.gruposDeAlarme.map((g) => g.id),
    ['g1', 'g4'],
  );
});

test('criarGrupo: além do teto não cria nada e diz o motivo', () => {
  const cheio = congelar(
    estadoCom(
      [],
      Array.from({ length: LIMITE_DE_GRUPOS }, (_, i) => grupo(`g${i}`)),
    ),
  );
  let chamou = false;
  const recusado = criarGrupo(cheio, 'Mais um', () => {
    chamou = true;
    return 'novo';
  });
  assert.deepEqual(recusado, { ok: false, motivo: MOTIVO.LIMITE_DE_GRUPOS });
  assert.equal(chamou, false);
  const quaseCheio = estadoCom(
    [],
    Array.from({ length: LIMITE_DE_GRUPOS - 1 }, (_, i) => grupo(`g${i}`)),
  );
  assert.equal(criarGrupo(quaseCheio, 'Último', () => 'novo').ok, true);
});

test('renomearGrupo: só o nome muda; grupo que não existe é recusado', () => {
  const base = congelar(estadoCom([alarme('a', '09:00')], [grupo('g', 'Velho', false), grupo('h', 'H')]));
  const feito = renomearGrupo(base, 'g', '  Novo  ');
  assert.equal(feito.ok, true);
  assert.deepEqual(feito.estado.gruposDeAlarme, [grupo('g', 'Novo', false), grupo('h', 'H')]);
  assert.equal(feito.estado.alarmes, base.alarmes);
  // Nome vazio, ou só espaços, mantém o nome que o grupo tinha.
  assert.equal(renomearGrupo(base, 'g', '').estado.gruposDeAlarme[0].nome, 'Velho');
  assert.equal(renomearGrupo(base, 'g', '   ').estado.gruposDeAlarme[0].nome, 'Velho');
  assert.equal(
    renomearGrupo(base, 'g', 'y'.repeat(60)).estado.gruposDeAlarme[0].nome.length,
    LIMITES.nomeGrupoDeAlarme,
  );
  assert.deepEqual(renomearGrupo(base, 'nao', 'X'), { ok: false, motivo: MOTIVO.GRUPO_INEXISTENTE });
});

test('ligarGrupo: só a chave do grupo muda; grupo que não existe é recusado', () => {
  const base = congelar(estadoCom([alarme('a', '09:00', { grupoId: 'g', ligado: false })], [grupo('g')]));
  const desligado = ligarGrupo(base, 'g', false);
  assert.equal(desligado.ok, true);
  assert.equal(desligado.estado.gruposDeAlarme[0].ligado, false);
  assert.deepEqual(desligado.estado.alarmes, base.alarmes);
  assert.equal(ligarGrupo(desligado.estado, 'g', true).estado.gruposDeAlarme[0].ligado, true);
  assert.equal(ligarGrupo(base, 'g', 'sim').estado.gruposDeAlarme[0].ligado, false);
  assert.deepEqual(ligarGrupo(base, 'nao', true), { ok: false, motivo: MOTIVO.GRUPO_INEXISTENTE });
});

test('excluirGrupo: leva os alarmes dele e deixa os outros', () => {
  const base = congelar(
    estadoCom(
      [alarme('a', '09:00', { grupoId: 'g' }), alarme('b', '10:00', { grupoId: 'h' }), alarme('c', '11:00')],
      [grupo('g'), grupo('h')],
    ),
  );
  const feito = excluirGrupo(base, 'g');
  assert.equal(feito.ok, true);
  assert.equal(feito.ok, true);
  assert.deepEqual(
    feito.estado.gruposDeAlarme.map((g) => g.id),
    ['h'],
  );
  assert.deepEqual(
    feito.estado.alarmes.map((a) => a.id),
    ['b', 'c'],
  );
  assert.equal(feito.estado.outro, 'fica');
  assert.deepEqual(excluirGrupo(base, 'nao'), { ok: false, motivo: MOTIVO.GRUPO_INEXISTENTE });
});

// ----------------------------------------------------------------- alarmes

test('criarAlarme: com dias não guarda data; rótulo aparado e cortado; nasce ligado', () => {
  const base = congelar(estadoCom([], [grupo('g')]));
  const feito = criarAlarme(
    base,
    { grupoId: 'g', rotulo: '  Aula  ', hora: '07:30', dias: [5, 1, 1, 9] },
    DOMINGO,
    () => 'a1',
  );
  assert.deepEqual(feito, {
    ok: true,
    id: 'a1',
    estado: {
      ...base,
      alarmes: [
        { id: 'a1', grupoId: 'g', rotulo: 'Aula', hora: '07:30', dias: [1, 5], data: null, ligado: true },
      ],
    },
  });
  const longo = criarAlarme(base, { hora: '07:30', dias: [1], rotulo: 'r'.repeat(60) }, DOMINGO, () => 'a2');
  assert.equal(longo.estado.alarmes[0].rotulo.length, LIMITES.rotuloAlarme);
  // Sem grupo, sem rótulo e sem dias: padrões.
  const simples = criarAlarme(base, { hora: '07:30' }, '2026-12-13T06:00', () => 'a3').estado.alarmes[0];
  assert.deepEqual(simples, {
    id: 'a3',
    grupoId: null,
    rotulo: '',
    hora: '07:30',
    dias: [],
    data: '2026-12-13',
    ligado: true,
  });
  assert.equal(
    criarAlarme(base, { hora: '07:30', rotulo: 5 }, DOMINGO, () => 'a4').estado.alarmes[0].rotulo,
    '',
  );
  assert.deepEqual(
    criarAlarme(base, { hora: '07:30', dias: 'seg' }, DOMINGO, () => 'a5').estado.alarmes[0].dias,
    [],
  );
});

test('criarAlarme: "uma vez" cai hoje se a hora ainda não passou, senão amanhã', () => {
  const base = estadoCom([]);
  const data = (agora, hora) => criarAlarme(base, { hora }, agora, () => 'a').estado.alarmes[0].data;
  assert.equal(data('2026-12-13T08:00', '08:01'), '2026-12-13');
  assert.equal(data('2026-12-13T08:00', '08:00'), '2026-12-14');
  assert.equal(data('2026-12-13T08:00', '07:59'), '2026-12-14');
  assert.equal(data('2026-12-31T23:58', '23:59'), '2026-12-31');
  assert.equal(data('2026-12-31T23:59', '00:00'), '2027-01-01');
});

test('criarAlarme: hora inválida e grupo que não existe não criam nada', () => {
  const base = congelar(estadoCom([], [grupo('g')]));
  for (const hora of ['7:00', '24:00', '', undefined, 700]) {
    assert.deepEqual(criarAlarme(base, { hora }, DOMINGO, gerarId), {
      ok: false,
      motivo: MOTIVO.HORA_INVALIDA,
    });
  }
  assert.deepEqual(criarAlarme(base, { hora: '07:00', grupoId: 'nao' }, DOMINGO, gerarId), {
    ok: false,
    motivo: MOTIVO.GRUPO_INEXISTENTE,
  });
  assert.equal(criarAlarme(base, { hora: '07:00', grupoId: 'g' }, DOMINGO, gerarId).ok, true);
});

test('criarAlarme: além do teto não cria nada e diz o motivo', () => {
  const alarmes = Array.from({ length: LIMITE_DE_ALARMES }, (_, i) => alarme(`a${i}`, '09:00'));
  const cheio = congelar(estadoCom(alarmes));
  assert.deepEqual(criarAlarme(cheio, { hora: '07:00' }, DOMINGO, gerarId), {
    ok: false,
    motivo: MOTIVO.LIMITE_DE_ALARMES,
  });
  assert.equal(criarAlarme(estadoCom(alarmes.slice(1)), { hora: '07:00' }, DOMINGO, gerarId).ok, true);
});

test('editarAlarme: muda só o que veio, mantém o "ligado" e o resto do estado', () => {
  const original = alarme('a', '07:00', { rotulo: 'Velho', grupoId: 'g', dias: [1], ligado: false });
  const base = congelar(estadoCom([original, alarme('b', '08:00')], [grupo('g'), grupo('h')]));
  const feito = editarAlarme(base, 'a', { rotulo: 'Novo', hora: '07:45' }, DOMINGO);
  assert.equal(feito.ok, true);
  assert.deepEqual(feito.estado.alarmes, [
    { id: 'a', grupoId: 'g', rotulo: 'Novo', hora: '07:45', dias: [1], data: null, ligado: false },
    base.alarmes[1],
  ]);
  assert.equal(feito.estado.outro, 'fica');
  const outroGrupo = editarAlarme(base, 'a', { grupoId: 'h' }, DOMINGO).estado.alarmes[0];
  assert.equal(outroGrupo.grupoId, 'h');
  const semGrupo = editarAlarme(base, 'a', { grupoId: null }, DOMINGO).estado.alarmes[0];
  assert.equal(semGrupo.grupoId, null);
  // Id e "ligado" não mudam por aqui.
  const forcado = editarAlarme(base, 'a', { id: 'x', ligado: true }, DOMINGO).estado.alarmes[0];
  assert.equal(forcado.id, 'a');
  assert.equal(forcado.ligado, false);
});

test('editarAlarme: para "uma vez" a data é hoje ou amanhã; com dias a data some', () => {
  const semanal = alarme('a', '09:00', { dias: [1] });
  const base = congelar(estadoCom([semanal]));
  const umaVezHoje = editarAlarme(base, 'a', { dias: [] }, '2026-12-13T08:00').estado.alarmes[0];
  assert.deepEqual([umaVezHoje.dias, umaVezHoje.data], [[], '2026-12-13']);
  const passou = editarAlarme(base, 'a', { dias: [], hora: '07:00' }, '2026-12-13T08:00').estado.alarmes[0];
  assert.equal(passou.data, '2026-12-14');
  // Voltar a ter dias tira a data.
  const antigo = congelar(estadoCom([umaVez('u', '09:00', '2026-12-25')]));
  const comDias = editarAlarme(antigo, 'u', { dias: [2, 4] }, DOMINGO).estado.alarmes[0];
  assert.deepEqual([comDias.dias, comDias.data], [[2, 4], null]);
});

const dataDepoisDeEditar = (alarmes, mudancas, agora = '2026-12-13T08:00', grupos = []) =>
  editarAlarme(congelar(estadoCom(alarmes, grupos)), 'u', mudancas, agora).estado.alarmes[0].data;

test('editarAlarme: só o rótulo ou só o grupo mudando mantém a data futura do "uma vez"', () => {
  const futuro = [umaVez('u', '09:00', '2026-12-25')];
  assert.equal(dataDepoisDeEditar(futuro, { rotulo: 'x' }), '2026-12-25');
  assert.equal(dataDepoisDeEditar(futuro, { grupoId: 'g' }, '2026-12-13T08:00', [grupo('g')]), '2026-12-25');
  assert.equal(dataDepoisDeEditar(futuro, { grupoId: null }), '2026-12-25');
});

test('editarAlarme: só o rótulo num "uma vez" vencido não o rearma', () => {
  const vencido = [umaVez('u', '07:00', '2026-12-13')];
  assert.equal(dataDepoisDeEditar(vencido, { rotulo: 'x' }), '2026-12-13');
  const base = congelar(estadoCom(vencido));
  const feito = editarAlarme(base, 'u', { rotulo: 'x' }, '2026-12-13T08:00').estado;
  assert.equal(alarmeAtivo(feito.alarmes[0], feito.gruposDeAlarme, '2026-12-13T08:00'), false);
});

test('editarAlarme: a mesma hora, ou os mesmos dias, mantém a data', () => {
  const futuro = [umaVez('u', '09:00', '2026-12-25')];
  assert.equal(dataDepoisDeEditar(futuro, { hora: '09:00' }), '2026-12-25');
  assert.equal(dataDepoisDeEditar(futuro, { dias: [], hora: '09:00', rotulo: 'x' }), '2026-12-25');
  assert.equal(dataDepoisDeEditar([umaVez('u', '07:00', '2026-12-13')], { hora: '07:00' }), '2026-12-13');
});

test('editarAlarme: hora diferente recalcula a data do "uma vez"', () => {
  const futuro = [umaVez('u', '09:00', '2026-12-25')];
  assert.equal(dataDepoisDeEditar(futuro, { hora: '10:00' }), '2026-12-13');
  assert.equal(dataDepoisDeEditar(futuro, { hora: '07:00' }), '2026-12-14');
  const vencido = [umaVez('u', '07:00', '2026-12-13')];
  assert.equal(dataDepoisDeEditar(vencido, { hora: '09:00' }), '2026-12-13');
});

test('editarAlarme: "uma vez" com data nula continua nula quando só o rótulo muda', () => {
  const semData = [umaVez('u', '09:00', null)];
  assert.equal(dataDepoisDeEditar(semData, { rotulo: 'x' }), null);
  assert.equal(dataDepoisDeEditar(semData, { hora: '10:00' }), '2026-12-13');
});

test('editarAlarme: uma "data" em mudancas não vale; sem dias o alarme ganha a data da próxima vez', () => {
  const futuro = [umaVez('u', '09:00', '2026-12-25')];
  assert.equal(dataDepoisDeEditar(futuro, { data: '2030-01-01' }), '2026-12-25');
  const semanal = [alarme('u', '09:00', { dias: [1] })];
  assert.equal(dataDepoisDeEditar(semanal, { dias: [] }), '2026-12-13');
  assert.equal(dataDepoisDeEditar(semanal, { dias: [], hora: '07:00' }), '2026-12-14');
});

test('editarAlarme: hora inválida, grupo que não existe e alarme que não existe não editam', () => {
  const base = congelar(estadoCom([alarme('a', '07:00')], [grupo('g')]));
  assert.deepEqual(editarAlarme(base, 'a', { hora: '25:00' }, DOMINGO), {
    ok: false,
    motivo: MOTIVO.HORA_INVALIDA,
  });
  assert.deepEqual(editarAlarme(base, 'a', { grupoId: 'nao' }, DOMINGO), {
    ok: false,
    motivo: MOTIVO.GRUPO_INEXISTENTE,
  });
  assert.deepEqual(editarAlarme(base, 'nao', { hora: '08:00' }, DOMINGO), {
    ok: false,
    motivo: MOTIVO.ALARME_INEXISTENTE,
  });
});

test('ligarAlarme: liga e desliga sem mexer no resto', () => {
  const base = congelar(estadoCom([alarme('a', '07:00', { ligado: false }), alarme('b', '08:00')]));
  const ligado = ligarAlarme(base, 'a', true, DOMINGO);
  assert.equal(ligado.ok, true);
  assert.deepEqual(ligado.estado.alarmes, [alarme('a', '07:00'), alarme('b', '08:00')]);
  const desligado = ligarAlarme(base, 'b', false, DOMINGO);
  assert.deepEqual(
    desligado.estado.alarmes.map((a) => a.ligado),
    [false, false],
  );
  assert.equal(ligarAlarme(base, 'a', 'sim', DOMINGO).estado.alarmes[0].ligado, false);
  assert.deepEqual(ligarAlarme(base, 'nao', true, DOMINGO), { ok: false, motivo: MOTIVO.ALARME_INEXISTENTE });
});

test('ligarAlarme: "uma vez" vencido ganha a data da próxima vez; o que ainda vale não muda', () => {
  const agora = '2026-12-13T08:00';
  const venceu = congelar(estadoCom([umaVez('a', '07:00', '2026-12-13', { ligado: false })]));
  assert.equal(ligarAlarme(venceu, 'a', true, agora).estado.alarmes[0].data, '2026-12-14');
  const aindaFuturo = congelar(estadoCom([umaVez('a', '09:00', '2026-12-20', { ligado: false })]));
  assert.equal(ligarAlarme(aindaFuturo, 'a', true, agora).estado.alarmes[0].data, '2026-12-20');
  const semData = congelar(estadoCom([umaVez('a', '09:00', null, { ligado: false })]));
  assert.equal(ligarAlarme(semData, 'a', true, agora).estado.alarmes[0].data, '2026-12-13');
  // Desligar nunca mexe na data, mesmo vencido.
  assert.equal(ligarAlarme(venceu, 'a', false, agora).estado.alarmes[0].data, '2026-12-13');
  // Alarme semanal não tem data.
  const semanal = congelar(estadoCom([alarme('a', '07:00', { ligado: false })]));
  assert.equal(ligarAlarme(semanal, 'a', true, agora).estado.alarmes[0].data, null);
});

test('excluirAlarme: tira só o alarme; o que não existe é recusado', () => {
  const base = congelar(estadoCom([alarme('a', '07:00'), alarme('b', '08:00')], [grupo('g')]));
  const feito = excluirAlarme(base, 'a');
  assert.equal(feito.ok, true);
  assert.deepEqual(
    feito.estado.alarmes.map((a) => a.id),
    ['b'],
  );
  assert.equal(feito.estado.gruposDeAlarme, base.gruposDeAlarme);
  assert.deepEqual(excluirAlarme(base, 'nao'), { ok: false, motivo: MOTIVO.ALARME_INEXISTENTE });
});

test('devolverAlarme: volta à posição que tinha, com o resto do estado como estava', () => {
  const [a, b, c] = [alarme('a', '07:00'), alarme('b', '08:00'), alarme('c', '09:00')];
  const base = congelar(estadoCom([a, c], [grupo('g')]));
  const feito = devolverAlarme(base, b, 1);
  assert.equal(feito.ok, true);
  assert.deepEqual(feito.estado.alarmes, [a, b, c]);
  assert.equal(feito.estado.gruposDeAlarme, base.gruposDeAlarme);
  assert.equal(feito.estado.outro, 'fica');
  assert.deepEqual(devolverAlarme(base, b, 0).estado.alarmes, [b, a, c]);
  // A lista que encolheu nesse meio-tempo põe o alarme no fim.
  assert.deepEqual(devolverAlarme(base, b, 9).estado.alarmes, [a, c, b]);
});

test('devolverAlarme: o grupo que ainda existe fica, o que sumiu vira sem grupo', () => {
  const doGrupo = alarme('a', '07:00', { grupoId: 'g' });
  const com = devolverAlarme(congelar(estadoCom([], [grupo('g')])), doGrupo, 0);
  assert.equal(com.estado.alarmes[0].grupoId, 'g');
  const sem = devolverAlarme(congelar(estadoCom([], [grupo('h')])), doGrupo, 0);
  assert.equal(sem.estado.alarmes[0].grupoId, null);
  assert.deepEqual(sem.estado.alarmes[0], { ...doGrupo, grupoId: null });
  const nenhum = devolverAlarme(congelar(estadoCom([], [])), doGrupo, 0);
  assert.equal(nenhum.estado.alarmes[0].grupoId, null);
  const dois = devolverAlarme(congelar(estadoCom([], [grupo('h'), grupo('g')])), doGrupo, 0);
  assert.equal(dois.estado.alarmes[0].grupoId, 'g');
});

test('devolverAlarme: alarme que já está na lista não duplica, nem no teto', () => {
  const a = alarme('a', '07:00');
  const base = congelar(estadoCom([a], []));
  assert.deepEqual(devolverAlarme(base, a, 0), { ok: true, estado: base });
  const cheio = congelar(
    estadoCom(
      Array.from({ length: LIMITE_DE_ALARMES }, (_, i) => alarme(`x${i}`, '09:00')),
      [],
    ),
  );
  assert.deepEqual(devolverAlarme(cheio, cheio.alarmes[3], 3), { ok: true, estado: cheio });
});

test('devolverAlarme: no teto de alarmes recusa com o motivo do teto; com uma vaga, devolve', () => {
  const cheio = congelar(
    estadoCom(
      Array.from({ length: LIMITE_DE_ALARMES }, (_, i) => alarme(`x${i}`, '09:00')),
      [],
    ),
  );
  assert.deepEqual(devolverAlarme(cheio, alarme('a', '07:00'), 0), {
    ok: false,
    motivo: MOTIVO.LIMITE_DE_ALARMES,
  });
  const quase = excluirAlarme(cheio, 'x0').estado;
  assert.equal(devolverAlarme(quase, alarme('a', '07:00'), 0).estado.alarmes.length, LIMITE_DE_ALARMES);
});

// --------------------------------------------------------------- sequência

test('criarSequencia: vira alarmes comuns do grupo, um por hora', () => {
  const base = congelar(estadoCom([alarme('x', '05:00')], [grupo('g', 'Facul')]));
  let n = 0;
  const feito = criarSequencia(
    base,
    { grupoId: 'g', inicio: '06:00', intervalo: 10, quantidade: 3, rotulo: ' Acordar ', dias: [1, 3] },
    DOMINGO,
    () => `s${++n}`,
  );
  assert.equal(feito.ok, true);
  assert.deepEqual(feito.ids, ['s1', 's2', 's3']);
  assert.deepEqual(feito.estado.alarmes.slice(1), [
    { id: 's1', grupoId: 'g', rotulo: 'Acordar', hora: '06:00', dias: [1, 3], data: null, ligado: true },
    { id: 's2', grupoId: 'g', rotulo: 'Acordar', hora: '06:10', dias: [1, 3], data: null, ligado: true },
    { id: 's3', grupoId: 'g', rotulo: 'Acordar', hora: '06:20', dias: [1, 3], data: null, ligado: true },
  ]);
  assert.equal(feito.estado.alarmes[0], base.alarmes[0]);
  // Sem dias, cada alarme é "uma vez" e todos ganham a data da primeira hora (aqui, amanhã).
  const umaVezCada = criarSequencia(
    base,
    { grupoId: 'g', inicio: '07:55', intervalo: 10, quantidade: 2 },
    '2026-12-13T08:00',
    gerarId,
  );
  assert.deepEqual(
    umaVezCada.estado.alarmes.slice(1).map((a) => [a.hora, a.dias, a.data, a.rotulo]),
    [
      ['07:55', [], '2026-12-14', ''],
      ['08:05', [], '2026-12-14', ''],
    ],
  );
});

test('criarSequencia: sem dias, todos os alarmes ganham a data da próxima vez da primeira hora', () => {
  const base = congelar(estadoCom([], [grupo('g')]));
  const datas = (inicio, agora, dias) =>
    criarSequencia(
      base,
      { grupoId: 'g', inicio, intervalo: 30, quantidade: 4, dias },
      agora,
      gerarId,
    ).estado.alarmes.map((a) => a.data);
  // 22:40 com 22:00, 22:30, 23:00 e 23:30: os quatro ficam para amanhã.
  assert.deepEqual(datas('22:00', '2026-12-13T22:40'), Array(4).fill('2026-12-14'));
  // A primeira hora ainda por vir: os quatro são de hoje.
  assert.deepEqual(datas('22:50', '2026-12-13T22:40'), Array(3).fill('2026-12-13'));
  // Com dias, a data não existe.
  assert.deepEqual(datas('22:00', '2026-12-13T22:40', [1]), Array(4).fill(null));
});

test('criarSequencia: o que passaria de 23:59 não é criado', () => {
  const base = congelar(estadoCom([], [grupo('g')]));
  const feito = criarSequencia(
    base,
    { grupoId: 'g', inicio: '23:40', intervalo: 10, quantidade: 5 },
    DOMINGO,
    gerarId,
  );
  assert.deepEqual(
    feito.estado.alarmes.map((a) => a.hora),
    ['23:40', '23:50'],
  );
  assert.equal(feito.ids.length, 2);
});

test('criarSequencia: sequência inválida ou grupo que não existe não criam nada', () => {
  const base = congelar(estadoCom([], [grupo('g')]));
  const certo = { grupoId: 'g', inicio: '06:00', intervalo: 10, quantidade: 3 };
  assert.equal(criarSequencia(base, certo, DOMINGO, gerarId).ok, true);
  for (const ruim of [{ intervalo: 7 }, { quantidade: 1 }, { quantidade: 7 }, { inicio: '6:00' }]) {
    assert.deepEqual(criarSequencia(base, { ...certo, ...ruim }, DOMINGO, gerarId), {
      ok: false,
      motivo: MOTIVO.SEQUENCIA_INVALIDA,
    });
  }
  for (const grupoId of ['nao', null, undefined]) {
    assert.deepEqual(criarSequencia(base, { ...certo, grupoId }, DOMINGO, gerarId), {
      ok: false,
      motivo: MOTIVO.GRUPO_INEXISTENTE,
    });
  }
});

test('criarSequencia: que passe do teto de alarmes não cria nem parte dela', () => {
  const alarmes = (n) => Array.from({ length: n }, (_, i) => alarme(`a${i}`, '09:00'));
  const certo = { grupoId: 'g', inicio: '06:00', intervalo: 10, quantidade: 3 };
  const quase = congelar(estadoCom(alarmes(LIMITE_DE_ALARMES - 2), [grupo('g')]));
  assert.deepEqual(criarSequencia(quase, certo, DOMINGO, gerarId), {
    ok: false,
    motivo: MOTIVO.LIMITE_DE_ALARMES,
  });
  // Cabe no teto exato: 98 + 2.
  const cabe = criarSequencia(quase, { ...certo, quantidade: 2 }, DOMINGO, gerarId);
  assert.equal(cabe.estado.alarmes.length, LIMITE_DE_ALARMES);
  // O que conta é o que seria criado: a sequência cortada pela meia-noite cabe.
  const cortada = criarSequencia(quase, { ...certo, inicio: '23:55', intervalo: 5 }, DOMINGO, gerarId);
  assert.equal(cortada.estado.alarmes.length, LIMITE_DE_ALARMES - 1);
});

test('nome e rótulo: o corte no limite não deixa espaço nas pontas', () => {
  const base = estadoCom([]);
  // Espaço no começo não conta para o limite; espaço que sobra no fim do corte sai.
  const nome = `   ${'a'.repeat(29)} ${'b'.repeat(10)}`;
  assert.equal(criarGrupo(base, nome, () => 'g').estado.gruposDeAlarme[0].nome, 'a'.repeat(29));
  assert.equal(
    criarGrupo(base, `  ${'n'.repeat(30)}`, () => 'g').estado.gruposDeAlarme[0].nome,
    'n'.repeat(30),
  );
  const rotulo = `   ${'a'.repeat(39)} ${'b'.repeat(10)}`;
  assert.equal(
    criarAlarme(base, { hora: '07:00', rotulo }, DOMINGO, () => 'a').estado.alarmes[0].rotulo,
    'a'.repeat(39),
  );
  assert.equal(
    criarAlarme(base, { hora: '07:00', rotulo: `  ${'r'.repeat(40)}` }, DOMINGO, () => 'a').estado.alarmes[0]
      .rotulo,
    'r'.repeat(40),
  );
});

test('criarSequencia: o grupo pode ser qualquer um dos que existem', () => {
  const base = estadoCom([], [grupo('g'), grupo('h')]);
  const certo = { inicio: '06:00', intervalo: 10, quantidade: 2 };
  for (const grupoId of ['g', 'h']) {
    const feito = criarSequencia(base, { ...certo, grupoId }, DOMINGO, gerarId);
    assert.deepEqual(
      feito.estado.alarmes.map((a) => a.grupoId),
      [grupoId, grupoId],
    );
  }
});
