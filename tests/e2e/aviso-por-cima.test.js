// Aviso por cima da folha e da tela cheia abertas, na tela do celular (501 px). A folha e a tela
// cheia são <dialog> modais, na camada do topo do navegador: o aviso que mora no corpo da página
// nasce atrás delas e não recebe toque. Aqui o aviso mora na janela de cima, fica legível, o
// "Desfazer" recebe toque, e o aviso vivo não morre quando a janela fecha.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ESPERA,
  aviso,
  botao,
  porCima,
  fecharAjustes,
  entrarNaSecao,
  prepararNavegador,
  visivel,
} from './apoio.js';

const abrir = prepararNavegador();

const habito = (id, nome) => ({ id, nome, cor: 'azul', tipo: 'simnao' });
const item = (id, texto) => ({ id, tipo: 'item', texto, hora: null, habitoId: null });

const semear = () =>
  JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    habitos: [habito('agua', 'Beber água')],
    rotinas: [{ id: 'r', nome: 'Manhã', itens: [item('1', 'Beber água'), item('2', 'Escovar os dentes')] }],
  });

// Abre a folha "Ligar itens a hábitos" da rotina "Manhã".
async function abrirLigacoes(pagina) {
  await botao(pagina, 'Manhã').click();
  await botao(pagina, 'Opções da rotina').click();
  await botao(pagina, 'Ligar itens a hábitos').click();
  await botao(pagina, 'Sugerir pelo nome').waitFor({ state: 'visible', ...ESPERA });
}

const abertas = (pagina) => pagina.locator('dialog[open]').count();

test('a folha fecha e o aviso fica por cima, até sumir no tempo dele', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  await abrirLigacoes(pagina);
  await botao(pagina, 'Sugerir pelo nome').click();
  const sugestao = aviso(pagina).filter({ hasText: /^1 sugestão$/ });
  await visivel(sugestao);

  await botao(pagina, 'Cancelar').click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  await porCima(sugestao);
  assert.equal(await pagina.locator('body > .aviso').count(), 1);

  // Some no tempo dele: o aviso não ficou preso a nada.
  await sugestao.waitFor({ state: 'detached', timeout: 8000 });
  assert.deepEqual(erros, []);
});

test('a tela cheia fecha e o aviso fica por cima', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo: JSON.stringify({ versao: 11, aba: 'painel' }),
    celular: true,
    preparar: (contexto) => contexto.grantPermissions(['clipboard-read', 'clipboard-write']),
  });
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'dados');
  await botao(pagina, 'Copiar dados').click();
  const copiados = aviso(pagina).filter({ hasText: 'Dados copiados:' });
  await visivel(copiados);

  await fecharAjustes(pagina);
  await porCima(copiados);
  assert.equal(await pagina.locator('body > .aviso').count(), 1);
  assert.deepEqual(erros, []);
});

test('o Desfazer de um aviso dado com a folha aberta recebe toque', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  // Nenhum fluxo do app dá "Desfazer" com folha aberta (as telas fecham antes de avisar): a folha
  // abre pela tela e o aviso sai do módulo da própria página, o mesmo que o app carregou.
  await abrirLigacoes(pagina);
  await pagina.evaluate(async () => {
    const { avisarComDesfazer } = await import('./js/ui.js');
    window.desfeito = 0;
    avisarComDesfazer('Feito de teste', () => {
      window.desfeito += 1;
    });
  });
  await porCima(aviso(pagina).filter({ hasText: 'Feito de teste' }));
  await botao(pagina, 'Desfazer').click();

  assert.equal(await pagina.evaluate(() => window.desfeito), 1);
  assert.equal(await aviso(pagina).count(), 0);
  assert.equal(await abertas(pagina), 1);
  await botao(pagina, 'Sugerir pelo nome').waitFor({ state: 'visible', ...ESPERA });
  assert.deepEqual(erros, []);
});
