// Aba Tarefas igual ao Google Tasks: o topo, as abas das listas, o cartão da lista, a folha
// "Nova tarefa", a tarefa aberta, o chip da data, as subtarefas recuadas, deslizar para concluir e
// arrastar para o lado para virar subtarefa.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

const tarefa = (id, listaId, titulo, extra = {}) => ({
  id,
  listaId,
  titulo,
  notas: '',
  prazo: null,
  estrela: false,
  feita: false,
  criadaEm: 1,
  feitaEm: null,
  ...extra,
});
const salvas = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas;
const fechada = (pagina) => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);

// Um dedo de verdade na tela (pela interface de depuração do Chrome), de um ponto a outro.
async function deslizar(pagina, de, para) {
  const cdp = await pagina.context().newCDPSession(pagina);
  const dedo = ([x, y]) => [{ x, y }];
  const meio = [(de[0] + para[0]) / 2, (de[1] + para[1]) / 2];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedo(de) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedo(meio) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedo(para) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

// Segura o meio da linha até ela soltar (classe arrastando), leva o dedo dx px para o lado e solta.
async function arrastarDeLado(pagina, linha, dx) {
  const caixa = await linha.locator('.tarefa-corpo').boundingBox();
  const x = caixa.x + caixa.width / 2;
  const y = caixa.y + caixa.height / 2;
  await pagina.mouse.move(x, y);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.move(x + dx, y, { steps: 8 });
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
}

// Data de hoje mais n dias, no fuso dos testes.
function dia(n = 0) {
  const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const data = new Date(`${hoje}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() + n);
  return data.toISOString().slice(0, 10);
}

test('tarefas igual ao Tasks: topo no centro, abas com sublinhado e contador, cartão com ordenar e mais opções', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'tarefas',
    listas: [
      { id: 'p', nome: 'Minhas tarefas' },
      { id: 'f', nome: 'Faculdade' },
      { id: 'c', nome: 'Contas' },
    ],
    listaAtiva: 'p',
    tarefas: [
      tarefa('1', 'p', 'Mover o modem'),
      tarefa('2', 'f', 'Prova'),
      tarefa('3', 'c', 'Luz'),
      tarefa('4', 'c', 'Água'),
      tarefa('5', 'c', 'Gás', { feita: true, feitaEm: 2 }),
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  await visivel(pagina.getByText('Mover o modem'));

  // "Tarefas" no centro da tela, no tamanho de barra (sem o título grande).
  const topo = await pagina.evaluate(() => {
    const titulo = document.getElementById('titulo');
    const caixa = titulo.getBoundingClientRect();
    const estilo = getComputedStyle(titulo);
    return {
      fonte: estilo.fontSize,
      alinhamento: estilo.textAlign,
      foraDoCentro: Math.abs(caixa.left + caixa.width / 2 - window.innerWidth / 2),
    };
  });
  assert.equal(topo.fonte, '22px');
  assert.equal(topo.alinhamento, 'center');
  assert.ok(topo.foraDoCentro <= 2, `o título está ${topo.foraDoCentro}px fora do centro`);

  // Abas: a estrela, as listas na ordem guardada e "Nova lista" no fim. A aberta fica marcada e
  // sem contador; as outras mostram as pendentes numa bolinha.
  const abas = await pagina
    .locator('.tasks-aba')
    .evaluateAll((todas) =>
      todas.map((aba) => [
        aba.getAttribute('aria-label') ?? aba.textContent.replace(/\d+$/, ''),
        aba.querySelector('.tasks-bolinha')?.textContent ?? null,
        aba.classList.contains('ativa'),
      ]),
    );
  assert.deepEqual(abas, [
    ['Com estrela', null, false],
    ['Minhas tarefas', null, true],
    ['Faculdade', '1', false],
    ['Contas', '2', false],
    ['Nova lista', null, false],
  ]);
  const sublinhado = await pagina.evaluate(
    () => getComputedStyle(document.querySelector('.tasks-aba.ativa .tasks-aba-nome'), '::after').height,
  );
  assert.equal(sublinhado, '3px');

  // O cartão da lista: o nome, ordenar e mais opções. Na lista padrão (a primeira), excluir a
  // lista fica desativado, com o motivo embaixo.
  await visivel(pagina.getByRole('heading', { name: 'Minhas tarefas' }));
  await botao(pagina, 'Mais opções').click();
  const opcoes = await pagina
    .locator('dialog[open] .tasks-opcao')
    .evaluateAll((todas) => todas.map((o) => [o.textContent, o.disabled]));
  assert.deepEqual(opcoes.slice(0, 3), [
    ['Renomear lista', false],
    ['Excluir listaNão é possível excluir a lista padrão', true],
    ['Excluir todas as tarefas concluídas', true],
  ]);
  await pagina.keyboard.press('Escape');
  await fechada(pagina);

  // Em outra lista, dá para excluir; com concluídas, dá para apagar as concluídas.
  await botao(pagina, 'Contas').click();
  await visivel(pagina.getByRole('heading', { name: 'Contas' }));
  await botao(pagina, 'Mais opções').click();
  assert.equal(await botao(pagina, 'Excluir lista').isDisabled(), false);
  assert.equal(await botao(pagina, 'Excluir todas as tarefas concluídas').isDisabled(), false);
  assert.deepEqual(erros, []);
});

test('nova tarefa como no Tasks: Salvar só com texto, Enter salva e fica aberta, estrela, detalhes e rascunho', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true });
  const titulo = pagina.getByLabel('Título');

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  // Abre com o cursor no título (o teclado sobe) e o Salvar desativado até ter texto.
  assert.equal(await pagina.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Título');
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), true);
  await titulo.fill('Comprar pão');
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), false);

  // Enter salva e deixa a folha aberta, vazia, para a próxima.
  await titulo.press('Enter');
  await visivel(pagina.locator('.tarefa-titulo', { hasText: 'Comprar pão' }));
  assert.equal(await titulo.inputValue(), '');
  assert.equal(await pagina.locator('dialog[open]').count(), 1);

  // A próxima, com estrela e detalhes; o Salvar salva e fecha.
  await titulo.fill('Ligar para o técnico');
  await botao(pagina, 'Adicionar estrela').click();
  assert.equal(await botao(pagina, 'Adicionar estrela').getAttribute('aria-pressed'), 'true');
  await botao(pagina, 'Adicionar detalhes').click();
  await pagina.getByLabel('Detalhes', { exact: true }).fill('Depois das 14h');
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  assert.deepEqual(
    (await salvas(pagina)).map((x) => [x.titulo, x.estrela, x.notas]),
    [
      ['Comprar pão', false, ''],
      ['Ligar para o técnico', true, 'Depois das 14h'],
    ],
  );
  // Os detalhes aparecem embaixo do título, numa linha.
  await visivel(pagina.locator('.tarefa-detalhes', { hasText: 'Depois das 14h' }));

  // Fechar com texto e sem salvar guarda o rascunho para a próxima vez.
  await botao(pagina, 'Nova tarefa').click();
  await titulo.fill('Ainda pensando');
  await pagina.keyboard.press('Escape');
  await fechada(pagina);
  assert.equal((await salvas(pagina)).length, 2);
  await botao(pagina, 'Nova tarefa').click();
  assert.equal(await titulo.inputValue(), 'Ainda pensando');
  assert.deepEqual(erros, []);
});

test('tarefa aberta como no Tasks: muda de lista pelo seletor azul, estrela, data, concluir e excluir sem perguntar', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'tarefas',
    listas: [
      { id: 'p', nome: 'Minhas tarefas' },
      { id: 'f', nome: 'Faculdade' },
    ],
    listaAtiva: 'p',
    tarefas: [tarefa('1', 'p', 'Mover o modem')],
  });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  const tela = pagina.locator('dialog[open]');
  const abrirTarefa = () => pagina.locator('.tarefa-corpo', { hasText: 'Mover o modem' }).click();

  await abrirTarefa();
  for (const rotulo of ['Adicionar data/hora', 'Adicionar subtarefas', 'Marcar como concluída']) {
    await visivel(botao(pagina, rotulo));
  }
  assert.equal(await pagina.getByLabel('Detalhes').getAttribute('placeholder'), 'Adicionar detalhes');

  // O seletor da lista move a tarefa.
  await botao(pagina, 'Lista: Minhas tarefas').click();
  await pagina.locator('dialog.tasks-opcoes').getByRole('button', { name: 'Faculdade' }).click();
  await visivel(botao(pagina, 'Lista: Faculdade'));
  assert.equal((await salvas(pagina))[0].listaId, 'f');

  // Estrela e data valem na hora.
  await tela.getByRole('button', { name: 'Adicionar estrela' }).click();
  await visivel(tela.getByRole('button', { name: 'Remover estrela' }));
  await botao(pagina, 'Adicionar data/hora').click();
  await botao(pagina, 'Amanhã').click();
  await botao(pagina, 'Concluído').click();
  await visivel(tela.getByRole('button', { name: 'Mudar data/hora' }).getByText('Amanhã'));
  const [salva] = await salvas(pagina);
  assert.deepEqual([salva.estrela, salva.prazo], [true, dia(1)]);

  // Voltar: a tarefa já está na outra lista.
  await botao(pagina, 'Voltar').click();
  await visivel(pagina.getByText('Nenhuma tarefa aqui'));
  await botao(pagina, 'Faculdade').click();
  await visivel(pagina.locator('.tarefa-data', { hasText: 'Amanhã' }));

  // Marcar como concluída fecha a tarefa; aberta de novo, o botão reabre.
  await abrirTarefa();
  await botao(pagina, 'Marcar como concluída').click();
  await fechada(pagina);
  await botao(pagina, 'Concluídas (1)').click();
  await abrirTarefa();
  await botao(pagina, 'Marcar como não concluída').click();
  await fechada(pagina);
  assert.equal((await salvas(pagina))[0].feita, false);

  // Excluir pelo menu da tarefa: sem pergunta, com o Desfazer no aviso.
  await abrirTarefa();
  await tela.getByRole('button', { name: 'Mais opções' }).click();
  await botao(pagina, 'Excluir').click();
  await visivel(pagina.getByText('Tarefa excluída'));
  assert.deepEqual(await salvas(pagina), []);
  assert.deepEqual(erros, []);
});

test('linha como no Tasks: chip da data, vermelho na atrasada; detalhes numa linha; subtarefas recuadas', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'tarefas',
    listas: [{ id: 'p', nome: 'Minhas tarefas' }],
    listaAtiva: 'p',
    ordemTarefas: 'manual',
    tarefas: [
      tarefa('1', 'p', 'Devolver o livro', { prazo: dia(-1) }),
      tarefa('2', 'p', 'Reunião', { prazo: dia(0), hora: '19:30', notas: 'Sala 3\nLevar o notebook' }),
      tarefa('3', 'p', 'Viagem', {
        subtarefas: [
          { id: 's1', titulo: 'Passagem', feita: false },
          { id: 's2', titulo: 'Hotel', feita: true },
        ],
      }),
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  const linha = (titulo) => pagina.locator('.tasks li.tarefa', { hasText: titulo });

  await visivel(linha('Devolver o livro'));
  assert.equal(await linha('Devolver o livro').locator('.tarefa-data.atrasada').textContent(), 'Ontem');
  assert.equal(await linha('Reunião').locator('.tarefa-data').textContent(), 'Hoje, 19:30');
  assert.equal(await linha('Reunião').locator('.tarefa-data.atrasada').count(), 0);
  // Só a primeira linha dos detalhes, sem quebrar.
  const detalhes = linha('Reunião').locator('.tarefa-detalhes');
  assert.equal(await detalhes.textContent(), 'Sala 3');
  assert.equal(await detalhes.evaluate((el) => getComputedStyle(el).whiteSpace), 'nowrap');

  // A subtarefa por fazer aparece recuada sob a mãe, sem estrela; a feita não aparece.
  const sub = pagina.locator('.tasks li.subtarefa');
  assert.deepEqual(await sub.locator('.tarefa-titulo').allTextContents(), ['Passagem']);
  const recuo = await pagina.evaluate(() => {
    const check = (seletor) =>
      document.querySelector(`${seletor} .tarefa-check`).getBoundingClientRect().left;
    return check('li.subtarefa') - check('li.tarefa[data-id="3"]');
  });
  assert.ok(recuo >= 32, `subtarefa recuada ${recuo}px`);
  assert.equal(await sub.locator('.tarefa-estrela').count(), 0);
  // Tocar na subtarefa abre a tarefa mãe.
  await sub.locator('.tarefa-corpo').click();
  assert.equal(await pagina.getByLabel('Título').inputValue(), 'Viagem');
  assert.deepEqual(erros, []);
});

test('deslizar a linha para a direita conclui, como no Tasks, sem trocar de aba; deslize curto volta', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'tarefas',
    listas: [{ id: 'p', nome: 'Minhas tarefas' }],
    listaAtiva: 'p',
    tarefas: [tarefa('1', 'p', 'Prova'), tarefa('2', 'p', 'Trabalho')],
  });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  const caixa = await pagina.locator('.tasks li.tarefa', { hasText: 'Prova' }).boundingBox();
  const y = caixa.y + caixa.height / 2;

  // Pouco para o lado: a linha volta e nada muda (e a aba não troca, mesmo com o dedo rápido).
  await deslizar(pagina, [caixa.x + 100, y], [caixa.x + 160, y]);
  await pagina.waitForFunction(() => !document.querySelector('.deslizando'), null, ESPERA);
  assert.equal(await pagina.title(), 'Tarefas - Foco');
  assert.deepEqual(
    (await salvas(pagina)).map((x) => x.feita),
    [false, false],
  );

  // Até o fim: conclui.
  await deslizar(pagina, [caixa.x + 40, y], [caixa.x + caixa.width - 20, y]);
  await visivel(botao(pagina, 'Concluídas (1)'));
  assert.equal(await pagina.title(), 'Tarefas - Foco');
  assert.deepEqual(
    (await salvas(pagina)).map((x) => [x.titulo, x.feita]),
    [
      ['Prova', true],
      ['Trabalho', false],
    ],
  );
  await visivel(pagina.getByText('Tarefa concluída'));
  assert.deepEqual(erros, []);
});

test('arrastar para a direita vira subtarefa da tarefa de cima; para a esquerda volta a ser tarefa', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'tarefas',
    listas: [{ id: 'p', nome: 'Minhas tarefas' }],
    listaAtiva: 'p',
    ordemTarefas: 'manual',
    tarefas: [
      tarefa('a', 'p', 'Viagem'),
      tarefa('b', 'p', 'Comprar passagem'),
      tarefa('c', 'p', 'Renovar o passaporte', { prazo: '2030-01-10' }),
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const linha = (titulo) => pagina.locator('.tasks li.tarefa', { hasText: titulo });
  const resumo = async () => (await salvas(pagina)).map((x) => [x.titulo, x.subtarefas.map((s) => s.titulo)]);

  await arrastarDeLado(pagina, linha('Comprar passagem'), 60);
  await visivel(pagina.locator('li.subtarefa', { hasText: 'Comprar passagem' }));
  assert.deepEqual(await resumo(), [
    ['Viagem', ['Comprar passagem']],
    ['Renovar o passaporte', []],
  ]);

  // Tarefa com data não cabe numa subtarefa: fica tarefa, e o aviso diz por quê.
  await arrastarDeLado(pagina, linha('Renovar o passaporte'), 60);
  await visivel(pagina.getByText('Só vira subtarefa a tarefa sem data, detalhes, estrela e subtarefas.'));
  assert.equal((await resumo()).length, 2);

  // A subtarefa arrastada para a esquerda volta a ser tarefa, logo depois da mãe.
  await arrastarDeLado(pagina, pagina.locator('li.subtarefa', { hasText: 'Comprar passagem' }), -60);
  await pagina.waitForFunction(() => !document.querySelector('li.subtarefa'), null, ESPERA);
  assert.deepEqual(await resumo(), [
    ['Viagem', []],
    ['Comprar passagem', []],
    ['Renovar o passaporte', []],
  ]);
  assert.deepEqual(erros, []);
});
