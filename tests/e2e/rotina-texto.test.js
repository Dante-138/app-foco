// "Editar como texto" na rotina: trocar o texto de uma linha mantém o item, a marca do dia e a
// ligação com o hábito, como editar a linha no lugar. Na tela do celular (501 px).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

const item = (id, texto, extra = {}) => ({ id, tipo: 'item', texto, hora: null, habitoId: null, ...extra });
const salvoDe = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));

// Espera a gravação (ela vem um instante depois do toque) mostrar o estado pedido.
async function gravado(pagina, predicado) {
  const limite = Date.now() + ESPERA.timeout;
  while (!predicado(await salvoDe(pagina))) {
    assert.ok(Date.now() < limite, 'a gravação não chegou ao estado esperado');
    await pagina.waitForTimeout(50);
  }
}

// Espera a nota assentar com "n" itens marcados (a linha marcada sai com animação).
const marcados = (pagina, n) =>
  pagina.waitForFunction(
    (quantos) =>
      !document.querySelector('.mudando-de-area') &&
      document.querySelectorAll('.nota-linha.item .nota-caixa[aria-checked="true"]').length === quantos,
    n,
    ESPERA,
  );

test('reescrever só o texto da primeira linha mantém a marca do dia e a ligação com o hábito', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    habitos: [{ id: 'cama', nome: 'Arrumar a cama', cor: 'azul', tipo: 'simnao' }],
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          item('i1', 'Arrumar a cama', { habitoId: 'cama' }),
          item('i2', 'Beber água'),
          item('i3', 'Café'),
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  const marcadosDoDia = () => pagina.locator('.nota-lista-marcados .nota-linha .nota-texto');
  const elos = () => pagina.locator('.nota-linha .elo');

  await botao(pagina, 'Manhã').click();
  await visivel(pagina.getByRole('textbox', { name: 'Título' }));

  // Marca o item ligado: o hábito fica feito hoje e a marca vale pelo id do item.
  await pagina.getByRole('checkbox', { name: 'Arrumar a cama' }).click();
  await marcados(pagina, 1);
  await gravado(pagina, (d) => d.marcasRotina.porRotina.r?.join() === 'i1');
  assert.deepEqual(await marcadosDoDia().evaluateAll((els) => els.map((e) => e.value)), ['Arrumar a cama']);
  assert.equal(await elos().count(), 1);

  // Mais opções, Editar como texto: troca só o texto da primeira linha e salva.
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Editar como texto').click();
  const campo = pagina.getByLabel('Itens');
  await visivel(campo);
  assert.equal(await campo.inputValue(), 'Arrumar a cama\nBeber água\nCafé');
  await campo.fill('Fazer a cama\nBeber água\nCafé');
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);

  // A marca continua na primeira linha, agora com o texto novo, e o elo continua nela.
  await marcados(pagina, 1);
  assert.deepEqual(await marcadosDoDia().evaluateAll((els) => els.map((e) => e.value)), ['Fazer a cama']);
  assert.equal(await pagina.locator('.nota-lista-marcados .nota-linha .elo').count(), 1);
  assert.equal(await elos().count(), 1);
  await gravado(pagina, (d) => d.rotinas[0].itens[0].texto === 'Fazer a cama');
  const depois = await salvoDe(pagina);
  assert.deepEqual(
    depois.rotinas[0].itens.map((i) => [i.id, i.texto, i.habitoId]),
    [
      ['i1', 'Fazer a cama', 'cama'],
      ['i2', 'Beber água', null],
      ['i3', 'Café', null],
    ],
  );
  assert.deepEqual(depois.marcasRotina.porRotina.r, ['i1']);

  // Desmarcar o item desmarca o hábito no dia.
  const diaDoHabito = (d) => Object.values(d.registros?.cama ?? {});
  assert.deepEqual(diaDoHabito(depois), ['feito']);
  await pagina.getByRole('checkbox', { name: 'Fazer a cama' }).click();
  await marcados(pagina, 0);
  await gravado(pagina, (d) => (d.marcasRotina.porRotina.r ?? []).length === 0);
  assert.deepEqual(diaDoHabito(await salvoDe(pagina)), []);
  assert.deepEqual(erros, []);
});
