import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

test('tarefa aberta: tela cheia por cima das abas; a seta e o voltar do Android fecham e gravam o texto', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true });
  const salva = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas[0];
  const fechada = () => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Pagar a conta');
  await botao(pagina, 'Salvar').click();
  await fechada();

  // Abre em tela cheia, como no Google Tasks: sem puxador de folha e por cima da barra de abas.
  await pagina.getByText('Pagar a conta').click();
  await visivel(pagina.locator('dialog[open].tarefa-tela'));
  await pagina.waitForFunction(() => document.querySelector('dialog[open]').getAnimations().length === 0);
  const medidas = await pagina.evaluate(() => {
    const tela = document.querySelector('dialog[open]').getBoundingClientRect();
    return {
      topo: tela.top,
      cobreAAltura: tela.height === window.innerHeight,
      puxadores: document.querySelectorAll('dialog[open] .folha-pega').length,
    };
  });
  assert.deepEqual(medidas, { topo: 0, cobreAAltura: true, puxadores: 0 });

  // Sem botão de salvar: a seta de voltar grava o que foi digitado.
  await pagina.getByLabel('Título').fill('Pagar a conta de luz');
  await pagina.getByLabel('Detalhes').fill('Vence dia 20');
  await botao(pagina, 'Voltar').click();
  await fechada();
  assert.deepEqual([(await salva()).titulo, (await salva()).notas], ['Pagar a conta de luz', 'Vence dia 20']);
  await visivel(pagina.locator('.tarefa-detalhes', { hasText: 'Vence dia 20' }));

  // O voltar do Android (o histórico do navegador) também fecha e grava.
  await pagina.getByText('Pagar a conta de luz').click();
  await pagina.getByLabel('Detalhes').fill('Vence dia 21');
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.goBack();
  await fechada();
  assert.equal((await salva()).notas, 'Vence dia 21');

  // Título em branco não vale: fica o de antes.
  await pagina.getByText('Pagar a conta de luz').click();
  await pagina.getByLabel('Título').fill('   ');
  await botao(pagina, 'Voltar').click();
  await fechada();
  assert.equal((await salva()).titulo, 'Pagar a conta de luz');
  assert.deepEqual(erros, []);
});
