// O voltar do Android depois de recarregar a página com uma folha aberta (Ajustes). Enquanto há folha
// aberta o app guarda uma entrada no histórico; recarregar a deixa lá. O app tem que reconhecê-la e
// retirá-la, para o primeiro voltar sair do app em vez de ser gasto à toa.
//
// Cada teste monta o histórico [app, página anterior, app]: o voltar que sai do app termina na
// página anterior (do mesmo servidor, para o app semeado não estranhar), e é por ela que se sabe
// que saiu. O gesto da tela é toque; o voltar do Android é o goBack do navegador (o mesmo que o
// app ouve no popstate).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ESPERA, botao, prepararNavegador, recarregar, visivel } from './apoio.js';

const abrir = prepararNavegador();

const ANTERIOR = '/anterior.html';
const PAGINA_ANTERIOR = '<!doctype html><title>anterior</title><link rel="icon" href="data:,">';
const salvo = JSON.stringify({ versao: 5, aba: 'painel' });
const comHistorico = async (t) => {
  const aberto = await abrir(t, { salvo, celular: true });
  const endereco = aberto.pagina.url();
  const anterior = new URL(ANTERIOR, endereco).href;
  await aberto.pagina.route(anterior, (rota) =>
    rota.fulfill({ contentType: 'text/html', body: PAGINA_ANTERIOR }),
  );
  await visivel(aberto.pagina.locator('.painel-data'));
  await aberto.pagina.goto(anterior);
  await aberto.pagina.goto(endereco);
  await visivel(aberto.pagina.locator('.painel-data'));
  return { ...aberto, endereco, anterior };
};

const emAjustes = (pagina) =>
  pagina.locator('dialog[open] .ajuste-lista').waitFor({ state: 'visible', ...ESPERA });
const semFolha = (pagina) => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);

// Abre os Ajustes com o dedo. Guarda qual era a entrada do histórico antes do toque: logo depois de
// recarregar ela ainda pode ser a guarda velha, que o app está retirando.
async function abrirAjustes(pagina) {
  await pagina.evaluate(() => {
    window.entradaAntesDosAjustes = navigation.currentEntry.key;
  });
  await botao(pagina, 'Ajustes').tap();
  await emAjustes(pagina);
}

// A guarda desta abertura dos Ajustes já está no histórico: é guarda e não é a entrada de antes do
// toque. Só o estado não basta, porque a guarda velha também tem { folha: true }.
const comGuardaNova = (pagina) =>
  pagina.waitForFunction(
    () =>
      window.history.state?.folha === true && navigation.currentEntry.key !== window.entradaAntesDosAjustes,
    null,
    ESPERA,
  );

// Depois do arranque assentar: nenhuma folha aberta e a entrada do histórico não é uma guarda.
const semGuarda = (pagina) =>
  pagina.waitForFunction(
    () => !document.querySelector('dialog') && window.history.state?.folha !== true,
    null,
    ESPERA,
  );

async function recarregarComAjustes(pagina) {
  await abrirAjustes(pagina);
  await recarregar(pagina);
  await visivel(pagina.locator('.painel-data'));
}

test('voltar: recarregar com os Ajustes abertos não deixa a guarda no histórico', async (t) => {
  const { pagina, erros } = await comHistorico(t);
  await recarregarComAjustes(pagina);
  await semGuarda(pagina);
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.notEqual(await pagina.evaluate(() => window.history.state?.folha), true);
  assert.deepEqual(erros, []);
});

test('voltar: depois de recarregar com os Ajustes abertos, um único voltar sai do app', async (t) => {
  const { pagina, erros, anterior } = await comHistorico(t);
  await recarregarComAjustes(pagina);
  await semGuarda(pagina);
  await pagina.goBack();
  await pagina.waitForURL(anterior, ESPERA);
  assert.equal(pagina.url(), anterior);
  assert.deepEqual(erros, []);
});

test('voltar: recarregar com os Ajustes abertos e abrir de novo: um voltar fecha, o seguinte sai', async (t) => {
  const { pagina, erros, endereco, anterior } = await comHistorico(t);
  await recarregarComAjustes(pagina);
  await abrirAjustes(pagina);

  // Com a guarda desta abertura no histórico, o voltar fecha os Ajustes e o app fica na tela.
  await comGuardaNova(pagina);
  await pagina.goBack();
  await semFolha(pagina);
  await visivel(pagina.locator('.painel-data'));
  assert.equal(pagina.url(), endereco);

  // O seguinte sai do app, sem sobrar entrada de guarda.
  await semGuarda(pagina);
  await pagina.goBack();
  await pagina.waitForURL(anterior, ESPERA);
  assert.equal(pagina.url(), anterior);
  assert.deepEqual(erros, []);
});

test('voltar: recarregar sem folha aberta, um voltar sai do app', async (t) => {
  const { pagina, erros, anterior } = await comHistorico(t);
  await recarregar(pagina);
  await visivel(pagina.locator('.painel-data'));
  await semGuarda(pagina);
  await pagina.goBack();
  await pagina.waitForURL(anterior, ESPERA);
  assert.equal(pagina.url(), anterior);
  assert.deepEqual(erros, []);
});
