// Aba Hábitos, o toque na célula do dia, com um dedo de verdade (interface de depuração do Chrome,
// tela de 501 px): toque curto marca e desmarca, segurar abre a folha do dia sem mudar a marca,
// arrastar não marca nem abre, e a célula numérica abre o campo do valor.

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

// Um dedo na tela, no centro do elemento. "dedo.toque" levanta o dedo logo; "dedo.descer" e
// "dedo.subir" deixam o dedo parado entre um e outro; "dedo.mover" anda em passos.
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
    fechar: () => cdp.detach(),
  };
}

const semFolha = (pagina) =>
  pagina.waitForFunction(() => !document.querySelector('dialog[open]'), null, ESPERA);

test('toque curto na célula: marca, desmarca e transforma folga em feito', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo: semear({ registros: { h1: { [hojeIso()]: 'pulado' } } }),
    celular: true,
  });

  // Folga marcada na folha do dia: o toque curto vira feito, não vazio.
  const celula = pagina.locator('.habito').first().locator('.cel').first();
  const dedo = await dedoNo(pagina, celula);
  await dedo.toque();
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  await gravadoIgual(pagina, { h1: { [hojeIso()]: 'feito' } });

  // Segundo toque: desmarca (vazio), sem passar por "pulado".
  await dedo.toque();
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));
  await gravadoIgual(pagina, {});

  // Terceiro toque: marca de novo.
  await dedo.toque();
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  await gravadoIgual(pagina, { h1: { [hojeIso()]: 'feito' } });
  await dedo.fechar();

  assert.equal(await pagina.locator('dialog[open]').count(), 0);
  assert.deepEqual(erros, []);
});

test('segurar a célula abre a folha do dia, que tem feito, folga e vazio, e soltar não muda a marca', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });

  const celula = botao(pagina, 'Leitura, hoje: não feito');
  const dedo = await dedoNo(pagina, celula);
  await dedo.descer();
  const janela = pagina.getByRole('dialog', { name: 'Leitura (hoje)' });
  await visivel(janela);
  await pagina.waitForTimeout(SEGURAR_MS - 550); // segura mais um pouco, depois solta
  await dedo.subir();
  await dedo.fechar();

  // A folha continua aberta e nada foi gravado: o toque ao soltar não vale como toque curto.
  await visivel(janela);
  for (const nome of ['Feito', 'Folga', 'Vazio']) {
    await visivel(pagina.getByRole('radio', { name: nome, exact: true }));
  }
  assert.equal(
    await pagina.getByRole('radio', { name: 'Vazio', exact: true }).getAttribute('aria-checked'),
    'true',
  );
  assert.deepEqual(await registros(pagina), {});

  // Pular o dia é escolha da folha.
  await pagina.getByRole('radio', { name: 'Folga', exact: true }).click();
  await botao(pagina, 'Salvar').click();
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

test('célula numérica: o toque curto abre o campo do valor e segurar abre a folha do dia', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear(), celular: true });
  const celula = botao(pagina, 'Passos, hoje: 0 passos');

  // Toque curto: o campo do valor, e a marca não muda sozinha.
  let dedo = await dedoNo(pagina, celula);
  await dedo.toque();
  await dedo.fechar();
  const campo = pagina.getByLabel(/Quantidade em passos, meta 1000 passos/);
  await visivel(campo);
  assert.equal(await pagina.getByRole('radiogroup', { name: 'Estado do dia' }).count(), 0);
  assert.deepEqual(await registros(pagina), {});
  await campo.fill('1500');
  await botao(pagina, 'Salvar').click();
  await semFolha(pagina);
  await visivel(botao(pagina, 'Passos, hoje: 1500 passos'));

  // Segurar: a folha do dia, com os estados e a quantidade; soltar não abre o campo nem muda o valor.
  dedo = await dedoNo(pagina, botao(pagina, 'Passos, hoje: 1500 passos'));
  await dedo.descer();
  await visivel(pagina.getByRole('dialog', { name: 'Passos (hoje)' }));
  await pagina.waitForTimeout(SEGURAR_MS - 550);
  await dedo.subir();
  await dedo.fechar();
  await visivel(pagina.getByRole('radiogroup', { name: 'Estado do dia' }));
  assert.equal(await pagina.getByLabel(/Quantidade em passos, meta/).count(), 0);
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
  assert.equal(medidas.passo, 54);
  assert.equal(medidas.lado, 17);
  assert.ok(Math.abs(medidas.traco - 1.9) < 0.1, `traço de ${medidas.traco}px`);
  assert.deepEqual(erros, []);
});
