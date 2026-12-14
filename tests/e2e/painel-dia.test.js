// Painel como painel do dia, na tela do celular (501 px) e com toque de verdade: marcar item da
// rotina, marcar hábito, o valor do hábito numérico, concluir tarefa e desfazer, bloco vazio que
// não aparece, título que abre a aba, segurar o bloco, a folha de onde vem cada barra e a rolagem
// que não pula ao marcar.
// O relógio fica na sexta, 13/11/2026, às 07:10.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

const DIA = '2026-11-13';
const SEGURAR_MS = 800; // passa dos 550 ms do app

const item = (id, texto, hora = null) => ({ id, tipo: 'item', texto, hora, habitoId: null });
const tarefa = (id, titulo, prazo, extra = {}) => ({
  id,
  listaId: 'l',
  titulo,
  notas: '',
  prazo,
  hora: null,
  estrela: false,
  feita: false,
  criadaEm: Number(id.slice(1)),
  feitaEm: null,
  ...extra,
});

const semear = (extra = {}) =>
  JSON.stringify({
    versao: 11,
    aba: 'painel',
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          item('i1', 'Levantar', '06:30'),
          item('i2', 'Café', '07:00'),
          item('i3', 'Mochila'),
          item('i4', 'Sair', '08:00'),
        ],
      },
    ],
    habitos: [
      { id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao' },
      { id: 'h2', nome: 'Passos', cor: 'verde', tipo: 'numero', unidade: 'passos', meta: 1000 },
      { id: 'h3', nome: 'Água', cor: 'ciano', tipo: 'simnao' },
    ],
    registros: {
      h1: { '2026-11-12': 'feito', '2026-11-11': 'feito', '2026-11-10': 'feito' },
      h3: { [DIA]: 'feito' },
    },
    listas: [{ id: 'l', nome: 'Faculdade' }],
    tarefas: [
      tarefa('t1', 'Entregar o relatório', '2026-11-10'),
      tarefa('t2', 'Prova', DIA, { hora: '19:30' }),
      tarefa('t3', 'Ligar para o banco', '2026-11-14'),
    ],
    ...extra,
  });

const comRelogio =
  (quando = `${DIA}T07:10:00-03:00`) =>
  (contexto) =>
    contexto.clock.install({ time: new Date(quando) });

// O plugin de notificações de mentira: sem ele o app não tem avisos para mostrar.
const comRelogioELembretes = async (contexto) => {
  await comRelogio()(contexto);
  await contexto.addInitScript(() => {
    window.Capacitor = {
      Plugins: {
        LocalNotifications: {
          registerActionTypes: () => Promise.resolve(),
          addListener: () => Promise.resolve({ remove: () => Promise.resolve() }),
          checkPermissions: () => Promise.resolve({ display: 'granted' }),
          requestPermissions: () => Promise.resolve({ display: 'granted' }),
          getPending: () => Promise.resolve({ notifications: [] }),
          cancel: () => Promise.resolve(),
          schedule: ({ notifications }) =>
            Promise.resolve({ notifications: notifications.map(({ id }) => ({ id })) }),
        },
      },
    };
  });
};

// Um dedo na tela, no centro do elemento (interface de depuração do Chrome).
async function dedoNo(pagina, alvo) {
  const caixa = await alvo.boundingBox();
  const x = caixa.x + caixa.width / 2;
  const y = caixa.y + caixa.height / 2;
  const cdp = await pagina.context().newCDPSession(pagina);
  const evento = (type) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  return {
    async toque() {
      await evento('touchStart');
      await evento('touchEnd');
    },
    async segurar() {
      await evento('touchStart');
      await pagina.waitForTimeout(SEGURAR_MS);
      await evento('touchEnd');
    },
    fechar: () => cdp.detach(),
  };
}

// Um toque curto no centro do elemento.
async function tocar(pagina, alvo) {
  const dedo = await dedoNo(pagina, alvo);
  await dedo.toque();
  await dedo.fechar();
}

const salvo = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));
const bloco = (pagina, chave) => pagina.locator(`[data-bloco="${chave}"]`);
const titulo = (pagina) => pagina.title();
const naAba = (pagina, esperado) =>
  pagina.waitForFunction((valor) => document.title === valor, esperado, ESPERA);

test('marcar um item da rotina no Painel grava como na aba Rotinas e a lista não pula', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  // 07:10: o item das 07:00 é o de agora e vem em destaque; os seguintes ficam menores.
  const agora = pagina.locator('.painel-agora');
  await visivel(agora);
  assert.match(await agora.textContent(), /Café/);
  await visivel(bloco(pagina, 'rotina').locator('.painel-titulo', { hasText: '0 de 4' }));

  const contador = (texto) =>
    pagina.waitForFunction(
      (esperado) =>
        document
          .querySelector('[data-bloco="rotina"] .painel-titulo small')
          ?.textContent.startsWith(esperado),
      texto,
      ESPERA,
    );

  // O item de agora fica na tela depois de marcado, para o segundo toque desmarcar.
  const dedo = await dedoNo(pagina, agora);
  await dedo.toque();
  await contador('1 de 4');
  assert.deepEqual((await salvo(pagina)).marcasRotina.porRotina.r, ['i2']);
  assert.equal(await pagina.getByRole('checkbox', { name: /Café/ }).getAttribute('aria-checked'), 'true');
  await dedo.toque();
  await contador('0 de 4');
  assert.deepEqual((await salvo(pagina)).marcasRotina.porRotina.r ?? [], []);

  // Um item dos seguintes some da lista ao marcar; o botão de desfazer devolve.
  await dedoNo(pagina, pagina.getByRole('checkbox', { name: /Mochila/ })).then((d) => d.toque());
  await contador('1 de 4');
  assert.equal(await pagina.getByRole('checkbox', { name: /Mochila/ }).count(), 0);
  assert.deepEqual((await salvo(pagina)).marcasRotina.porRotina.r, ['i3']);
  await botao(pagina, 'Desfazer a última marca').click();
  await contador('0 de 4');
  await visivel(pagina.getByRole('checkbox', { name: /Mochila/ }));
  await dedo.fechar();
  assert.deepEqual(erros, []);
});

test('rotina toda feita vira uma linha só', async (t) => {
  const feita = semear({ marcasRotina: { data: DIA, porRotina: { r: ['i1', 'i2', 'i3', 'i4'] } } });
  const { pagina, erros } = await abrir(t, { salvo: feita, celular: true, preparar: comRelogio() });

  await visivel(bloco(pagina, 'rotina').locator('.painel-titulo', { hasText: 'Rotina feita' }));
  assert.equal(await bloco(pagina, 'rotina').locator('.rotina-item').count(), 0);
  assert.deepEqual(erros, []);
});

test('marcar um hábito no Painel: o contador anda, a linha sai e o dado é o da aba Hábitos', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  const habitos = bloco(pagina, 'habitos');
  await visivel(habitos.locator('.painel-titulo', { hasText: '1 de 3' }));
  assert.deepEqual(await habitos.locator('.painel-habito-nome span').allTextContents(), [
    'Leitura',
    'Passos',
  ]);
  // A sequência que acaba hoje se o hábito ficar em branco aparece discreta, na linha dele.
  assert.match(await habitos.locator('.painel-habito').first().textContent(), /3 dias/);
  assert.equal(await habitos.locator('.painel-habito').nth(1).locator('.painel-risco').count(), 0);

  const dedo = await dedoNo(pagina, botao(pagina, 'Leitura, hoje: não feito'));
  await dedo.toque();
  await pagina.waitForFunction(
    () => document.querySelector('[data-bloco="habitos"] .painel-titulo small')?.textContent === '2 de 3',
    null,
    ESPERA,
  );
  assert.equal((await salvo(pagina)).registros.h1[DIA], 'feito');
  await pagina.waitForFunction(
    () => document.querySelectorAll('[data-bloco="habitos"] .painel-habito').length === 1,
    null,
    ESPERA,
  );
  assert.deepEqual(await habitos.locator('.painel-habito-nome span').allTextContents(), ['Passos']);
  await dedo.fechar();
  assert.deepEqual(erros, []);
});

test('segurar a célula do hábito abre a folha do dia e não leva à aba', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  const dedo = await dedoNo(pagina, botao(pagina, 'Leitura, hoje: não feito'));
  await dedo.segurar();
  await visivel(pagina.locator('dialog[open]'));
  assert.equal(await titulo(pagina), 'Painel - Foco');
  assert.equal((await salvo(pagina)).registros.h1?.[DIA], undefined);
  await dedo.fechar();
  assert.deepEqual(erros, []);
});

test('tocar no hábito numérico abre a janela do dia, com o valor e a nota, e não leva à aba', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  await tocar(pagina, botao(pagina, 'Passos, hoje: 0 passos'));
  await visivel(pagina.getByRole('dialog', { name: 'Passos (hoje)' }));
  await pagina.getByLabel('Nota do dia').fill('Caminhada no parque');
  await pagina.getByLabel('Quantidade (passos)').fill('1200');
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(() => !document.querySelector('dialog[open]'), null, ESPERA);

  const dados = await salvo(pagina);
  assert.equal(dados.registros.h2[DIA], 1200);
  assert.equal(dados.notasHabito.h2[DIA], 'Caminhada no parque');
  assert.equal(await titulo(pagina), 'Painel - Foco');
  assert.deepEqual(erros, []);
});

test('concluir uma tarefa no Painel e desfazer', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  const tarefas = bloco(pagina, 'tarefas');
  // Atrasada primeiro, com a data; depois as de hoje; e a última linha, discreta, as de amanhã.
  assert.deepEqual(await tarefas.locator('.tarefa-titulo').allTextContents(), [
    'Entregar o relatório',
    'Prova',
  ]);
  assert.equal(await tarefas.locator('.tarefa-sub.atrasada').textContent(), 'ter., 10 de nov.');
  assert.equal(await tarefas.locator('.painel-amanha').textContent(), 'Amanhã: 1');

  const dedo = await dedoNo(pagina, pagina.getByRole('checkbox', { name: 'Concluir: Prova' }));
  await dedo.toque();
  await pagina.waitForFunction(
    () => document.querySelectorAll('[data-bloco="tarefas"] .tarefa').length === 1,
    null,
    ESPERA,
  );
  assert.equal((await salvo(pagina)).tarefas.find((x) => x.id === 't2').feita, true);

  await botao(pagina, 'Desfazer').click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('[data-bloco="tarefas"] .tarefa').length === 2,
    null,
    ESPERA,
  );
  assert.equal((await salvo(pagina)).tarefas.find((x) => x.id === 't2').feita, false);
  await dedo.fechar();
  assert.deepEqual(erros, []);
});

test('tocar no texto da tarefa abre a tarefa, como na aba Tarefas', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  await bloco(pagina, 'tarefas').getByText('Prova').click();
  await visivel(pagina.getByRole('textbox', { name: 'Título' }));
  assert.equal(await pagina.getByRole('textbox', { name: 'Título' }).inputValue(), 'Prova');
  assert.deepEqual(erros, []);
});

test('bloco sem nada não aparece: sem tarefa, sem hábito faltando e sem agenda', async (t) => {
  const quase = semear({
    tarefas: [],
    registros: { h1: { [DIA]: 'feito' }, h2: { [DIA]: 1000 }, h3: { [DIA]: 'feito' } },
  });
  const { pagina, erros } = await abrir(t, { salvo: quase, celular: true, preparar: comRelogio() });

  await visivel(bloco(pagina, 'rotina'));
  for (const chave of ['tarefas', 'habitos', 'agenda', 'aviso'])
    assert.equal(await bloco(pagina, chave).count(), 0, chave);
  // Só elementos na tela, nunca a palavra "null" nem texto de ajuda.
  const limpo = await pagina.evaluate(() => {
    const conteudo = document.querySelector('#conteudo');
    return (
      [...conteudo.childNodes].every((no) => no.nodeType === 1) && !conteudo.textContent.includes('null')
    );
  });
  assert.equal(limpo, true);
  assert.deepEqual(erros, []);
});

test('dia sem nada: só a data no alto e o bloco do alarme, sem barras e sem texto de ajuda', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo: JSON.stringify({ versao: 11, aba: 'painel' }),
    celular: true,
    preparar: comRelogio(),
  });

  await visivel(pagina.locator('.painel-data'));
  // O bloco do alarme está sempre lá (sem alarme, diz isso e abre a tela); nenhum outro aparece.
  assert.deepEqual(
    await pagina.locator('.painel-bloco').evaluateAll((el) => el.map((e) => e.dataset.bloco)),
    ['alarme'],
  );
  assert.deepEqual(erros, []);
});

test('o título do bloco abre a aba; segurar o bloco faz o mesmo', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  await tocar(pagina, bloco(pagina, 'tarefas').locator('.painel-titulo'));
  await naAba(pagina, 'Tarefas - Foco');
  await botao(pagina, 'Painel').click();
  await naAba(pagina, 'Painel - Foco');

  await tocar(pagina, bloco(pagina, 'habitos').locator('.painel-titulo'));
  await naAba(pagina, 'Hábitos - Foco');
  await botao(pagina, 'Painel').click();
  await naAba(pagina, 'Painel - Foco');

  await tocar(pagina, bloco(pagina, 'rotina').locator('.painel-titulo'));
  await naAba(pagina, 'Rotinas - Foco');
  await botao(pagina, 'Painel').click();
  await naAba(pagina, 'Painel - Foco');

  // Segurar uma área sem controle no bloco das tarefas (o "Amanhã: 1") leva à aba.
  const dedo = await dedoNo(pagina, bloco(pagina, 'tarefas').locator('.painel-amanha'));
  await dedo.segurar();
  await naAba(pagina, 'Tarefas - Foco');
  await dedo.fechar();
  assert.deepEqual(erros, []);
});

test('a data abre o calendário do mês', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  await tocar(pagina, pagina.locator('.painel-data'));
  await visivel(pagina.locator('dialog[open]'));
  assert.deepEqual(erros, []);
});

test('as três barras: número, folha com de onde vem e sem hábito a barra mostra traço', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true, preparar: comRelogio() });

  const barras = bloco(pagina, 'barras').locator('.painel-barra');
  assert.deepEqual(await barras.locator('.painel-barra-nome').allTextContents(), [
    'Disciplina',
    'Execução',
    'Entrega',
  ]);
  assert.deepEqual(await barras.locator('b').allTextContents(), ['1/3', '0/4', '0/2']);

  await tocar(pagina, barras.nth(2));
  const folha = pagina.locator('dialog[open]');
  await visivel(folha);
  assert.equal(await folha.locator('.painel-parcelas li').count(), 2);
  assert.match(await folha.textContent(), /Tarefas concluídas hoje/);
  assert.deepEqual(erros, []);
});

test('o próximo aviso aparece com hora, título e origem; sem o plugin o bloco não existe', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo: semear(),
    celular: true,
    preparar: comRelogioELembretes,
  });

  const aviso = bloco(pagina, 'aviso');
  await visivel(aviso);
  assert.match(await aviso.textContent(), /19:30/);
  assert.match(await aviso.textContent(), /Prova/);
  assert.match(await aviso.textContent(), /Tarefa/);
  assert.deepEqual(erros, []);
});

test('o próximo aviso é o de hoje à noite, não o lembrete de amanhã cedo que vem antes na lista', async (t) => {
  // O plano lista os avisos das tarefas e depois os do dia: o de amanhã 09:00 vem primeiro.
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ tarefas: [tarefa('t1', 'Ligar para o banco', '2026-11-14')] }),
    celular: true,
    preparar: comRelogioELembretes,
  });

  const linha = bloco(pagina, 'aviso').locator('.painel-aviso-linha');
  await visivel(linha);
  assert.equal(await linha.locator('b').textContent(), '22:00');
  assert.equal(await linha.locator('span').textContent(), 'Revisão do dia');
  assert.equal(await linha.locator('small').textContent(), 'Revisão do dia');
  assert.deepEqual(erros, []);
});

test('marcar no Painel mantém a rolagem onde está', async (t) => {
  // Muita tarefa para a tela rolar; o item da rotina fica no alto e o último hábito no fim.
  const muitas = Array.from({ length: 8 }, (_, i) => tarefa(`t${i + 10}`, `Tarefa ${i + 1}`, DIA));
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ tarefas: muitas }),
    celular: true,
    preparar: comRelogio(),
  });

  const conteudo = pagina.locator('#conteudo');
  await visivel(bloco(pagina, 'tarefas'));
  await conteudo.evaluate((el) => {
    el.scrollTop = 60;
  });
  const antes = await conteudo.evaluate((el) => el.scrollTop);
  assert.ok(antes > 0, 'a tela rola');

  await tocar(pagina, pagina.getByRole('checkbox', { name: 'Concluir: Tarefa 1' }));
  await pagina.waitForFunction(
    () => document.querySelectorAll('[data-bloco="tarefas"] .tarefa').length === 7,
    null,
    ESPERA,
  );
  const depois = await conteudo.evaluate((el) => el.scrollTop);
  assert.equal(depois, antes);
  assert.deepEqual(erros, []);
});
