// Ideia e problema: anotar pelo "+" do Painel, ver no bloco Ideias, e daí virar tarefa, hábito e
// item de rotina, com o Desfazer em cada passo. Na tela do celular (501 px).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

const semear = (extra = {}) =>
  JSON.stringify({
    versao: 11,
    aba: 'painel',
    rotinas: [
      {
        id: 'r1',
        nome: 'Manhã',
        itens: [{ id: 'i1', tipo: 'item', texto: 'Café', hora: null, habitoId: null }],
      },
    ],
    listas: [{ id: 'l', nome: 'Faculdade' }],
    tarefas: [],
    ...extra,
  });

const salvo = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));
const fechada = (pagina) => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
const bloco = (pagina, chave) => pagina.locator(`[data-bloco="${chave}"]`);
const aviso = (pagina) => pagina.locator('.aviso');
// O botão de três pontos da tela aberta (a da tarefa ou a do hábito), não o da aba por baixo.
const maisOpcoes = (pagina, tela) =>
  pagina.getByRole('dialog', { name: tela }).getByRole('button', { name: 'Mais opções' }).click();

// O alvo está visível e é o que se vê no centro dele: o aviso de baixo fica no corpo da página,
// atrás de qualquer folha aberta, e "visível" não olha o que está por cima. Repete até o limite.
async function porCima(alvo) {
  await visivel(alvo);
  const limite = Date.now() + ESPERA.timeout;
  // evaluateAll não espera o elemento: se o aviso some antes de aparecer por cima, a conferência
  // reprova no limite em vez de ficar presa na espera do localizador.
  const estaPorCima = async () =>
    (
      await alvo.evaluateAll((els) =>
        els.map((el) => {
          const caixa = el.getBoundingClientRect();
          const topo = document.elementFromPoint(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
          return topo === el || el.contains(topo);
        }),
      )
    ).includes(true);
  while (!(await estaPorCima())) {
    assert.ok(Date.now() < limite, 'outra camada cobre o aviso');
    await alvo.page().waitForTimeout(50);
  }
}

// Tira da página o aviso que sobrou do passo anterior (ele dura alguns segundos), para a
// conferência seguinte não passar por ele.
const semAviso = (pagina) =>
  aviso(pagina).evaluateAll((els) => {
    for (const el of els) el.remove();
  });

// Espera o armazenamento refletir o passo (o Salvar e o Desfazer gravam depois do clique).
async function esperarSalvo(pagina, teste) {
  const limite = Date.now() + ESPERA.timeout;
  while (!teste(await salvo(pagina))) {
    assert.ok(Date.now() < limite, 'o armazenamento não chegou ao estado esperado');
    await pagina.waitForTimeout(50);
  }
}

async function anotar(pagina, tipo, texto, detalhe = null) {
  await pagina.getByRole('radio', { name: tipo, exact: true }).click();
  await pagina.getByLabel('Texto').fill(texto);
  if (detalhe) {
    await botao(pagina, tipo === 'Problema' ? 'Adicionar solução' : 'Adicionar detalhes').click();
    await pagina.getByRole('textbox', { name: tipo === 'Problema' ? 'Solução' : 'Detalhes' }).fill(detalhe);
  }
}

test('o + do Painel anota ideia e problema; o bloco Ideias mostra; as duas listas aparecem na aba Tarefas', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  await botao(pagina, 'Nova tarefa').click();
  // Três escolhas no alto; Tarefa é a que vem marcada, com data e estrela como sempre.
  const tipos = pagina.getByRole('radiogroup', { name: 'Tipo' });
  await visivel(tipos);
  assert.deepEqual(await tipos.getByRole('radio').allTextContents(), ['Tarefa', 'Ideia', 'Problema']);
  await visivel(pagina.getByRole('radio', { name: 'Tarefa', exact: true, checked: true }));
  await visivel(botao(pagina, 'Definir data/hora'));
  await visivel(botao(pagina, 'Adicionar estrela'));

  // Ideia: só o texto e os detalhes. Enter grava e deixa a folha aberta, ainda em Ideia.
  await pagina.getByRole('radio', { name: 'Ideia', exact: true }).click();
  await visivel(pagina.getByPlaceholder('Nova ideia'));
  await pagina.getByLabel('Texto').fill('Cartão de visita com QR');
  await botao(pagina, 'Adicionar detalhes').click();
  await pagina.getByRole('textbox', { name: 'Detalhes' }).fill('Frente e verso');
  assert.equal(await botao(pagina, 'Definir data/hora').count(), 0);
  assert.equal(await botao(pagina, 'Adicionar estrela').count(), 0);
  await pagina.getByLabel('Texto').press('Enter');
  await esperarSalvo(pagina, (e) => e.tarefas.length === 1);
  assert.equal(await pagina.getByLabel('Texto').inputValue(), '');
  await visivel(pagina.getByRole('radio', { name: 'Ideia', exact: true, checked: true }));

  // Problema: os detalhes são a solução. Salvar grava e fecha.
  await anotar(pagina, 'Problema', 'Alarme não toca no domingo', 'Conferir a repetição');
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);

  const dados = await salvo(pagina);
  assert.deepEqual(dados.listas, [
    { id: 'l', nome: 'Faculdade' },
    { id: 'ideias', nome: 'Ideias' },
    { id: 'problemas', nome: 'Problemas' },
  ]);
  const resumo = dados.tarefas.map((x) => [x.listaId, x.titulo, x.notas, x.prazo, x.estrela, x.feita]);
  assert.deepEqual(resumo, [
    ['ideias', 'Cartão de visita com QR', 'Frente e verso', null, false, false],
    ['problemas', 'Alarme não toca no domingo', 'Conferir a repetição', null, false, false],
  ]);

  // No Painel: o total no título e, das duas, a mais recente primeiro; só o problema leva rótulo.
  const ideias = bloco(pagina, 'ideias');
  await visivel(ideias.locator('.painel-titulo', { hasText: 'Ideias2' }));
  assert.deepEqual(await ideias.locator('li').allInnerTexts(), [
    'Problema\nAlarme não toca no domingo',
    'Cartão de visita com QR',
  ]);

  // O título abre a lista na aba Tarefas; as duas listas são listas normais.
  await ideias.locator('.painel-titulo').click();
  await visivel(pagina.locator('.tasks-aba.ativa', { hasText: 'Ideias' }));
  await visivel(pagina.getByText('Cartão de visita com QR'));
  await visivel(pagina.locator('.tasks-aba', { hasText: 'Problemas' }));
  assert.deepEqual(erros, []);
});

test('ideia vira tarefa, hábito e item de rotina, e cada passo se desfaz', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  await botao(pagina, 'Nova tarefa').click();
  await anotar(pagina, 'Ideia', 'Beber água ao acordar');
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  const id = (await salvo(pagina)).tarefas[0].id;
  const tarefa = async () => (await salvo(pagina)).tarefas.find((x) => x.id === id);
  const listaDe = (lista) => esperarSalvo(pagina, (e) => e.tarefas[0].listaId === lista);

  // Virar tarefa: a mesma tarefa passa para a lista comum. Desfazer devolve para a Ideias.
  await bloco(pagina, 'ideias').getByRole('button', { name: 'Beber água ao acordar' }).click();
  await visivel(pagina.locator('dialog[open].tarefa-tela'));
  await botao(pagina, 'Virar tarefa').click();
  await fechada(pagina);
  await visivel(aviso(pagina).filter({ hasText: 'Virou tarefa' }));
  await listaDe('l');
  assert.equal(await bloco(pagina, 'ideias').count(), 0, 'sem ideia em aberto o bloco some');
  await botao(pagina, 'Desfazer').click();
  await listaDe('ideias');
  await visivel(bloco(pagina, 'ideias'));

  // De novo, sem desfazer; agora é uma tarefa comum e o botão não aparece mais.
  await bloco(pagina, 'ideias').getByRole('button', { name: 'Beber água ao acordar' }).click();
  await botao(pagina, 'Virar tarefa').click();
  await fechada(pagina);
  await listaDe('l');
  await botao(pagina, 'Tarefas').click();
  await pagina.getByText('Beber água ao acordar').click();
  await visivel(pagina.locator('dialog[open].tarefa-tela'));
  assert.equal(await botao(pagina, 'Virar tarefa').isVisible(), false);

  // Virar hábito: nasce o hábito diário com o nome da tarefa e a tarefa é concluída.
  await maisOpcoes(pagina, 'Tarefa');
  await botao(pagina, 'Virar hábito').click();
  await fechada(pagina);
  await visivel(aviso(pagina).filter({ hasText: 'Virou hábito' }));
  const comHabito = await salvo(pagina);
  assert.deepEqual(
    comHabito.habitos.map((x) => [x.nome, x.tipo, x.diasDaSemana.length, x.arquivado]),
    [['Beber água ao acordar', 'simnao', 7, false]],
  );
  assert.equal((await tarefa()).feita, true);
  await botao(pagina, 'Desfazer').click();
  await esperarSalvo(pagina, (e) => e.habitos.length === 0 && e.tarefas[0].feita === false);

  await pagina.getByText('Beber água ao acordar').click();
  await maisOpcoes(pagina, 'Tarefa');
  await botao(pagina, 'Virar hábito').click();
  await fechada(pagina);
  await esperarSalvo(pagina, (e) => e.habitos.length === 1 && e.tarefas[0].feita === true);

  // Pôr na rotina: com uma rotina só, vai direto; o item fica ligado ao hábito.
  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Beber água ao acordar').click();
  await visivel(pagina.locator('dialog[open].tela-cheia'));
  await maisOpcoes(pagina, 'Beber água ao acordar');
  await pagina.getByRole('menuitem', { name: 'Pôr na rotina' }).click();
  await fechada(pagina);
  await visivel(aviso(pagina).filter({ hasText: 'Posto na rotina' }));
  const naRotina = await salvo(pagina);
  assert.deepEqual(
    naRotina.rotinas[0].itens.map((x) => [x.texto, x.habitoId === naRotina.habitos[0].id]),
    [
      ['Café', false],
      ['Beber água ao acordar', true],
    ],
  );
  assert.equal(naRotina.habitos.length, 1, 'o hábito continua existindo');
  await botao(pagina, 'Desfazer').click();
  await esperarSalvo(pagina, (e) => e.rotinas[0].itens.length === 1 && e.habitos.length === 1);
  assert.deepEqual(erros, []);
});

test('com duas rotinas, Pôr na rotina pergunta qual; fechar a pergunta não muda nada', async (t) => {
  const habito = { id: 'h', nome: 'Alongar', cor: 'azul', tipo: 'simnao' };
  const rotinas = [
    { id: 'r1', nome: 'Manhã', itens: [] },
    { id: 'r2', nome: 'Noite', itens: [] },
  ];
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ aba: 'habitos', habitos: [habito], rotinas }),
    celular: true,
  });

  const noMenu = async () => {
    await maisOpcoes(pagina, 'Alongar');
    await pagina.getByRole('menuitem', { name: 'Pôr na rotina' }).click();
  };
  await botao(pagina, 'Alongar').click();
  await noMenu();
  await visivel(pagina.getByRole('button', { name: 'Noite', exact: true }));
  await pagina.keyboard.press('Escape');
  await visivel(pagina.getByRole('dialog', { name: 'Alongar' }));
  assert.deepEqual(
    (await salvo(pagina)).rotinas.map((r) => r.itens.length),
    [0, 0],
  );

  await noMenu();
  await pagina.getByRole('button', { name: 'Noite', exact: true }).click();
  await fechada(pagina);
  await esperarSalvo(pagina, (e) => e.rotinas[0].itens.length === 0 && e.rotinas[1].itens.length === 1);
  assert.deepEqual(erros, []);
});

test('sem rotina, o menu do hábito não oferece Pôr na rotina', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ aba: 'habitos', rotinas: [], habitos: [{ id: 'h', nome: 'Alongar', cor: 'azul' }] }),
    celular: true,
  });
  await botao(pagina, 'Alongar').click();
  await maisOpcoes(pagina, 'Alongar');
  await visivel(pagina.getByRole('menuitem', { name: 'Excluir' }));
  assert.equal(await pagina.getByRole('menuitem', { name: 'Pôr na rotina' }).count(), 0);
  assert.deepEqual(erros, []);
});

test('tarefa comum nasce na lista padrão fora da aba Tarefas e na lista aberta dentro dela', async (t) => {
  const listas = [
    { id: 'ideias', nome: 'Ideias' },
    { id: 'l', nome: 'Faculdade' },
  ];
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ listas, listaAtiva: 'ideias' }),
    celular: true,
  });

  // Painel: a Ideias está aberta na aba Tarefas, mas a tarefa comum vai para a primeira comum.
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Pagar a conta');
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  await esperarSalvo(pagina, (e) => e.tarefas.length === 1 && e.tarefas[0].listaId === 'l');

  // Aba Tarefas: sem as três escolhas, e a tarefa nasce na lista aberta, mesmo a reservada.
  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await visivel(pagina.getByLabel('Título'));
  assert.equal(await pagina.getByRole('radiogroup').count(), 0);
  await pagina.getByLabel('Título').fill('Anotada na lista aberta');
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  await esperarSalvo(pagina, (e) => e.tarefas.length === 2 && e.tarefas.some((x) => x.listaId === 'ideias'));
  assert.deepEqual(erros, []);
});

test('sem lista comum nada é criado, a folha fecha, o aviso fica por cima e o texto volta', async (t) => {
  const ideia = { id: 't1', listaId: 'ideias', titulo: 'Ideia solta', criadaEm: 1 };
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ listas: [{ id: 'ideias', nome: 'Ideias' }], tarefas: [ideia] }),
    celular: true,
  });

  // O aviso tem que aparecer por cima: com a folha aberta ele sairia atrás dela. A folha fecha e o
  // texto fica guardado como rascunho, no modo Tarefa.
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Pagar a conta');
  await pagina.getByLabel('Título').press('Enter');
  await porCima(aviso(pagina).filter({ hasText: 'Falta uma lista de tarefas' }));
  await fechada(pagina);
  assert.equal((await salvo(pagina)).tarefas.length, 1);
  await botao(pagina, 'Nova tarefa').click();
  assert.equal(await pagina.getByLabel('Título').inputValue(), 'Pagar a conta');
  await visivel(pagina.getByRole('radio', { name: 'Tarefa', exact: true, checked: true }));

  // O Salvar faz o mesmo que o Enter. O aviso do Enter sai antes: o do Salvar tem que ser novo.
  await semAviso(pagina);
  await botao(pagina, 'Salvar').click();
  await porCima(aviso(pagina).filter({ hasText: 'Falta uma lista de tarefas' }));
  await fechada(pagina);
  assert.equal((await salvo(pagina)).tarefas.length, 1);

  // Ideia e problema não dependem de lista comum.
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByRole('radio', { name: 'Ideia', exact: true }).click();
  await pagina.getByLabel('Texto').press('Enter');
  await esperarSalvo(pagina, (e) => e.tarefas.length === 2);
  await pagina.getByRole('radio', { name: 'Ideia', exact: true }).press('Escape');
  await fechada(pagina);

  // Virar tarefa sem lista comum: a ideia fica onde está e o aviso diz o mesmo.
  await bloco(pagina, 'ideias').getByRole('button', { name: 'Ideia solta' }).click();
  await semAviso(pagina);
  await botao(pagina, 'Virar tarefa').click();
  await fechada(pagina);
  await porCima(aviso(pagina).filter({ hasText: 'Falta uma lista de tarefas' }));
  assert.equal((await salvo(pagina)).tarefas.find((x) => x.id === 't1').listaId, 'ideias');
  assert.deepEqual(erros, []);
});

test('texto que não cabe nas notas não é criado nem cortado; o Salvar espera', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  const texto = 'palavra '.repeat(190).trim(); // 1519 caracteres
  const solucao = 'solução '.repeat(70).trim(); // 559 caracteres: com o texto passa de 2000

  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByRole('radio', { name: 'Problema', exact: true }).click();
  assert.equal(await pagina.getByLabel('Texto').getAttribute('maxlength'), '2000');
  await pagina.getByLabel('Texto').fill(texto);
  await botao(pagina, 'Adicionar solução').click();
  await pagina.getByRole('textbox', { name: 'Solução' }).fill(solucao);
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), true);
  await pagina.getByLabel('Texto').press('Enter');
  assert.equal((await salvo(pagina)).tarefas.length, 0);
  assert.equal(await pagina.getByLabel('Texto').inputValue(), texto);

  // Sem a solução cabe: o título é a primeira linha cortada em fim de palavra e o texto vai inteiro.
  await pagina.getByRole('textbox', { name: 'Solução' }).fill('');
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), false);
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  const [nova] = (await salvo(pagina)).tarefas;
  assert.equal(nova.notas, texto);
  assert.ok(nova.titulo.length <= 200 && nova.titulo.endsWith('palavra'));

  // Texto de ideia com mais de 200 caracteres também cabe como tarefa: o campo continua com o
  // limite de 200 para digitar, mas o texto que já está lá é dividido (testes abaixo).
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByRole('radio', { name: 'Ideia', exact: true }).click();
  await pagina.getByLabel('Texto').fill(texto);
  await pagina.getByRole('radio', { name: 'Tarefa', exact: true }).click();
  assert.equal(await pagina.getByLabel('Título').getAttribute('maxlength'), '200');
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), false);
  await pagina.getByRole('radio', { name: 'Ideia', exact: true }).click();
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), false);
  assert.deepEqual(erros, []);
});

// Texto de demonstração com mais de 200 caracteres e espaços: a divisão tem de cair em fim de palavra.
const longo = Array.from({ length: 36 }, (_, i) => `termo${i}`).join(' ');

// A tarefa gravada de um texto longo: título de até 200 caracteres terminado em palavra inteira e o
// texto inteiro nas notas.
function conferirDivisao(tarefa, listaId) {
  assert.ok(longo.length > 200);
  assert.equal(tarefa.listaId, listaId);
  assert.equal(tarefa.notas, longo);
  assert.ok(tarefa.titulo.length > 150 && tarefa.titulo.length <= 200);
  assert.ok(longo.startsWith(tarefa.titulo) && longo[tarefa.titulo.length] === ' ');
}

test('texto longo trocado de Ideia para Tarefa é dividido e criado na lista comum', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByRole('radio', { name: 'Ideia', exact: true }).click();
  await pagina.getByLabel('Texto').fill(longo);
  await pagina.getByRole('radio', { name: 'Tarefa', exact: true }).click();
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), false);
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  await esperarSalvo(pagina, (e) => e.tarefas.length === 1);
  conferirDivisao((await salvo(pagina)).tarefas[0], 'l');
  assert.deepEqual(erros, []);
});

test('rascunho de ideia longa aberto na aba Tarefas vira tarefa dividida na lista aberta', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByRole('radio', { name: 'Ideia', exact: true }).click();
  await pagina.getByLabel('Texto').fill(longo);
  await pagina.getByLabel('Texto').press('Escape');
  await fechada(pagina);
  assert.equal((await salvo(pagina)).tarefas.length, 0);

  // Fora do Painel o modo volta a Tarefa, com o texto no campo e o Salvar ligado.
  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  assert.equal(await pagina.getByRole('radiogroup').count(), 0);
  assert.equal(await pagina.getByLabel('Título').inputValue(), longo);
  assert.equal(await botao(pagina, 'Salvar').isDisabled(), false);
  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  await esperarSalvo(pagina, (e) => e.tarefas.length === 1);
  conferirDivisao((await salvo(pagina)).tarefas[0], 'l');
  assert.deepEqual(erros, []);
});

test('rotina cheia: Pôr na rotina avisa por cima, sem Desfazer, e a rotina não muda', async (t) => {
  const itens = Array.from({ length: 500 }, (_, i) => ({
    id: `i${i}`,
    tipo: 'item',
    texto: `Passo ${i}`,
    hora: null,
    habitoId: null,
  }));
  const { pagina, erros } = await abrir(t, {
    salvo: semear({
      aba: 'habitos',
      rotinas: [{ id: 'r1', nome: 'Manhã', itens }],
      habitos: [{ id: 'h', nome: 'Alongar', cor: 'azul', tipo: 'simnao' }],
    }),
    celular: true,
  });

  await botao(pagina, 'Alongar').click();
  await maisOpcoes(pagina, 'Alongar');
  await pagina.getByRole('menuitem', { name: 'Pôr na rotina' }).click();
  await fechada(pagina);
  await porCima(aviso(pagina).filter({ hasText: 'Uma rotina pode ter até 500 linhas.' }));
  assert.equal(await botao(pagina, 'Desfazer').count(), 0);
  assert.equal((await salvo(pagina)).rotinas[0].itens.length, 500);
  assert.deepEqual(erros, []);
});
