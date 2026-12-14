// O botão + é o mesmo em todas as abas que o têm: mesmo tamanho, mesmos cantos e mesmo lugar.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botao, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

test('botão +: mesmo tamanho, cantos e lugar no Painel, nas Rotinas e nas Tarefas', async (t) => {
  // Uma rotina na lista: é com a lista de notas na tela que as Rotinas mudam o +.
  const salvo = JSON.stringify({
    versao: 5,
    rotinas: [{ id: 'r', nome: 'Manhã', itens: [{ id: 'i1', tipo: 'item', texto: 'Levantar' }] }],
  });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });

  const medidas = {};
  for (const aba of ['Painel', 'Rotinas', 'Tarefas']) {
    await botao(pagina, aba).click();
    if (aba === 'Rotinas') await visivel(pagina.locator('.notas-topo'));
    const mais = pagina.locator('#fab');
    await visivel(mais);
    await pagina.waitForFunction(() => document.getElementById('fab').getAnimations().length === 0);
    medidas[aba] = await mais.evaluate((el) => {
      const caixa = el.getBoundingClientRect();
      return {
        largura: caixa.width,
        altura: caixa.height,
        cantos: getComputedStyle(el).borderRadius,
        direita: Math.round(innerWidth - caixa.right),
        base: Math.round(innerHeight - caixa.bottom),
      };
    });
  }

  assert.deepEqual(medidas.Rotinas, medidas.Painel, 'Rotinas igual ao Painel');
  assert.deepEqual(medidas.Tarefas, medidas.Painel, 'Tarefas igual ao Painel');
  assert.deepEqual([medidas.Painel.largura, medidas.Painel.altura, medidas.Painel.cantos], [56, 56, '16px']);
  assert.deepEqual(erros, []);
});
