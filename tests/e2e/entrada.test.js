// Entrada de fora: o endereço da página (?nova=ideia, ?texto=...) e o evento foco:entrada abrem a
// folha "Nova tarefa" no Painel, já preenchida. Nada é gravado sem o Salvar. Na tela do celular
// (501 px). A versão web instalada recebe o mesmo endereço pelo manifesto (compartilhar e atalhos).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, lerSalvo, prepararNavegador, recarregar, visivel } from './apoio.js';

const abrir = prepararNavegador();

const semear = (aba = 'painel') =>
  JSON.stringify({ versao: 11, aba, listas: [{ id: 'l', nome: 'Faculdade' }] });

const salvo = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));
const fechada = (pagina) => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
const abaAtual = (pagina) => pagina.evaluate(() => document.body.dataset.aba);
const busca = (pagina) => pagina.evaluate(() => window.location.search);
const enderecoDe = (pagina, caminho) => new URL(caminho, pagina.url()).href;

// A entrada de fora, pelo evento (o lado Android vai entregar por ele).
const entregar = (pagina, detalhe) =>
  pagina.evaluate((d) => document.dispatchEvent(new CustomEvent('foco:entrada', { detail: d })), detalhe);

// Dois quadros desenhados: o que o app tinha para fazer com a entrada já fez (o observador do corpo
// da página e o desenho da folha rodam antes do próximo quadro).
const assentar = (pagina) =>
  pagina.evaluate(
    () =>
      new Promise((ok) => {
        requestAnimationFrame(() => requestAnimationFrame(ok));
      }),
  );

const nova = (pagina) => pagina.locator('dialog.tasks-nova[open]');
const campoTexto = (pagina) => pagina.getByLabel('Texto');
const detalhes = (pagina) => pagina.getByRole('textbox', { name: 'Detalhes' });
const ideiaMarcada = (pagina) => pagina.getByRole('radio', { name: 'Ideia', exact: true, checked: true });

async function esperarSalvo(pagina, teste) {
  const limite = Date.now() + ESPERA.timeout;
  while (!teste(await salvo(pagina))) {
    assert.ok(Date.now() < limite, 'o armazenamento não chegou ao estado esperado');
    await pagina.waitForTimeout(50);
  }
}

test('?nova=ideia abre a folha em Ideia, vazia, no Painel, e limpa o endereço', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear('tarefas'), celular: true });
  await pagina.goto(enderecoDe(pagina, './?nova=ideia'));

  await visivel(nova(pagina));
  await visivel(ideiaMarcada(pagina));
  assert.equal(await campoTexto(pagina).inputValue(), '');
  assert.equal(await abaAtual(pagina), 'painel');
  assert.equal(await busca(pagina), '');
  assert.deepEqual((await salvo(pagina)).tarefas ?? [], []);
  assert.deepEqual(erros, []);
});

test('texto compartilhado: titulo e detalhes preenchidos; Salvar cria a ideia; recarregar nao reabre', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  const parametros = new URLSearchParams({
    titulo: 'Artigo bom',
    texto: 'Resumo do artigo',
    url: 'https://exemplo.test/a',
  });
  await pagina.goto(enderecoDe(pagina, `./?${parametros}`));

  await visivel(nova(pagina));
  await visivel(ideiaMarcada(pagina));
  assert.equal(await campoTexto(pagina).inputValue(), 'Artigo bom');
  await visivel(detalhes(pagina));
  assert.equal(await detalhes(pagina).inputValue(), 'Resumo do artigo\nhttps://exemplo.test/a');
  assert.equal(await busca(pagina), '');
  // Nada foi gravado só por abrir.
  assert.deepEqual((await salvo(pagina)).tarefas ?? [], []);

  await botao(pagina, 'Salvar').click();
  await fechada(pagina);
  await esperarSalvo(pagina, (e) => e.tarefas.length === 1);
  const [tarefa] = (await salvo(pagina)).tarefas;
  assert.deepEqual(
    [tarefa.listaId, tarefa.titulo, tarefa.notas, tarefa.prazo, tarefa.estrela],
    ['ideias', 'Artigo bom', 'Resumo do artigo\nhttps://exemplo.test/a', null, false],
  );
  await visivel(pagina.locator('[data-bloco="ideias"]').getByText('Artigo bom'));

  await recarregar(pagina);
  await visivel(pagina.locator('.painel-data'));
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.equal((await salvo(pagina)).tarefas.length, 1);
  assert.deepEqual(erros, []);
});

test('o evento foco:entrada, vindo de outra aba, vai ao Painel e abre a folha preenchida', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear('habitos'), celular: true });
  await visivel(pagina.locator('body[data-aba="habitos"]'));

  await entregar(pagina, { texto: 'Comprar pilhas' });
  await visivel(nova(pagina));
  assert.equal(await abaAtual(pagina), 'painel');
  await visivel(ideiaMarcada(pagina));
  assert.equal(await campoTexto(pagina).inputValue(), 'Comprar pilhas');

  // O modo pedido vale também com texto.
  await pagina.keyboard.press('Escape');
  await fechada(pagina);
  await entregar(pagina, { nova: 'problema', texto: 'Alarme não toca' });
  await visivel(pagina.getByRole('radio', { name: 'Problema', exact: true, checked: true }));
  assert.equal(await campoTexto(pagina).inputValue(), 'Alarme não toca');
  assert.deepEqual(erros, []);
});

test('o rascunho digitado antes continua lá depois de uma entrada de fora', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('rascunho digitado');
  await pagina.keyboard.press('Escape');
  await fechada(pagina);

  await entregar(pagina, { texto: 'texto de fora' });
  await visivel(nova(pagina));
  assert.equal(await campoTexto(pagina).inputValue(), 'texto de fora');
  await pagina.keyboard.press('Escape');
  await fechada(pagina);

  await botao(pagina, 'Nova tarefa').click();
  await visivel(nova(pagina));
  assert.equal(await nova(pagina).locator('input.tasks-nova-titulo').inputValue(), 'rascunho digitado');
  await visivel(pagina.getByRole('radio', { name: 'Tarefa', exact: true, checked: true }));
  assert.deepEqual(erros, []);
});

test('sem rascunho, o texto de fora fechado sem salvar volta no proximo +', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  await entregar(pagina, { texto: 'texto de fora' });
  await visivel(nova(pagina));
  await pagina.keyboard.press('Escape');
  await fechada(pagina);

  await botao(pagina, 'Nova tarefa').click();
  await visivel(nova(pagina));
  await visivel(ideiaMarcada(pagina));
  assert.equal(await campoTexto(pagina).inputValue(), 'texto de fora');
  assert.deepEqual((await salvo(pagina)).tarefas ?? [], []);
  assert.deepEqual(erros, []);
});

test('com os Ajustes abertos a entrada espera; ao fechar, a folha abre com o texto', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  await botao(pagina, 'Ajustes').tap();
  await pagina.locator('dialog[open] .ajuste-lista').waitFor({ state: 'visible', ...ESPERA });
  await entregar(pagina, { texto: 'chegou com Ajustes aberto' });
  await assentar(pagina);
  assert.equal(await nova(pagina).count(), 0);
  assert.equal(await pagina.locator('dialog[open]').count(), 1);

  await pagina.keyboard.press('Escape');
  await visivel(nova(pagina));
  assert.equal(await pagina.locator('dialog[open]').count(), 1);
  assert.equal(await campoTexto(pagina).inputValue(), 'chegou com Ajustes aberto');
  assert.deepEqual(erros, []);
});

test('entrada que nao vale nao abre nada, sem erro, e a chave desconhecida do endereco fica', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  await pagina.goto(enderecoDe(pagina, './?nova=xyz&outra=1'));
  await visivel(pagina.locator('.painel-data'));
  await assentar(pagina);
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.ok((await busca(pagina)).includes('outra=1'));

  for (const detalhe of [null, 7, 'texto', [], { texto: 9 }, { nova: 'x' }]) await entregar(pagina, detalhe);
  await assentar(pagina);
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.deepEqual(erros, []);
});

test('entrada que nao vale tambem limpa o endereco', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  await pagina.goto(enderecoDe(pagina, './?nova=xyz&outra=1'));
  await visivel(pagina.locator('.painel-data'));
  assert.equal(await busca(pagina), '?outra=1');
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.deepEqual(erros, []);
});

test('texto de 3000 caracteres: os detalhes terminam em reticencias e o Salvar fica ligado', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  const palavras = 'abcde '.repeat(500);

  await entregar(pagina, { texto: palavras });
  await visivel(nova(pagina));
  await visivel(detalhes(pagina));
  const notas = await detalhes(pagina).inputValue();
  assert.ok(notas.endsWith('…'));
  assert.ok(notas.length <= 2000);
  assert.ok((await campoTexto(pagina).inputValue()).length <= 200);
  assert.equal(await botao(pagina, 'Salvar').isEnabled(), true);
  assert.deepEqual(erros, []);
});
