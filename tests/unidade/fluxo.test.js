import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanear } from '../../www/js/nucleo/esquema.js';
import { carimbar, mesclar, pedacos, remontar } from '../../www/js/nucleo/mesclar.js';
import {
  IDEIAS_NO_PAINEL,
  LISTA_IDEIAS,
  LISTA_PROBLEMAS,
  RESERVADAS,
  capturar,
  desfazerHabito,
  dividirTexto,
  ideiasDoPainel,
  listaDaNovaTarefa,
  listaDeTarefas,
  moverTarefa,
  porNaRotina,
  textoDaCaptura,
  tirarDaRotina,
  virarHabito,
  virarTarefa,
} from '../../www/js/nucleo/fluxo.js';

const contexto = { dia: '2026-12-11', gerarId: () => 'novo' };
const app = (dados = {}) => sanear({ listas: [{ id: 'l1', nome: 'Casa' }], ...dados }, contexto).estado;

// Frase de palavras de 5 letras separadas por um espaço, sem espaço no fim. O caractere 201 cai
// dentro da 34a palavra: o corte do título fica nas 33 primeiras.
const frase = (tamanho) =>
  'abcde '
    .repeat(Math.ceil(tamanho / 6))
    .slice(0, tamanho)
    .trimEnd();
const TITULO_DA_FRASE = 'abcde '.repeat(33).trimEnd();

const LISTAS = [
  { id: LISTA_IDEIAS, nome: 'Ideias' },
  { id: 'l1', nome: 'Casa' },
  { id: 'l2', nome: 'Trabalho' },
  { id: LISTA_PROBLEMAS, nome: 'Problemas' },
];

test('as listas reservadas têm id fixo', () => {
  assert.deepEqual([...RESERVADAS], ['ideias', 'problemas']);
  assert.equal(IDEIAS_NO_PAINEL, 3);
});

test('listaDeTarefas: a aberta, se for comum; senão a primeira comum', () => {
  assert.equal(listaDeTarefas(app({ listas: LISTAS, listaAtiva: 'l2' })).id, 'l2');
  assert.equal(listaDeTarefas(app({ listas: LISTAS, listaAtiva: LISTA_IDEIAS })).id, 'l1');
  assert.equal(listaDeTarefas(app({ listas: LISTAS, listaAtiva: LISTA_PROBLEMAS })).id, 'l1');
  assert.equal(listaDeTarefas(app({ listas: LISTAS, listaAtiva: 'estrela' })).id, 'l1');
});

test('listaDeTarefas: sem lista comum não devolve nada', () => {
  const so = app({ listas: [LISTAS[0], LISTAS[3]] });
  assert.equal(listaDeTarefas(so), undefined);
});

test('listaDaNovaTarefa fora da aba Tarefas: nunca uma reservada', () => {
  assert.equal(listaDaNovaTarefa(app({ listas: LISTAS, listaAtiva: 'l2' }), false), 'l2');
  assert.equal(listaDaNovaTarefa(app({ listas: LISTAS, listaAtiva: LISTA_IDEIAS }), false), 'l1');
  assert.equal(listaDaNovaTarefa(app({ listas: LISTAS, listaAtiva: 'estrela' }), false), 'l1');
});

test('listaDaNovaTarefa fora da aba Tarefas: sem lista comum não há onde pôr', () => {
  assert.equal(listaDaNovaTarefa(app({ listas: [LISTAS[0], LISTAS[3]] }), false), null);
});

test('listaDaNovaTarefa na aba Tarefas: a lista aberta, mesmo reservada', () => {
  assert.equal(listaDaNovaTarefa(app({ listas: LISTAS, listaAtiva: 'l2' }), true), 'l2');
  assert.equal(listaDaNovaTarefa(app({ listas: LISTAS, listaAtiva: LISTA_IDEIAS }), true), LISTA_IDEIAS);
});

test('listaDaNovaTarefa na aba Tarefas: na visão com estrela, a primeira comum', () => {
  assert.equal(listaDaNovaTarefa(app({ listas: LISTAS, listaAtiva: 'estrela' }), true), 'l1');
});

test('listaDaNovaTarefa na aba Tarefas: na visão com estrela e só reservadas, a primeira lista', () => {
  const so = app({ listas: [LISTAS[3], LISTAS[0]], listaAtiva: 'estrela' });
  assert.equal(listaDaNovaTarefa(so, true), LISTA_PROBLEMAS);
});

test('dividirTexto: uma linha curta é o título e não tem notas', () => {
  assert.deepEqual(dividirTexto('  Ligar para o banco  '), { titulo: 'Ligar para o banco', notas: '' });
});

test('dividirTexto: com mais de uma linha, o título é a primeira e as notas levam o texto inteiro', () => {
  assert.deepEqual(dividirTexto('Ligar para o banco \n\ncom o número da conta\n'), {
    titulo: 'Ligar para o banco',
    notas: 'Ligar para o banco \n\ncom o número da conta',
  });
});

test('dividirTexto: linha de exatamente 200 caracteres cabe no título', () => {
  const exata = `${'a'.repeat(100)} ${'b'.repeat(99)}`;
  assert.equal(exata.length, 200);
  assert.deepEqual(dividirTexto(exata), { titulo: exata, notas: '' });
});

test('dividirTexto: linha maior que o limite é cortada no fim de uma palavra', () => {
  const texto = frase(450);
  assert.deepEqual(dividirTexto(texto), { titulo: TITULO_DA_FRASE, notas: texto });
});

test('dividirTexto: o limite caindo logo depois de uma palavra mantém a palavra inteira', () => {
  const palavra = 'a'.repeat(199);
  assert.deepEqual(dividirTexto(`${palavra} fim`), { titulo: palavra, notas: `${palavra} fim` });
  const maior = 'b'.repeat(200);
  assert.deepEqual(dividirTexto(`${maior} fim`), { titulo: maior, notas: `${maior} fim` });
});

test('dividirTexto: espaços repetidos antes do corte não ficam no título', () => {
  const texto = `${'a'.repeat(100)}     ${'b'.repeat(150)}`;
  assert.equal(dividirTexto(texto).titulo, 'a'.repeat(100));
});

test('dividirTexto: palavra única maior que o limite é cortada no limite', () => {
  const texto = 'z'.repeat(350);
  assert.deepEqual(dividirTexto(texto), { titulo: 'z'.repeat(200), notas: texto });
});

test('dividirTexto: o corte no meio de um emoji não deixa meio emoji no título', () => {
  // O emoji ocupa dois códigos: o substituto alto fica no índice 199 e o baixo no 200.
  const texto = `${'a'.repeat(199)}\u{1F600}${'b'.repeat(50)}`;
  const { titulo, notas } = dividirTexto(texto);
  assert.equal(titulo, 'a'.repeat(199));
  assert.equal(notas, texto);
});

test('dividirTexto: o emoji inteiro antes do limite fica no título', () => {
  const fim = `${'a'.repeat(198)}\u{1F600}${'b'.repeat(50)}`;
  assert.equal(dividirTexto(fim).titulo, `${'a'.repeat(198)}\u{1F600}`);
  const meio = `${'a'.repeat(10)}\u{1F600}${'b'.repeat(300)}`;
  assert.equal(dividirTexto(meio).titulo, `${'a'.repeat(10)}\u{1F600}${'b'.repeat(188)}`);
});

test('dividirTexto: palavra curta e depois uma enorme corta depois da curta', () => {
  const texto = `oi ${'z'.repeat(350)}`;
  assert.deepEqual(dividirTexto(texto), { titulo: 'oi', notas: texto });
});

test('dividirTexto: texto vazio ou só espaço não tem título', () => {
  assert.deepEqual(dividirTexto(' \n '), { titulo: '', notas: '' });
});

test('textoDaCaptura: os detalhes vão depois do texto que ficou fora do título', () => {
  assert.deepEqual(textoDaCaptura('Ideia', ''), { titulo: 'Ideia', notas: '' });
  assert.deepEqual(textoDaCaptura('Ideia', '  mais um pouco '), { titulo: 'Ideia', notas: 'mais um pouco' });
  assert.deepEqual(textoDaCaptura('Ideia\nsegunda linha', 'detalhe'), {
    titulo: 'Ideia',
    notas: 'Ideia\nsegunda linha\n\ndetalhe',
  });
});

test('textoDaCaptura: vazio, ou notas acima do limite, não cabe', () => {
  assert.equal(textoDaCaptura('   ', 'detalhe'), null);
  const justo = 'a'.repeat(2000);
  assert.equal(textoDaCaptura(justo).notas, justo);
  assert.equal(textoDaCaptura(`${justo}y`), null);
  assert.equal(textoDaCaptura('Ideia\nb', 'c'.repeat(1995)), null);
  assert.equal(textoDaCaptura('Ideia', 'c'.repeat(2000)).notas, 'c'.repeat(2000));
  assert.equal(textoDaCaptura('Ideia', 'c'.repeat(2001)), null);
});

test('capturar: cria a lista reservada com o id fixo e o nome, e a tarefa nela', () => {
  const r = capturar(app(), { id: 't1', texto: ' Ideia boa ', agora: 5, lista: LISTA_IDEIAS });
  assert.deepEqual(r.listas, [
    { id: 'l1', nome: 'Casa' },
    { id: LISTA_IDEIAS, nome: 'Ideias' },
  ]);
  assert.deepEqual(r.tarefas, [
    {
      id: 't1',
      listaId: LISTA_IDEIAS,
      titulo: 'Ideia boa',
      notas: '',
      prazo: null,
      hora: null,
      repeticao: null,
      avisos: [],
      estrela: false,
      feita: false,
      criadaEm: 5,
      feitaEm: null,
      subtarefas: [],
    },
  ]);
});

test('capturar: problema cria a lista Problemas', () => {
  const r = capturar(app(), { id: 't1', texto: 'Alarme não toca', agora: 5, lista: LISTA_PROBLEMAS });
  assert.deepEqual(r.listas.at(-1), { id: LISTA_PROBLEMAS, nome: 'Problemas' });
  assert.equal(r.tarefas[0].listaId, LISTA_PROBLEMAS);
});

test('capturar: lista que já existe, mesmo renomeada, é usada como está', () => {
  const inicial = capturar(app(), { id: 't1', texto: 'a', agora: 1, lista: LISTA_IDEIAS });
  const renomeada = {
    ...inicial,
    listas: inicial.listas.map((l) => (l.id === LISTA_IDEIAS ? { ...l, nome: 'Caixa de ideias' } : l)),
  };
  const r = capturar(renomeada, { id: 't2', texto: 'b', agora: 2, lista: LISTA_IDEIAS });
  assert.deepEqual(r.listas, renomeada.listas);
  assert.deepEqual(
    r.tarefas.map((t) => t.id),
    ['t1', 't2'],
  );
});

test('capturar: lista apagada pelo usuário nasce de novo na próxima captura', () => {
  const inicial = capturar(app(), { id: 't1', texto: 'a', agora: 1, lista: LISTA_IDEIAS });
  const apagada = {
    ...inicial,
    listas: inicial.listas.filter((l) => l.id !== LISTA_IDEIAS),
    tarefas: [],
  };
  const r = capturar(apagada, { id: 't2', texto: 'b', agora: 2, lista: LISTA_IDEIAS });
  assert.deepEqual(
    r.listas.map((l) => l.id),
    ['l1', LISTA_IDEIAS],
  );
  assert.deepEqual(
    r.tarefas.map((t) => t.id),
    ['t2'],
  );
});

test('capturar: o mesmo texto duas vezes, com ids diferentes, vira duas tarefas', () => {
  const um = capturar(app(), { id: 't1', texto: 'Repetida', agora: 1, lista: LISTA_IDEIAS });
  const dois = capturar(um, { id: 't2', texto: 'Repetida', agora: 2, lista: LISTA_IDEIAS });
  assert.deepEqual(
    dois.tarefas.map((t) => [t.id, t.titulo]),
    [
      ['t1', 'Repetida'],
      ['t2', 'Repetida'],
    ],
  );
});

test('capturar: Minha ordem põe a nova no alto, e as outras ordens no fim', () => {
  const um = capturar(app(), { id: 't1', texto: 'a', agora: 1, lista: LISTA_IDEIAS });
  const manual = capturar(
    { ...um, ordemTarefas: 'manual' },
    { id: 't2', texto: 'b', agora: 2, lista: LISTA_IDEIAS },
  );
  assert.deepEqual(
    manual.tarefas.map((t) => t.id),
    ['t2', 't1'],
  );
  const porData = capturar(
    { ...um, ordemTarefas: 'data' },
    { id: 't2', texto: 'b', agora: 2, lista: LISTA_IDEIAS },
  );
  assert.deepEqual(
    porData.tarefas.map((t) => t.id),
    ['t1', 't2'],
  );
});

test('capturar: id de tarefa repetido não cria nada, nem a lista', () => {
  const base = app({ tarefas: [{ id: 't1', listaId: 'l1', titulo: 'Antiga' }] });
  assert.equal(capturar(base, { id: 't1', texto: 'Nova', agora: 1, lista: LISTA_IDEIAS }), base);
  assert.deepEqual(
    base.listas.map((l) => l.id),
    ['l1'],
  );
});

test('capturar: texto vazio ou só espaço não cria nada', () => {
  const base = app();
  assert.equal(capturar(base, { id: 't1', texto: '', agora: 1, lista: LISTA_IDEIAS }), base);
  assert.equal(capturar(base, { id: 't1', texto: ' \n  ', agora: 1, lista: LISTA_IDEIAS }), base);
});

test('capturar: lista que não é reservada não cria nada', () => {
  const base = app();
  assert.equal(capturar(base, { id: 't1', texto: 'a', agora: 1, lista: 'l1' }), base);
  assert.equal(capturar(base, { id: 't1', texto: 'a', agora: 1, lista: undefined }), base);
});

test('capturar: texto longo leva o título cortado em fim de palavra e o texto inteiro nas notas', () => {
  const texto = frase(900);
  const r = capturar(app(), { id: 't1', texto, agora: 1, lista: LISTA_IDEIAS });
  assert.equal(r.tarefas[0].titulo, TITULO_DA_FRASE);
  assert.equal(r.tarefas[0].notas, texto);
});

test('capturar: o limite das notas é aceito inteiro e passando dele nada é criado', () => {
  const base = app();
  const justo = 'a'.repeat(2000);
  const r = capturar(base, { id: 't1', texto: justo, agora: 1, lista: LISTA_IDEIAS });
  assert.equal(r.tarefas[0].notas, justo);
  assert.equal(capturar(base, { id: 't1', texto: `${justo}y`, agora: 1, lista: LISTA_IDEIAS }), base);
});

test('capturar: os detalhes viram as notas; passando do limite nada é criado', () => {
  const base = app();
  const r = capturar(base, {
    id: 't1',
    texto: 'Problema',
    detalhes: ' a solução ',
    agora: 1,
    lista: LISTA_PROBLEMAS,
  });
  assert.equal(r.tarefas[0].titulo, 'Problema');
  assert.equal(r.tarefas[0].notas, 'a solução');
  const cheio = { id: 't1', texto: 'Problema', detalhes: 'x'.repeat(2001), agora: 1, lista: LISTA_PROBLEMAS };
  assert.equal(capturar(base, cheio), base);
});

const tarefas = [
  { id: 'i1', listaId: LISTA_IDEIAS, titulo: 'Ideia', notas: 'detalhe', criadaEm: 4 },
  { id: 'p1', listaId: LISTA_PROBLEMAS, titulo: 'Problema', criadaEm: 5 },
  { id: 'c1', listaId: 'l1', titulo: 'Comum', criadaEm: 6 },
];

test('moverTarefa: muda só a lista da tarefa', () => {
  const base = app({ listas: LISTAS, tarefas });
  const r = moverTarefa(base, 'c1', 'l2');
  assert.equal(r.tarefas[2].listaId, 'l2');
  assert.deepEqual({ ...r.tarefas[2], listaId: 'l1' }, base.tarefas[2]);
  assert.equal(r.tarefas[0], base.tarefas[0]);
  assert.equal(r.tarefas[1], base.tarefas[1]);
});

test('moverTarefa: tarefa inexistente, lista inexistente ou a mesma lista não mudam nada', () => {
  const base = app({ listas: LISTAS, tarefas });
  assert.equal(moverTarefa(base, 'nao-existe', 'l2'), base);
  assert.equal(moverTarefa(base, 'c1', 'nao-existe'), base);
  assert.equal(moverTarefa(base, 'c1', 'l1'), base);
});

test('virarTarefa: a mesma tarefa passa da lista Ideias para a lista das comuns', () => {
  const base = app({ listas: LISTAS, tarefas, listaAtiva: 'l2' });
  const r = virarTarefa(base, 'i1');
  assert.equal(r.tarefas[0].listaId, 'l2');
  assert.deepEqual({ ...r.tarefas[0], listaId: LISTA_IDEIAS }, base.tarefas[0]);
  assert.deepEqual(
    r.tarefas.map((t) => t.id),
    ['i1', 'p1', 'c1'],
  );
});

test('virarTarefa: com a lista Ideias aberta, vai para a primeira comum; problema também vira tarefa', () => {
  const base = app({ listas: LISTAS, tarefas, listaAtiva: LISTA_IDEIAS });
  assert.equal(virarTarefa(base, 'i1').tarefas[0].listaId, 'l1');
  assert.equal(virarTarefa(base, 'p1').tarefas[1].listaId, 'l1');
});

test('virarTarefa: só vale para tarefa de lista reservada', () => {
  const base = app({ listas: LISTAS, tarefas, listaAtiva: 'l2' });
  assert.equal(virarTarefa(base, 'c1'), base);
  assert.equal(virarTarefa(base, 'nao-existe'), base);
});

test('virarTarefa: sem lista comum de destino a ideia continua onde está', () => {
  const base = app({ listas: [LISTAS[0], LISTAS[3]], tarefas: tarefas.slice(0, 2) });
  assert.equal(virarTarefa(base, 'i1'), base);
});

const comTarefas = (extra = {}) =>
  app({
    listas: LISTAS,
    tarefas: [
      ...tarefas,
      {
        id: 'r1',
        listaId: 'l1',
        titulo: 'Beber água',
        prazo: '2026-12-20',
        repeticao: { cada: 1, unidade: 'dia' },
        criadaEm: 7,
      },
    ],
    ...extra,
  });

test('virarHabito: cria um hábito de sim ou não, diário, com o nome da tarefa, e conclui a tarefa', () => {
  const base = comTarefas();
  const r = virarHabito(base, { tarefaId: 'i1', habitoId: 'h1' }, 99);
  assert.deepEqual(r.habitos, [
    {
      id: 'h1',
      nome: 'Ideia',
      cor: 'azul',
      tipo: 'simnao',
      unidade: null,
      meta: null,
      arquivado: false,
      diasDaSemana: [0, 1, 2, 3, 4, 5, 6],
      lembrete: null,
    },
  ]);
  assert.equal(r.tarefas[0].feita, true);
  assert.equal(r.tarefas[0].feitaEm, 99);
  assert.deepEqual({ ...r.tarefas[0], feita: false, feitaEm: null }, base.tarefas[0]);
  assert.equal(r.tarefas.length, base.tarefas.length);
});

test('virarHabito: tarefa que repete conclui sem criar a próxima e sem repetição', () => {
  const r = virarHabito(comTarefas(), { tarefaId: 'r1', habitoId: 'h1' }, 99);
  const concluida = r.tarefas.find((t) => t.id === 'r1');
  assert.equal(concluida.repeticao, null);
  assert.equal(concluida.feita, true);
  assert.equal(r.tarefas.length, 4);
});

test('virarHabito: tarefa já concluída continua como está', () => {
  const base = app({
    listas: LISTAS,
    tarefas: [{ id: 'f1', listaId: 'l1', titulo: 'Feita', feita: true, feitaEm: 10, criadaEm: 1 }],
  });
  const r = virarHabito(base, { tarefaId: 'f1', habitoId: 'h1' }, 99);
  assert.equal(r.tarefas[0], base.tarefas[0]);
  assert.equal(r.habitos.length, 1);
});

test('virarHabito: nome mais longo que o limite é cortado em fim de palavra', () => {
  const base = app({
    listas: LISTAS,
    tarefas: [{ id: 'g1', listaId: 'l1', titulo: frase(150), criadaEm: 1 }],
  });
  const r = virarHabito(base, { tarefaId: 'g1', habitoId: 'h1' }, 99);
  assert.equal(r.habitos[0].nome, 'abcde '.repeat(10).trimEnd());
});

test('virarHabito: sem hábito criado a tarefa não muda', () => {
  const base = comTarefas({ habitos: [{ id: 'h1', nome: 'Já existe' }] });
  assert.equal(virarHabito(base, { tarefaId: 'i1', habitoId: 'h1' }, 99), base);
  assert.equal(virarHabito(base, { tarefaId: 'nao-existe', habitoId: 'h2' }, 99), base);
  const vazia = { ...base, tarefas: [{ ...base.tarefas[0], titulo: '  ' }] };
  assert.equal(virarHabito(vazia, { tarefaId: 'i1', habitoId: 'h2' }, 99), vazia);
});

test('desfazerHabito: o hábito sai com o que ganhou e a tarefa volta a ser a de antes', () => {
  const base = comTarefas({
    habitos: [{ id: 'h0', nome: 'Outro' }],
    registros: { h0: { '2026-12-10': 'feito' } },
    notasHabito: { h0: { '2026-12-10': 'nota' } },
    rotinas: [{ id: 'r', nome: 'Manhã', itens: [{ id: 'x', tipo: 'item', texto: 'Outro', habitoId: 'h0' }] }],
  });
  const feito = virarHabito(base, { tarefaId: 'i1', habitoId: 'h1' }, 99);
  const marcado = {
    ...feito,
    registros: { ...feito.registros, h1: { '2026-12-11': 'feito' } },
    notasHabito: { ...feito.notasHabito, h1: { '2026-12-11': 'ok' } },
    rotinas: porNaRotina(feito, { habitoId: 'h1', rotinaId: 'r', itemId: 'y' }).rotinas,
  };
  const r = desfazerHabito(marcado, { habitoId: 'h1', antes: base.tarefas[0] });
  assert.deepEqual(r.habitos, base.habitos);
  assert.deepEqual(r.registros, base.registros);
  assert.deepEqual(r.notasHabito, base.notasHabito);
  assert.deepEqual(r.tarefas, base.tarefas);
  assert.deepEqual(r.rotinas[0].itens, [
    base.rotinas[0].itens[0],
    { id: 'y', tipo: 'item', texto: 'Ideia', hora: null, habitoId: null },
  ]);
});

const comRotinas = () =>
  app({
    habitos: [{ id: 'h1', nome: 'Leitura' }],
    rotinas: [
      { id: 'r1', nome: 'Manhã', itens: [{ id: 'a', tipo: 'item', texto: 'Café', habitoId: null }] },
      { id: 'r2', nome: 'Noite', itens: [] },
    ],
  });

test('porNaRotina: cria no fim da rotina escolhida um item com o nome do hábito, ligado a ele', () => {
  const base = comRotinas();
  const r = porNaRotina(base, { habitoId: 'h1', rotinaId: 'r1', itemId: 'n' });
  assert.deepEqual(r.rotinas[0].itens, [
    base.rotinas[0].itens[0],
    { id: 'n', tipo: 'item', texto: 'Leitura', hora: null, habitoId: 'h1' },
  ]);
  assert.equal(r.rotinas[1], base.rotinas[1]);
  assert.deepEqual(r.habitos, base.habitos);
});

test('porNaRotina: hábito ou rotina que não existe não muda nada', () => {
  const base = comRotinas();
  assert.equal(porNaRotina(base, { habitoId: 'nao', rotinaId: 'r1', itemId: 'n' }), base);
  assert.equal(porNaRotina(base, { habitoId: 'h1', rotinaId: 'nao', itemId: 'n' }), base);
});

test('porNaRotina: id de item já usado ou rotina cheia não mudam nada', () => {
  const base = comRotinas();
  assert.equal(porNaRotina(base, { habitoId: 'h1', rotinaId: 'r1', itemId: 'a' }), base);
  const duas = { id: 'b', tipo: 'item', texto: 'Banho', habitoId: null };
  const comDois = {
    ...base,
    rotinas: [{ ...base.rotinas[0], itens: [duas, ...base.rotinas[0].itens] }, base.rotinas[1]],
  };
  assert.equal(porNaRotina(comDois, { habitoId: 'h1', rotinaId: 'r1', itemId: 'a' }), comDois);
  const itens = Array.from({ length: 500 }, (_, i) => ({
    id: `i${i}`,
    tipo: 'item',
    texto: 'x',
    habitoId: null,
  }));
  const cheia = { ...base, rotinas: [{ ...base.rotinas[0], itens }, base.rotinas[1]] };
  assert.equal(porNaRotina(cheia, { habitoId: 'h1', rotinaId: 'r1', itemId: 'n' }), cheia);
  const quase = { ...cheia, rotinas: [{ ...cheia.rotinas[0], itens: itens.slice(1) }, base.rotinas[1]] };
  assert.equal(
    porNaRotina(quase, { habitoId: 'h1', rotinaId: 'r1', itemId: 'n' }).rotinas[0].itens.length,
    500,
  );
});

test('tirarDaRotina: tira só o item pedido da rotina pedida', () => {
  const base = comRotinas();
  const com = porNaRotina(base, { habitoId: 'h1', rotinaId: 'r1', itemId: 'n' });
  assert.deepEqual(tirarDaRotina(com, { rotinaId: 'r1', itemId: 'n' }).rotinas, base.rotinas);
  assert.deepEqual(tirarDaRotina(com, { rotinaId: 'r2', itemId: 'n' }).rotinas, com.rotinas);
});

test('ideiasDoPainel: sem nada em aberto o bloco não aparece', () => {
  assert.equal(ideiasDoPainel([]), null);
  const feita = { id: 'a', listaId: LISTA_IDEIAS, titulo: 'a', feita: true, criadaEm: 1 };
  const comum = { id: 'b', listaId: 'l1', titulo: 'b', feita: false, criadaEm: 2 };
  assert.equal(ideiasDoPainel([feita, comum]), null);
});

test('ideiasDoPainel: as três mais recentes, o total em aberto e o rótulo do problema', () => {
  const t = (id, listaId, criadaEm, feita = false) => ({ id, listaId, titulo: id, feita, criadaEm });
  const todas = [
    t('a', LISTA_IDEIAS, 1),
    t('b', LISTA_IDEIAS, 5),
    t('c', LISTA_PROBLEMAS, 7),
    t('d', LISTA_IDEIAS, 3),
    t('e', LISTA_IDEIAS, 9, true),
    t('f', 'l1', 10),
  ];
  const r = ideiasDoPainel(todas);
  assert.equal(r.total, 4);
  assert.equal(r.lista, LISTA_IDEIAS);
  assert.deepEqual(
    r.linhas.map((l) => [l.tarefa.id, l.rotulo]),
    [
      ['c', 'Problema'],
      ['b', null],
      ['d', null],
    ],
  );
});

test('ideiasDoPainel: só com problemas, o título abre a lista dos problemas', () => {
  const r = ideiasDoPainel([{ id: 'p', listaId: LISTA_PROBLEMAS, titulo: 'p', feita: false, criadaEm: 1 }]);
  assert.equal(r.lista, LISTA_PROBLEMAS);
  assert.equal(r.total, 1);
});

test('o saneamento aceita as listas reservadas, e a junção das duas pontas dá uma lista só', () => {
  const aqui = capturar(app(), { id: 'ta', texto: 'daqui', agora: 1, lista: LISTA_IDEIAS });
  const la = capturar(app(), { id: 'tb', texto: 'de lá', agora: 2, lista: LISTA_IDEIAS });
  assert.deepEqual(sanear(aqui, contexto).estado.listas.at(-1), { id: LISTA_IDEIAS, nome: 'Ideias' });

  const copia = (estado, agora) => ({
    pedacos: pedacos(estado),
    carimbos: carimbar({}, new Map(), pedacos(estado), agora),
  });
  const juntos = mesclar(copia(aqui, 10), copia(la, 20));
  const final = sanear(remontar(juntos.pedacos, aqui), contexto).estado;
  assert.deepEqual(
    final.listas.filter((l) => l.id === LISTA_IDEIAS),
    [{ id: LISTA_IDEIAS, nome: 'Ideias' }],
  );
  assert.deepEqual(final.tarefas.map((t) => t.id).sort(), ['ta', 'tb']);
  assert.ok(final.tarefas.every((t) => t.listaId === LISTA_IDEIAS));
});
