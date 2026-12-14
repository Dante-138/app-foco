import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, botao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

test('janela do dia: no centro, como no Loop, sem teclado, e tocar fora grava só a nota', async (t) => {
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'habitos',
    habitos: [{ id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao' }],
  });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  await botao(pagina, 'Leitura, hoje: não feito').click();
  const janela = pagina.getByRole('dialog', { name: 'Leitura (hoje)' });
  await visivel(janela);
  await pagina.waitForFunction(() => document.querySelector('dialog.janela').getAnimations().length === 0);

  // No centro da tela e dentro dela.
  const caixa = await janela.boundingBox();
  const tela = pagina.viewportSize();
  assert.ok(caixa.x >= 0 && caixa.x + caixa.width <= tela.width);
  assert.ok(caixa.y >= 0 && caixa.y + caixa.height <= tela.height);
  assert.ok(Math.abs(caixa.x + caixa.width / 2 - tela.width / 2) <= 1, 'centro na horizontal');
  assert.ok(Math.abs(caixa.y + caixa.height / 2 - tela.height / 2) <= 1, 'centro na vertical');

  // Sem teclado: nenhum campo de texto com o foco.
  assert.equal(
    await pagina.evaluate(() => document.activeElement?.matches('input, textarea') ?? false),
    false,
  );

  // A nota em cima e a linha de botões embaixo, cada botão com pelo menos 44 px.
  const nota = await pagina.getByLabel('Nota do dia').boundingBox();
  for (const nome of ['Feito', 'Folga', 'Não feito']) {
    const botaoDaLinha = await botao(pagina, nome).boundingBox();
    assert.ok(
      botaoDaLinha.width >= 44 && botaoDaLinha.height >= 44,
      `${nome}: ${botaoDaLinha.width}x${botaoDaLinha.height}`,
    );
    assert.ok(botaoDaLinha.y >= nota.y + nota.height, `${nome} abaixo da nota`);
  }

  // Tocar fora grava a nota e deixa o estado como estava.
  await pagina.getByLabel('Nota do dia').fill('Dia de viagem');
  await pagina.mouse.click(5, 5);
  await pagina.waitForFunction(() => document.querySelector('dialog[open]') === null);
  await visivel(botao(pagina, 'Leitura, hoje: não feito, com nota'));
  const gravado = JSON.parse(await lerSalvo(pagina, CHAVE));
  assert.deepEqual(gravado.registros ?? {}, {});
  assert.deepEqual(Object.values(gravado.notasHabito.h1), ['Dia de viagem']);
  assert.deepEqual(erros, []);
});
