import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ABAS,
  LIMITES,
  ORDENS_TAREFAS,
  VISAO_ESTRELA,
  ehObjeto,
  sanear,
} from '../../www/js/nucleo/esquema.js';
import { VERSAO } from '../../www/js/nucleo/migracao.js';

const HOJE = '2026-11-12';
const contexto = () => ({ dia: HOJE, gerarId: () => 'id-gerado' });
const limpar = (dados) => sanear(dados, contexto());

// Um estado completo e correto, usado como ponto de partida dos testes.
function valido() {
  return {
    versao: VERSAO,
    aba: 'habitos',
    rotinas: [
      {
        id: 'r1',
        nome: 'Home Office',
        diasDaSemana: [1, 3, 5],
        itens: [
          { id: 'i1', tipo: 'secao', texto: 'MANHÃ', hora: null, habitoId: null },
          { id: 'i2', tipo: 'item', texto: 'Acordar', hora: '06:30', habitoId: null },
          { id: 'i3', tipo: 'item', texto: 'Arrumar a cama', hora: null, habitoId: 'h1' },
        ],
      },
    ],
    rotinaAtiva: 'r1',
    rotinaDoDiaEm: '2026-11-12',
    marcasRotina: { data: HOJE, porRotina: { r1: ['i2'] } },
    marcadosNoFim: false,
    habitos: [
      {
        id: 'h1',
        nome: 'Leitura',
        cor: 'lilas',
        tipo: 'simnao',
        unidade: null,
        meta: null,
        arquivado: false,
        diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
        lembrete: '21:30',
      },
      {
        id: 'h2',
        nome: 'Água',
        cor: 'azul',
        tipo: 'numero',
        unidade: 'copos',
        meta: 2,
        arquivado: true,
        diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
        lembrete: null,
      },
    ],
    registros: { h1: { '2026-11-12': 'feito', '2026-11-11': 'pulado' }, h2: { '2026-11-12': 1.5 } },
    notasHabito: { h1: { '2026-11-11': 'Viagem, sem livro' } },
    ocultarConcluidos: true,
    ocultarArquivados: false,
    pausas: [
      { id: 'p1', nome: 'Férias', de: '2026-12-21', ate: '2027-01-03' },
      { id: 'p2', nome: 'Feriado', de: '2026-11-20', ate: '2026-11-20' },
    ],
    listas: [
      { id: 'l1', nome: 'Faculdade' },
      { id: 'l2', nome: 'Pessoal' },
    ],
    listaAtiva: 'l2',
    tarefas: [
      {
        id: 't1',
        listaId: 'l1',
        titulo: 'Prova',
        notas: 'Capítulos 1 a 3',
        prazo: '2026-11-26',
        hora: '19:30',
        repeticao: { cada: 2, unidade: 'semana' },
        avisos: [1, 3, 7],
        estrela: true,
        feita: false,
        criadaEm: 1000,
        feitaEm: null,
        subtarefas: [
          { id: 's1', titulo: 'Capítulo 1', feita: true },
          { id: 's2', titulo: 'Capítulo 2', feita: false },
        ],
      },
      {
        id: 't2',
        listaId: 'l2',
        titulo: 'Mercado',
        notas: '',
        prazo: null,
        hora: null,
        repeticao: null,
        avisos: [],
        estrela: false,
        feita: true,
        criadaEm: 2000,
        feitaEm: 3000,
        subtarefas: [],
      },
    ],
    ordemTarefas: 'titulo',
    lembretes: false,
    avisosDoDia: { manha: true, noite: false, rotina: true, habitos: false },
    gruposDeAlarme: [
      { id: 'g1', nome: 'Facul', ligado: true },
      { id: 'g2', nome: 'Trabalho', ligado: false },
    ],
    alarmes: [
      {
        id: 'a1',
        grupoId: 'g1',
        rotulo: 'Sair de casa',
        hora: '06:30',
        dias: [1, 2, 3, 4, 5],
        data: null,
        ligado: true,
      },
      { id: 'a2', grupoId: null, rotulo: '', hora: '23:59', dias: [], data: '2026-12-14', ligado: false },
    ],
  };
}

test('estado correto passa sem aviso e sem alteração', () => {
  const { estado, avisos } = limpar(valido());
  assert.deepEqual(estado, valido());
  assert.deepEqual(avisos, []);
});

test('sanear é idempotente', () => {
  const sujo = { ...valido(), aba: 'x', tarefas: [{ id: 't', listaId: 'nao-existe', titulo: '  ' }] };
  const uma = limpar(sujo).estado;
  assert.deepEqual(limpar(uma).estado, uma);
  assert.deepEqual(limpar(uma).avisos, []);
});

test('objeto vazio vira um estado utilizável, com a lista padrão', () => {
  const { estado, avisos } = limpar({});
  assert.deepEqual(estado, {
    versao: VERSAO,
    aba: 'rotinas',
    rotinas: [],
    rotinaAtiva: null,
    rotinaDoDiaEm: null,
    marcasRotina: { data: HOJE, porRotina: {} },
    marcadosNoFim: true,
    habitos: [],
    registros: {},
    notasHabito: {},
    ocultarConcluidos: false,
    ocultarArquivados: true,
    pausas: [],
    listas: [{ id: 'id-gerado', nome: 'Minhas tarefas' }],
    listaAtiva: 'id-gerado',
    tarefas: [],
    ordemTarefas: 'data',
    lembretes: true,
    avisosDoDia: { manha: true, noite: true, rotina: false, habitos: true },
    gruposDeAlarme: [],
    alarmes: [],
  });
  assert.deepEqual(avisos, []);
});

test('coleção que não é lista vira lista vazia, com aviso', () => {
  for (const errado of [null, 'texto', 42, { a: 1 }]) {
    const { estado, avisos } = limpar({ rotinas: errado, habitos: errado, listas: errado, tarefas: errado });
    assert.deepEqual([estado.rotinas, estado.habitos, estado.tarefas], [[], [], []]);
    assert.equal(estado.listas.length, 1);
    assert.equal(avisos.length, 4);
  }
});

test('entradas sem id válido, repetidas ou que não são objeto são descartadas', () => {
  const { estado, avisos } = limpar({
    listas: [
      { id: 'l1', nome: 'A' },
      { id: 'l1', nome: 'repetida' },
      { id: '', nome: 'id vazio' },
      { id: 'x'.repeat(LIMITES.id + 1), nome: 'id longo' },
      { id: 7, nome: 'id numérico' },
      { nome: 'sem id' },
      null,
      'texto',
      ['lista'],
    ],
  });
  assert.deepEqual(estado.listas, [{ id: 'l1', nome: 'A' }]);
  assert.equal(avisos.length, 8);
});

test('campos desconhecidos são removidos', () => {
  const dados = valido();
  dados.lixo = 1;
  dados.tarefas[0].extra = 'x';
  dados.habitos[0].extra = 'x';
  dados.rotinas[0].itens[1].extra = 'x';
  assert.deepEqual(limpar(dados).estado, valido());
});

test('a versão devolvida é sempre a atual', () => {
  assert.equal(limpar({ versao: 1 }).estado.versao, VERSAO);
});

// ---------------------------------------------------------------- rotinas

test('nome de rotina é aparado, cortado no limite e nunca fica vazio', () => {
  const { estado } = limpar({
    rotinas: [
      { id: 'a', nome: `  ${'n'.repeat(LIMITES.nomeRotina + 10)}  `, itens: [] },
      { id: 'b', nome: '   ', itens: [] },
      { id: 'c', nome: 99 },
    ],
  });
  assert.equal(estado.rotinas[0].nome, 'n'.repeat(LIMITES.nomeRotina));
  assert.equal(estado.rotinas[1].nome, 'Rotina');
  assert.deepEqual(estado.rotinas[2], { id: 'c', nome: 'Rotina', diasDaSemana: [], itens: [] });
});

test('dias da semana da rotina: só de 0 a 6, sem repetir e em ordem; o resto vira lista vazia', () => {
  const { estado, avisos } = limpar({
    rotinas: [
      { id: 'a', nome: 'A', diasDaSemana: [5, 1, 1, 9, -1, 2.5, '3', null, 0] },
      { id: 'b', nome: 'B', diasDaSemana: 'seg' },
      { id: 'c', nome: 'C', diasDaSemana: { 0: 1 } },
      { id: 'd', nome: 'D' },
      { id: 'e', nome: 'E', diasDaSemana: [6, 5, 4, 3, 2, 1, 0] },
    ],
  });
  assert.deepEqual(
    estado.rotinas.map((r) => r.diasDaSemana),
    [[0, 1, 5], [], [], [], [0, 1, 2, 3, 4, 5, 6]],
  );
  assert.deepEqual(avisos, []);
});

test('rotinaDoDiaEm: só data real; qualquer outra coisa vira null', () => {
  assert.equal(limpar({ rotinaDoDiaEm: '2026-11-11' }).estado.rotinaDoDiaEm, '2026-11-11');
  for (const errado of ['2026-02-30', 'ontem', 20261111, null, undefined, {}]) {
    assert.equal(limpar({ rotinaDoDiaEm: errado }).estado.rotinaDoDiaEm, null);
  }
});

test('item sem texto sai sem aviso; tipo desconhecido vira item; seção não tem hora', () => {
  const { estado, avisos } = limpar({
    rotinas: [
      {
        id: 'r',
        nome: 'R',
        itens: [
          { id: '1', tipo: 'item', texto: '   ' },
          { id: '2', tipo: 'outro', texto: 'Tipo errado', hora: '07:00' },
          { id: '3', tipo: 'secao', texto: 'Seção', hora: '08:00' },
          { id: '4', tipo: 'item', texto: 'x'.repeat(LIMITES.textoItem + 5) },
        ],
      },
    ],
  });
  assert.deepEqual(estado.rotinas[0].itens, [
    { id: '2', tipo: 'item', texto: 'Tipo errado', hora: '07:00', habitoId: null },
    { id: '3', tipo: 'secao', texto: 'Seção', hora: null, habitoId: null },
    { id: '4', tipo: 'item', texto: 'x'.repeat(LIMITES.textoItem), hora: null, habitoId: null },
  ]);
  assert.equal(avisos.length, 1); // só o do tipo desconhecido
});

test('hora inválida do item vira null', () => {
  const horas = ['24:00', '7:00', '12:60', 'meio-dia', 1230, null, undefined];
  const { estado } = limpar({
    rotinas: [
      {
        id: 'r',
        nome: 'R',
        itens: horas.map((hora, n) => ({ id: `i${n}`, tipo: 'item', texto: 't', hora })),
      },
    ],
  });
  assert.deepEqual(
    estado.rotinas[0].itens.map((i) => i.hora),
    horas.map(() => null),
  );
});

test('rotina respeita o limite de itens', () => {
  const itens = Array.from({ length: LIMITES.itensPorRotina + 20 }, (_, n) => ({
    id: `i${n}`,
    tipo: 'item',
    texto: 't',
  }));
  const { estado } = limpar({ rotinas: [{ id: 'r', nome: 'R', itens }] });
  assert.equal(estado.rotinas[0].itens.length, LIMITES.itensPorRotina);
});

test('rotinaAtiva inexistente cai na primeira rotina, ou em null se não houver', () => {
  assert.equal(limpar({ ...valido(), rotinaAtiva: 'nao-existe' }).estado.rotinaAtiva, 'r1');
  assert.equal(limpar({ rotinaAtiva: 'nao-existe' }).estado.rotinaAtiva, null);
});

test('marcas: só do dia corrente, só de itens existentes, sem repetição', () => {
  const dados = valido();
  dados.marcasRotina = { data: HOJE, porRotina: { r1: ['i2', 'i2', 'i1', 'fantasma', 5], outra: ['i2'] } };
  assert.deepEqual(limpar(dados).estado.marcasRotina, { data: HOJE, porRotina: { r1: ['i2'] } });
});

test('marcas de outro dia ou malformadas são zeradas', () => {
  const zerado = { data: HOJE, porRotina: {} };
  const casos = [
    { data: '2026-11-11', porRotina: { r1: ['i2'] } },
    { data: HOJE, porRotina: 'x' },
    { data: HOJE, porRotina: { r1: 'i2' } },
    { data: HOJE, porRotina: { r1: ['i1'] } }, // i1 é seção
    'texto',
    null,
    undefined,
  ];
  for (const marcasRotina of casos) {
    assert.deepEqual(limpar({ ...valido(), marcasRotina }).estado.marcasRotina, zerado);
  }
});

// ---------------------------------------------------------------- hábitos

test('hábito: cor desconhecida vira a padrão, com aviso', () => {
  const { estado, avisos } = limpar({ habitos: [{ id: 'h', nome: 'H', cor: '#ff0000', tipo: 'simnao' }] });
  assert.equal(estado.habitos[0].cor, 'azul');
  assert.equal(avisos.length, 1);
});

test('hábito de sim ou não nunca guarda unidade nem meta; tipo desconhecido vira sim ou não', () => {
  const { estado } = limpar({
    habitos: [
      { id: 'a', nome: 'A', cor: 'rosa', tipo: 'simnao', unidade: 'km', meta: 5 },
      { id: 'b', nome: '', cor: 'rosa', tipo: 'outro' },
    ],
  });
  assert.deepEqual(estado.habitos, [
    {
      id: 'a',
      nome: 'A',
      cor: 'rosa',
      tipo: 'simnao',
      unidade: null,
      meta: null,
      arquivado: false,
      diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
      lembrete: null,
    },
    {
      id: 'b',
      nome: 'Hábito',
      cor: 'rosa',
      tipo: 'simnao',
      unidade: null,
      meta: null,
      arquivado: false,
      diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
      lembrete: null,
    },
  ]);
});

test('pausas: só com as duas datas reais; datas trocadas entram em ordem; nome cortado ou padrão', () => {
  const { estado, avisos } = limpar({
    pausas: [
      { id: 'a', nome: '  Férias  ', de: '2026-12-21', ate: '2027-01-03' },
      { id: 'b', nome: 'Trocada', de: '2026-11-20', ate: '2026-11-18' },
      { id: 'c', nome: '', de: '2026-11-20', ate: '2026-11-20' },
      { id: 'd', nome: 'n'.repeat(LIMITES.nomePausa + 5), de: '2026-11-21', ate: '2026-11-21', lixo: 1 },
      { id: 'e', nome: 'Sem fim', de: '2026-11-20' },
      { id: 'f', nome: 'Data errada', de: '2026-02-30', ate: '2026-03-01' },
      { id: 'a', nome: 'Repetida', de: '2026-11-20', ate: '2026-11-20' },
      'texto',
    ],
  });
  assert.deepEqual(estado.pausas, [
    { id: 'a', nome: 'Férias', de: '2026-12-21', ate: '2027-01-03' },
    { id: 'b', nome: 'Trocada', de: '2026-11-18', ate: '2026-11-20' },
    { id: 'c', nome: 'Pausa', de: '2026-11-20', ate: '2026-11-20' },
    { id: 'd', nome: 'n'.repeat(LIMITES.nomePausa), de: '2026-11-21', ate: '2026-11-21' },
  ]);
  assert.equal(avisos.length, 4); // duas com data inválida, a repetida e o texto
  assert.deepEqual(limpar({ pausas: 'férias' }).estado.pausas, []);
});

test('pausas: ficam as primeiras até o limite', () => {
  const muitas = Array.from({ length: 70 }, (_, i) => ({
    id: `p${i}`,
    nome: 'P',
    de: '2026-11-20',
    ate: '2026-11-20',
  }));
  const { estado } = limpar({ pausas: muitas });
  assert.equal(estado.pausas.length, 60);
  assert.equal(estado.pausas.at(-1).id, 'p59');
});

test('lembrete do hábito: só hora válida; o resto vira null', () => {
  const { estado, avisos } = limpar({
    habitos: [
      { id: 'a', nome: 'A', cor: 'rosa', tipo: 'simnao', lembrete: '07:05' },
      { id: 'b', nome: 'B', cor: 'rosa', tipo: 'simnao', lembrete: '24:00' },
      { id: 'c', nome: 'C', cor: 'rosa', tipo: 'simnao', lembrete: '7:5' },
      { id: 'd', nome: 'D', cor: 'rosa', tipo: 'simnao', lembrete: 730 },
      { id: 'e', nome: 'E', cor: 'rosa', tipo: 'simnao' },
    ],
  });
  assert.deepEqual(
    estado.habitos.map((x) => x.lembrete),
    ['07:05', null, null, null, null],
  );
  assert.deepEqual(avisos, []);
});

test('avisos do dia: a rotina no relógio nasce desligada, os outros ligados; campo estranho sai', () => {
  const padrao = { manha: true, noite: true, rotina: false, habitos: true };
  assert.deepEqual(limpar({}).estado.avisosDoDia, padrao);
  assert.deepEqual(limpar({ avisosDoDia: 'sim' }).estado.avisosDoDia, padrao);
  assert.deepEqual(limpar({ avisosDoDia: { noite: false, rotina: null, extra: 1 } }).estado.avisosDoDia, {
    ...padrao,
    noite: false,
  });
  assert.deepEqual(limpar({ avisosDoDia: { rotina: true } }).estado.avisosDoDia, { ...padrao, rotina: true });
});

test('hábito numérico: unidade cortada ou nula, meta inválida vira 1', () => {
  const numerico = (extra) => ({
    id: String(Math.random()),
    nome: 'N',
    cor: 'verde',
    tipo: 'numero',
    ...extra,
  });
  const { estado } = limpar({
    habitos: [
      numerico({ unidade: '  quilômetros por dia  ', meta: 2.5 }),
      numerico({ unidade: '   ', meta: 0 }),
      numerico({ unidade: 7, meta: -3 }),
      numerico({ meta: '2' }),
      numerico({ meta: Number.NaN }),
      numerico({ meta: Number.POSITIVE_INFINITY }),
    ],
  });
  assert.deepEqual(
    estado.habitos.map((h) => [h.unidade, h.meta]),
    [
      ['quilômetros', 2.5],
      [null, 1],
      [null, 1],
      [null, 1],
      [null, 1],
      [null, 1],
    ],
  );
});

test('registros: só de hábitos existentes, com data real e marca reconhecida', () => {
  const dados = valido();
  dados.registros = {
    h1: {
      '2026-11-12': 'feito',
      '2026-02-30': 'feito', // data que não existe
      '2026-1-5': 'feito', // formato errado
      '2026-11-10': 'talvez',
      '2026-11-09': -1,
      '2026-11-08': Number.NaN,
      '2026-11-07': true,
      '2026-11-06': 0,
    },
    h2: 'nao-e-objeto',
    fantasma: { '2026-11-12': 'feito' },
  };
  const { estado, avisos } = limpar(dados);
  assert.deepEqual(estado.registros, { h1: { '2026-11-12': 'feito', '2026-11-06': 0 } });
  assert.equal(avisos.length, 1);
});

test('registros malformados ou vazios não deixam chave sobrando', () => {
  for (const registros of [null, 'x', [], { h1: {} }, { h1: { 'data-ruim': 'feito' } }]) {
    assert.deepEqual(limpar({ ...valido(), registros }).estado.registros, {});
  }
});

// ---------------------------------------------------------------- tarefas

test('lista com nome vazio recebe um nome; listaAtiva inválida cai na primeira', () => {
  const { estado } = limpar({ listas: [{ id: 'l1', nome: '  ' }], listaAtiva: 'nao-existe' });
  assert.deepEqual(estado.listas, [{ id: 'l1', nome: 'Lista' }]);
  assert.equal(estado.listaAtiva, 'l1');
});

test('a visão "com estrela" é uma listaAtiva válida', () => {
  assert.equal(limpar({ ...valido(), listaAtiva: VISAO_ESTRELA }).estado.listaAtiva, VISAO_ESTRELA);
});

test('tarefa de lista inexistente vai para a primeira lista, com aviso', () => {
  const dados = valido();
  dados.tarefas[0].listaId = 'apagada';
  const { estado, avisos } = limpar(dados);
  assert.equal(estado.tarefas[0].listaId, 'l1');
  assert.equal(avisos.length, 1);
});

test('tarefa: cada campo inválido recebe um valor seguro', () => {
  const { estado } = limpar({
    listas: [{ id: 'l1', nome: 'L' }],
    tarefas: [
      {
        id: 't',
        listaId: 'l1',
        titulo: 42,
        notas: { a: 1 },
        prazo: '2026-13-01',
        hora: '19:30',
        estrela: 'sim',
        feita: 1,
        criadaEm: 'ontem',
        feitaEm: 99,
      },
    ],
  });
  assert.deepEqual(estado.tarefas, [
    {
      id: 't',
      listaId: 'l1',
      titulo: 'Sem título',
      notas: '',
      prazo: null,
      hora: null,
      repeticao: null,
      avisos: [],
      estrela: false,
      feita: false,
      criadaEm: 0,
      feitaEm: null,
      subtarefas: [],
    },
  ]);
});

test('subtarefas: id único na tarefa, título com texto, feita só com true; fora da lista vira vazio', () => {
  const tarefa = (id, subtarefas) => ({ id, listaId: 'l1', titulo: 'T', subtarefas });
  const { estado, avisos } = limpar({
    listas: [{ id: 'l1', nome: 'L' }],
    tarefas: [
      tarefa('a', [
        { id: 's1', titulo: '  Passagem  ', feita: true, lixo: 1 },
        { id: 's2', titulo: 'Hotel', feita: 'sim' },
        { id: 's3', titulo: '   ' },
        { id: 's1', titulo: 'Repetida' },
        { titulo: 'Sem id' },
        { id: 's4', titulo: 'x'.repeat(LIMITES.tituloTarefa + 9) },
      ]),
      tarefa('b', 'uma coisa'),
      tarefa('c', undefined),
      tarefa(
        'd',
        Array.from({ length: 35 }, (_, i) => ({ id: `s${i}`, titulo: `Passo ${i}` })),
      ),
    ],
  });
  assert.deepEqual(estado.tarefas[0].subtarefas, [
    { id: 's1', titulo: 'Passagem', feita: true },
    { id: 's2', titulo: 'Hotel', feita: false },
    { id: 's4', titulo: 'x'.repeat(LIMITES.tituloTarefa), feita: false },
  ]);
  assert.deepEqual([estado.tarefas[1].subtarefas, estado.tarefas[2].subtarefas], [[], []]);
  assert.equal(estado.tarefas[3].subtarefas.length, 30);
  // Avisos: a repetida, a sem id e o texto no lugar da lista. A linha em branco sai sem aviso.
  assert.equal(avisos.length, 3);
});

test('avisos da tarefa: dias de 1 a 30, sem repetir e em ordem; sem prazo não há aviso', () => {
  const tarefa = (id, extra) => ({ id, listaId: 'l1', titulo: 'T', prazo: '2026-11-26', ...extra });
  const { estado, avisos } = limpar({
    listas: [{ id: 'l1', nome: 'L' }],
    tarefas: [
      tarefa('a', { avisos: [7, 1, 3, 3, 0, 31, -2, 1.5, '3', null] }),
      tarefa('b', { avisos: 'três dias' }),
      tarefa('c', { avisos: { 0: 3 } }),
      tarefa('d'),
      tarefa('e', { avisos: [1, 3], prazo: null }),
      tarefa('f', { avisos: [30, 1] }),
    ],
  });
  assert.deepEqual(
    estado.tarefas.map((t) => t.avisos),
    [[1, 3, 7], [], [], [], [], [1, 30]],
  );
  assert.deepEqual(avisos, []);
});

test('tarefa concluída sem data de conclusão válida usa a data de criação', () => {
  const base = { id: 't', listaId: 'l1', titulo: 'T', feita: true, criadaEm: 500 };
  const feitaEm = (extra) =>
    limpar({ listas: [{ id: 'l1', nome: 'L' }], tarefas: [{ ...base, ...extra }] }).estado.tarefas[0].feitaEm;
  assert.equal(feitaEm({}), 500);
  assert.equal(feitaEm({ feitaEm: -1 }), 500);
  assert.equal(feitaEm({ feitaEm: 900 }), 900);
});

test('título e notas respeitam os limites', () => {
  const { estado } = limpar({
    listas: [{ id: 'l1', nome: 'L' }],
    tarefas: [
      {
        id: 't',
        listaId: 'l1',
        titulo: 't'.repeat(LIMITES.tituloTarefa + 1),
        notas: 'n'.repeat(LIMITES.notasTarefa + 1),
      },
    ],
  });
  assert.equal(estado.tarefas[0].titulo.length, LIMITES.tituloTarefa);
  assert.equal(estado.tarefas[0].notas.length, LIMITES.notasTarefa);
});

// ----------------------------------------------------------------- gerais

test('aba desconhecida volta para a primeira', () => {
  assert.equal(limpar({ aba: 'config' }).estado.aba, ABAS[0]);
  assert.equal(limpar({ aba: 'tarefas' }).estado.aba, 'tarefas');
});

test('ehObjeto recusa null, listas e valores simples', () => {
  assert.equal(ehObjeto({}), true);
  for (const v of [null, undefined, [], 'a', 1, true]) assert.equal(ehObjeto(v), false);
});

test('LIMITES, ABAS e ORDENS_TAREFAS não podem ser alterados', () => {
  assert.ok(Object.isFrozen(LIMITES));
  assert.ok(Object.isFrozen(ABAS));
  assert.ok(Object.isFrozen(ORDENS_TAREFAS));
});

// ------------------------------------------------- campos da versão 3

test('hábito: arquivado só vale quando é verdadeiro de fato', () => {
  const { estado, avisos } = limpar({
    habitos: [
      { id: 'a', nome: 'A', cor: 'rosa', tipo: 'simnao', arquivado: true },
      { id: 'b', nome: 'B', cor: 'rosa', tipo: 'simnao', arquivado: 'sim' },
      { id: 'c', nome: 'C', cor: 'rosa', tipo: 'simnao' },
    ],
  });
  assert.deepEqual(
    estado.habitos.map((h) => h.arquivado),
    [true, false, false],
  );
  assert.deepEqual(avisos, []);
});

test('filtros dos hábitos e ordem das tarefas: valor inválido volta ao padrão', () => {
  for (const errado of [undefined, null, 1, 'true', {}]) {
    const { estado } = limpar({ ocultarConcluidos: errado, ocultarArquivados: errado, ordemTarefas: errado });
    assert.equal(estado.ocultarConcluidos, false);
    assert.equal(estado.ocultarArquivados, true);
    assert.equal(estado.ordemTarefas, ORDENS_TAREFAS[0]);
  }

  const { estado } = limpar({ ocultarConcluidos: true, ocultarArquivados: false, ordemTarefas: 'criacao' });
  assert.deepEqual(
    [estado.ocultarConcluidos, estado.ocultarArquivados, estado.ordemTarefas],
    [true, false, 'criacao'],
  );
});

test('marcados no fim: só o valor falso desliga; qualquer outro vale o padrão, ligado', () => {
  for (const valor of [undefined, null, 0, 'false', {}, true]) {
    assert.equal(limpar({ marcadosNoFim: valor }).estado.marcadosNoFim, true);
  }
  assert.equal(limpar({ marcadosNoFim: false }).estado.marcadosNoFim, false);
});

test('tarefa: horário só vale no formato HH:MM e junto de um prazo', () => {
  const tarefa = (id, prazo, hora) => ({ id, listaId: 'l1', titulo: id, prazo, hora });
  const { estado } = limpar({
    listas: [{ id: 'l1', nome: 'L' }],
    tarefas: [
      tarefa('com-os-dois', '2026-11-26', '07:05'),
      tarefa('hora-invalida', '2026-11-26', '25:00'),
      tarefa('hora-que-nao-e-texto', '2026-11-26', 730),
      tarefa('sem-prazo', null, '07:05'),
      tarefa('sem-hora', '2026-11-26', undefined),
    ],
  });
  assert.deepEqual(
    estado.tarefas.map((t) => [t.id, t.prazo, t.hora]),
    [
      ['com-os-dois', '2026-11-26', '07:05'],
      ['hora-invalida', '2026-11-26', null],
      ['hora-que-nao-e-texto', '2026-11-26', null],
      ['sem-prazo', null, null],
      ['sem-hora', '2026-11-26', null],
    ],
  );
});

test('tarefa: repetição só vale bem formada e junto de um prazo; campos a mais são descartados', () => {
  const tarefa = (id, prazo, repeticao) => ({ id, listaId: 'l1', titulo: id, prazo, repeticao });
  const { estado } = limpar({
    listas: [{ id: 'l1', nome: 'L' }],
    tarefas: [
      tarefa('boa', '2026-11-26', { cada: 2, unidade: 'semana', lixo: 1 }),
      tarefa('unidade-errada', '2026-11-26', { cada: 1, unidade: 'quinzena' }),
      tarefa('sem-prazo', null, { cada: 1, unidade: 'dia' }),
      tarefa('texto', '2026-11-26', 'toda semana'),
    ],
  });
  assert.deepEqual(
    estado.tarefas.map((t) => [t.id, t.repeticao]),
    [
      ['boa', { cada: 2, unidade: 'semana' }],
      ['unidade-errada', null],
      ['sem-prazo', null],
      ['texto', null],
    ],
  );
});

test('item de rotina: a ligação só vale para hábito que existe, e seção nunca tem ligação', () => {
  const { estado, avisos } = limpar({
    habitos: [{ id: 'h', nome: 'H', cor: 'azul', tipo: 'simnao' }],
    rotinas: [
      {
        id: 'r',
        nome: 'R',
        itens: [
          { id: '1', tipo: 'item', texto: 'ligado', habitoId: 'h' },
          { id: '2', tipo: 'item', texto: 'hábito excluído', habitoId: 'nao-existe' },
          { id: '3', tipo: 'item', texto: 'ligação que não é texto', habitoId: 7 },
          { id: '4', tipo: 'secao', texto: 'SEÇÃO', habitoId: 'h' },
          { id: '5', tipo: 'item', texto: 'sem ligação' },
        ],
      },
    ],
  });
  assert.deepEqual(
    estado.rotinas[0].itens.map((i) => [i.id, i.habitoId]),
    [
      ['1', 'h'],
      ['2', null],
      ['3', null],
      ['4', null],
      ['5', null],
    ],
  );
  assert.deepEqual(avisos, []); // ligação solta some sem aviso
});

test('lembretes: só o valor falso desliga; qualquer outro vale o padrão, ligado', () => {
  for (const valor of [undefined, null, 0, 'false', {}, true]) {
    assert.equal(limpar({ lembretes: valor }).estado.lembretes, true);
  }
  assert.equal(limpar({ lembretes: false }).estado.lembretes, false);
});

test('notas dos hábitos: uma nota longa como as do Loop (3.414 caracteres) fica inteira', () => {
  const longa = 'Registro do dia. '.repeat(201).slice(0, 3414);
  const { estado, avisos } = limpar({
    habitos: [{ id: 'h', nome: 'H', cor: 'azul', tipo: 'simnao' }],
    notasHabito: { h: { '2026-11-10': longa } },
  });
  assert.equal(estado.notasHabito.h['2026-11-10'], longa.trim());
  assert.equal(avisos.length, 0);
});

test('notas dos hábitos: só de hábito existente, com data real e texto; vazia some sem aviso', () => {
  const { estado, avisos } = limpar({
    habitos: [{ id: 'h', nome: 'H', cor: 'azul', tipo: 'simnao' }],
    notasHabito: {
      h: {
        '2026-11-10': '  Viagem  ',
        '2026-11-11': '   ',
        '2026-02-30': 'data que não existe',
        '2026-11-12': 42,
        '2026-11-09': 'x'.repeat(LIMITES.notaHabito + 10),
      },
      excluido: { '2026-11-10': 'de hábito que não existe' },
      vazio: 'não é objeto',
    },
  });
  assert.deepEqual(estado.notasHabito, {
    h: { '2026-11-10': 'Viagem', '2026-11-09': 'x'.repeat(LIMITES.notaHabito) },
  });
  assert.equal(avisos.length, 1); // um aviso pelo hábito com entradas inválidas

  for (const errado of [undefined, null, 'texto', [], 7]) {
    assert.deepEqual(limpar({ notasHabito: errado }).estado.notasHabito, {});
  }
  assert.deepEqual(
    limpar({ habitos: [{ id: 'h', nome: 'H', cor: 'azul' }], notasHabito: { h: { '2026-11-11': ' ' } } })
      .estado.notasHabito,
    {},
  );
});

test('hábito: dias da semana sem repetir e em ordem; vazio ou inválido vale todos os dias', () => {
  const { estado } = limpar({
    habitos: [
      { id: 'a', nome: 'A', cor: 'rosa', tipo: 'simnao', diasDaSemana: [5, 1, 1, 9, -1, 2.5, 'x', 3] },
      { id: 'b', nome: 'B', cor: 'rosa', tipo: 'simnao', diasDaSemana: [] },
      { id: 'c', nome: 'C', cor: 'rosa', tipo: 'simnao', diasDaSemana: 'seg' },
      { id: 'd', nome: 'D', cor: 'rosa', tipo: 'simnao' },
    ],
  });
  assert.deepEqual(
    estado.habitos.map((x) => x.diasDaSemana),
    [
      [1, 3, 5],
      [0, 1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4, 5, 6],
      [0, 1, 2, 3, 4, 5, 6],
    ],
  );
});

// ------------------------------------------------- alarmes e grupos (versão 12)

const alarme = (extra = {}) => ({ id: 'a', hora: '07:00', ...extra });

test('alarmes: sem as chaves, ou com chaves que não são listas, as duas listas ficam vazias', () => {
  const sem = limpar({});
  assert.deepEqual([sem.estado.gruposDeAlarme, sem.estado.alarmes], [[], []]);
  assert.deepEqual(sem.avisos, []);
  const errado = limpar({ gruposDeAlarme: 'x', alarmes: {} });
  assert.deepEqual([errado.estado.gruposDeAlarme, errado.estado.alarmes], [[], []]);
  assert.deepEqual(errado.avisos, [
    'grupos de alarme: esperava uma lista, veio string',
    'alarmes: esperava uma lista, veio object',
  ]);
});

test('grupo de alarme correto passa igual; ligado só vale falso quando é exatamente falso', () => {
  const grupo = { id: 'g1', nome: 'Facul', ligado: true };
  assert.deepEqual(limpar({ gruposDeAlarme: [grupo] }).estado.gruposDeAlarme, [grupo]);
  const ligados = [undefined, null, 0, 'false', '', 1].map((ligado, i) => ({
    id: `g${i}`,
    nome: 'G',
    ligado,
  }));
  assert.ok(limpar({ gruposDeAlarme: ligados }).estado.gruposDeAlarme.every((g) => g.ligado === true));
  const desligado = limpar({ gruposDeAlarme: [{ id: 'g', nome: 'G', ligado: false }] });
  assert.equal(desligado.estado.gruposDeAlarme[0].ligado, false);
});

test('dois grupos de alarme com o mesmo id: fica o primeiro', () => {
  const { estado, avisos } = limpar({
    gruposDeAlarme: [
      { id: 'g', nome: 'Primeiro', ligado: false },
      { id: 'g', nome: 'Segundo', ligado: true },
    ],
  });
  assert.deepEqual(estado.gruposDeAlarme, [{ id: 'g', nome: 'Primeiro', ligado: false }]);
  assert.deepEqual(avisos, ['grupos de alarme: entrada sem id válido ou repetida, descartada']);
});

test('grupo de alarme: nome aparado, cortado em 30 caracteres e nunca vazio', () => {
  const longo = limpar({ gruposDeAlarme: [{ id: 'g', nome: `  ${'n'.repeat(40)}  ` }] });
  assert.equal(longo.estado.gruposDeAlarme[0].nome, 'n'.repeat(LIMITES.nomeGrupoDeAlarme));
  assert.equal(LIMITES.nomeGrupoDeAlarme, 30);
  for (const nome of ['   ', '', undefined, 7]) {
    assert.equal(limpar({ gruposDeAlarme: [{ id: 'g', nome }] }).estado.gruposDeAlarme[0].nome, 'Grupo');
  }
});

test('alarme com hora inválida ou ausente é descartado, com aviso', () => {
  for (const hora of ['6:00', '24:00', '', undefined, '07:60', 700, null]) {
    const { estado, avisos } = limpar({ alarmes: [{ id: 'a', hora }] });
    assert.deepEqual(estado.alarmes, [], String(hora));
    assert.deepEqual(avisos, ['alarme com hora inválida, descartado'], String(hora));
  }
  assert.equal(limpar({ alarmes: [alarme({ hora: '00:00' })] }).estado.alarmes[0].hora, '00:00');
  assert.equal(limpar({ alarmes: [alarme({ hora: '23:59' })] }).estado.alarmes[0].hora, '23:59');
});

test('alarme: o grupo tem que existir depois da leitura, senão vira sem grupo', () => {
  const grupos = [{ id: 'g1', nome: 'Facul' }];
  const comGrupo = (grupoId) => limpar({ gruposDeAlarme: grupos, alarmes: [alarme({ grupoId })] });
  assert.equal(comGrupo('g1').estado.alarmes[0].grupoId, 'g1');
  for (const grupoId of ['nao-existe', 7, null, undefined, ['g1'], { id: 'g1' }]) {
    assert.equal(comGrupo(grupoId).estado.alarmes[0].grupoId, null, String(grupoId));
  }
  // Grupo descartado (id repetido, sem id) não conta.
  const descartado = limpar({
    gruposDeAlarme: [{ id: 'g1' }, { id: 'g1' }, { nome: 'sem id' }],
    alarmes: [alarme({ grupoId: 'g2' })],
  });
  assert.equal(descartado.estado.alarmes[0].grupoId, null);
  assert.equal(limpar({ alarmes: [alarme({ grupoId: 'g1' })] }).estado.alarmes[0].grupoId, null);
});

test('alarme: rótulo aparado, cortado em 40 caracteres e pode ficar vazio', () => {
  assert.equal(LIMITES.rotuloAlarme, 40);
  const longo = limpar({ alarmes: [alarme({ rotulo: `  ${'r'.repeat(50)}  ` })] });
  assert.equal(longo.estado.alarmes[0].rotulo, 'r'.repeat(40));
  assert.equal(limpar({ alarmes: [alarme({ rotulo: '  Aula  ' })] }).estado.alarmes[0].rotulo, 'Aula');
  for (const rotulo of ['   ', '', undefined, 7]) {
    assert.equal(limpar({ alarmes: [alarme({ rotulo })] }).estado.alarmes[0].rotulo, '', String(rotulo));
  }
});

test('alarme: dias são inteiros de 0 a 6, sem repetir e em ordem; vazio continua vazio', () => {
  const dias = (valor) => limpar({ alarmes: [alarme({ dias: valor })] }).estado.alarmes[0].dias;
  assert.deepEqual(dias([5, 1, 1, 9, '2', 3.5]), [1, 5]);
  assert.deepEqual(dias([0, 6, -1]), [0, 6]);
  assert.deepEqual(dias([]), []);
  for (const errado of ['seg', undefined, null, 3, { 0: 1 }]) assert.deepEqual(dias(errado), []);
});

test('alarme com dias não guarda data; sem dias guarda só data real', () => {
  const data = (extra) => limpar({ alarmes: [alarme(extra)] }).estado.alarmes[0].data;
  assert.equal(data({ dias: [1], data: '2026-12-14' }), null);
  assert.equal(data({ dias: [], data: '2026-12-14' }), '2026-12-14');
  assert.equal(data({ data: '2026-12-14' }), '2026-12-14');
  for (const ruim of ['2026-02-30', '', undefined, null, 20261214, '2026-1-5']) {
    assert.equal(data({ dias: [], data: ruim }), null, String(ruim));
  }
});

test('alarme: ligado só vale falso quando é exatamente falso', () => {
  const ligado = (valor) => limpar({ alarmes: [alarme({ ligado: valor })] }).estado.alarmes[0].ligado;
  assert.equal(ligado(false), false);
  for (const valor of [undefined, null, 0, 'false', '', true])
    assert.equal(ligado(valor), true, String(valor));
});

test('alarmes e grupos passam por sanear sem mudar (idempotência)', () => {
  const sujo = {
    gruposDeAlarme: [
      { id: 'g1', nome: `  ${'x'.repeat(40)}`, ligado: 0, extra: 1 },
      { id: 'g1', nome: 'repetido' },
    ],
    alarmes: [
      alarme({ id: 'a1', grupoId: 'g1', dias: [3, 1, 1, 8], data: '2026-12-14', rotulo: 'r'.repeat(60) }),
      alarme({ id: 'a2', grupoId: 'x', dias: 'seg', data: '2026-12-14', ligado: false, extra: 1 }),
      alarme({ id: 'a3', hora: '25:00' }),
    ],
  };
  const uma = limpar(sujo);
  assert.equal(uma.estado.alarmes.length, 2);
  const duas = limpar(uma.estado);
  assert.deepEqual(duas.estado, uma.estado);
  assert.deepEqual(duas.avisos, []);
});

test('campos a mais dentro de grupo e de alarme não são guardados', () => {
  const { estado } = limpar({
    gruposDeAlarme: [{ id: 'g', nome: 'G', ligado: true, lixo: 1 }],
    alarmes: [alarme({ lixo: 1 })],
  });
  assert.deepEqual(Object.keys(estado.gruposDeAlarme[0]), ['id', 'nome', 'ligado']);
  assert.deepEqual(Object.keys(estado.alarmes[0]), [
    'id',
    'grupoId',
    'rotulo',
    'hora',
    'dias',
    'data',
    'ligado',
  ]);
});

test('alarmes: a ordem da lista é a que veio', () => {
  const { estado } = limpar({
    gruposDeAlarme: [{ id: 'g2' }, { id: 'g1' }],
    alarmes: [alarme({ id: 'b' }), alarme({ id: 'a' })],
  });
  assert.deepEqual(
    estado.gruposDeAlarme.map((g) => g.id),
    ['g2', 'g1'],
  );
  assert.deepEqual(
    estado.alarmes.map((a) => a.id),
    ['b', 'a'],
  );
});

test('dois alarmes com o mesmo id, o primeiro com hora inválida: os dois somem', () => {
  const { estado, avisos } = limpar({
    alarmes: [
      { id: 'a', hora: '99:99', rotulo: 'primeiro' },
      { id: 'a', hora: '07:00', rotulo: 'segundo' },
    ],
  });
  assert.deepEqual(estado.alarmes, []);
  assert.deepEqual(avisos, [
    'alarmes: entrada sem id válido ou repetida, descartada',
    'alarme com hora inválida, descartado',
  ]);
});
