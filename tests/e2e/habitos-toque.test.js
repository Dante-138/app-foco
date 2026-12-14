// Aba Hábitos, o toque na célula do dia, com um dedo de verdade (interface de depuração do Chrome,
// tela de 501 px), como no Loop: o toque curto abre a janela do dia sem mudar a marca, segurar
// marca e desmarca sem abrir a janela, arrastar não marca nem abre, e na célula numérica o toque
// e o segurar abrem a janela com o valor.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

const SEGURAR_MS = 800; // passa dos 550 ms do app

// Data de hoje no fuso dos testes.
const hojeIso = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

const semear = (extra = {}) =>
  JSON.stringify({
    versao: 11,
    aba: 'habitos',
    habitos: [
      { id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao' },
      { id: 'h2', nome: 'Passos', cor: 'verde', tipo: 'numero', unidade: 'passos', meta: 1000 },
    ],
    ...extra,
  });

const registros = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE)).registros ?? {};

// Espera o que foi gravado ficar igual ao esperado (a gravação não é no mesmo instante do toque).
const gravadoIgual = (pagina, esperado) =>
  pagina.waitForFunction(
    ([chave, texto]) => {
      const dados = JSON.parse(localStorage.getItem(chave)).registros ?? {};
      const cheios = Object.entries(dados).filter(([, dias]) => Object.keys(dias).length > 0);
      return JSON.stringify(Object.fromEntries(cheios)) === texto;
    },
    [CHAVE, JSON.stringify(esperado)],
    ESPERA,
  );

// Um dedo na tela, no centro do elemento. "dedo.toque" levanta o dedo logo; "dedo.segurar" fica
// parado além do tempo de segurar; "dedo.descer" e "dedo.subir" deixam o dedo parado entre um e
// outro; "dedo.mover" anda em passos.
async function dedoNo(pagina, alvo) {
  const caixa = await alvo.boundingBox();
  const x = caixa.x + caixa.width / 2;
  const y = caixa.y + caixa.height / 2;
  const cdp = await pagina.context().newCDPSession(pagina);
  const evento = (type, px, py) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py }],
    });
  return {
    descer: () => evento('touchStart', x, y),
    subir: () => evento('touchEnd'),
    async mover(dx, dy, passos = 6) {
      for (let passo = 1; passo <= passos; passo++) {
        await evento('touchMove', x + (dx * passo) / passos, y + (dy * passo) / passos);
      }
    },
    async toque() {
      await this.descer();
      await this.subir();
    },
    async segurar() {
      await this.descer();
      await pagina.waitForTimeout(SEGURAR_MS);
      await this.subir();
    },
    fechar: () => cdp.detach(),
  };
}

const semFolha = (pagina) =>
  pagina.waitForFunction(() => !document.querySelector('dialog[open]'), null, ESPERA);

test('segurar a célula: marca, desmarca e transforma folga em feito, sem abrir a janela', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ registros: { h1: { [hojeIso()]: 'pulado' } } }),
    celular: true,
  });
  const semJanela = async () => assert.equal(await pagina.locator('dialog[open]').count(), 0);

  // Folga marcada na janela do dia: segurar vira feito, não vazio.
  const celula = pagina.locator('.habito').first().locator('.cel').first();
  const dedo = await dedoNo(pagina, celula);
  await dedo.segurar();
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  await gravadoIgual(pagina, { h1: { [hojeIso()]: 'feito' } });
  await semJanela();

  // Segurar de novo: desmarca (vazio), sem passar por "pulado".
  await dedo.segurar();
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));
  await gravadoIgual(pagina, {});
  await semJanela();

  // Mais uma vez: marca de novo.
  await dedo.segurar();
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  await gravadoIgual(pagina, { h1: { [hojeIso()]: 'feito' } });
  await dedo.fechar();

  // Soltar depois de segurar não vale como toque: a janela não abriu.
  await pagina.waitForTimeout(200);
  await semJanela();
  assert.deepEqual(erros, []);
});

test('toque curto na célula abre a janela do dia, com feito, folga e não feito, sem mudar a marca', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  const dedo = await dedoNo(pagina, botao(pagina, 'Leitura, hoje: não feito'));
  await dedo.toque();
  await dedo.fechar();
  await visivel(pagina.getByRole('dialog', { name: 'Leitura (hoje)' }));
  for (const nome of ['Feito', 'Folga', 'Não feito']) await visivel(botao(pagina, nome));
  assert.deepEqual(await registros(pagina), {});

  // Pular o dia é um toque na janela, que grava e fecha.
  await botao(pagina, 'Folga').click();
  await semFolha(pagina);
  await visivel(botao(pagina, 'Leitura, hoje: folga'));
  await gravadoIgual(pagina, { h1: { [hojeIso()]: 'pulado' } });
  assert.deepEqual(erros, []);
});

test('segurar e arrastar a célula não marca nem abre a folha', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  const celula = botao(pagina, 'Leitura, hoje: não feito');

  // Para o lado e para baixo, saindo da célula antes do tempo de segurar, e soltando bem depois.
  for (const [dx, dy] of [
    [-90, 0],
    [0, 70],
  ]) {
    const dedo = await dedoNo(pagina, celula);
    await dedo.descer();
    await dedo.mover(dx, dy);
    await pagina.waitForTimeout(SEGURAR_MS);
    await dedo.subir();
    await dedo.fechar();
    await pagina.waitForTimeout(200);
    assert.equal(await pagina.locator('dialog[open]').count(), 0, `folha aberta após arrastar ${dx},${dy}`);
    await visivel(celula);
  }
  assert.deepEqual(await registros(pagina), {});
  assert.deepEqual(erros, []);
});

test('célula numérica: o toque e o segurar abrem a janela do dia com o valor, como no Loop', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  const celula = botao(pagina, 'Passos, hoje: 0 passos');
  const campo = pagina.getByLabel('Quantidade (passos)');

  // Toque curto: a janela com o valor (já com o foco), e a marca não muda sozinha.
  let dedo = await dedoNo(pagina, celula);
  await dedo.toque();
  await dedo.fechar();
  await visivel(campo);
  await pagina.waitForFunction(
    () => document.activeElement?.classList.contains('janela-valor'),
    null,
    ESPERA,
  );
  assert.deepEqual(await registros(pagina), {});
  await campo.fill('1500');
  await botao(pagina, 'Salvar').click();
  await semFolha(pagina);
  await visivel(botao(pagina, 'Passos, hoje: 1500 passos'));

  // Segurar: a mesma janela, com o valor de agora; soltar não fecha nem muda o valor.
  dedo = await dedoNo(pagina, botao(pagina, 'Passos, hoje: 1500 passos'));
  await dedo.descer();
  await visivel(pagina.getByRole('dialog', { name: 'Passos (hoje)' }));
  await pagina.waitForTimeout(SEGURAR_MS - 550);
  await dedo.subir();
  await dedo.fechar();
  await visivel(campo);
  assert.equal(await campo.inputValue(), '1500');
  await gravadoIgual(pagina, { h2: { [hojeIso()]: 1500 } });
  assert.deepEqual(erros, []);
});

test('a linha do hábito e o "x" do dia não feito seguem o print do Loop', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));

  const medidas = await pagina.evaluate(() => {
    const linhas = [...document.querySelectorAll('.habito')].map((el) => el.getBoundingClientRect());
    const marca = document.querySelector('.cel.vazio svg');
    return {
      passo: linhas[1].top - linhas[0].top,
      lado: marca.getBoundingClientRect().width,
      traco:
        Number.parseFloat(getComputedStyle(marca).strokeWidth) * (marca.getBoundingClientRect().width / 24),
    };
  });
  assert.equal(medidas.passo, 51);
  assert.equal(medidas.lado, 17);
  assert.ok(Math.abs(medidas.traco - 1.9) < 0.1, `traço de ${medidas.traco}px`);
  assert.deepEqual(erros, []);
});
