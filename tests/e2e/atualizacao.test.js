// A atualização do APK pela internet, de ponta a ponta: o app montado como sai no CI (carimbado),
// num Chrome com a ponte do Capacitor simulada (os plugins CapacitorUpdater e Carimbo) e o anúncio
// do GitHub Pages respondido pelo teste. Confere o que o app pede ao plugin, e em que ordem. A regra
// de qual código vale tem os casos todos nos testes de unidade (atualizacao.test.js).

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';
import { iniciarServidor } from '../../tools/serve.mjs';
import { montar } from '../../tools/montar-web.mjs';
import { ENDERECO_DO_ANUNCIO } from '../../www/js/atualizador.js';
import { ESPERA } from './apoio.js';

const MAIS_NOVO = '20991231T235959Z';
const pasta = mkdtempSync(join(tmpdir(), 'foco-atualizacao-'));
let servidor;
let url;
let navegador;
let anuncio;
let build; // o carimbo do app servido

before(async () => {
  ({ anuncio } = montar(pasta));
  const carimbo = readFileSync(join(pasta, 'js', 'build-info.js'), 'utf8');
  build = JSON.parse(carimbo.match(/Object\.freeze\((\{.*\})\);/)[1]);
  ({ servidor, url } = await iniciarServidor(0, pasta));
  navegador = await chromium.launch({ channel: 'chrome' });
});

after(async () => {
  await navegador?.close();
  servidor?.close();
  rmSync(pasta, { recursive: true, force: true, maxRetries: 3 });
});

// apk: o carimbo que o APK devolve; pacotes: os já baixados (list); emUso: o id do código rodando.
async function abrir(t, { apk = build, pacotes = [], emUso = 'builtin', anunciado = anuncio }) {
  const contexto = await navegador.newContext({ viewport: { width: 500, height: 1000 }, locale: 'pt-BR' });
  t.after(() => contexto.close());
  await contexto.addInitScript(
    ([texto, baixados, atual]) => {
      window.chamadas = [];
      const plugin = (nome, resposta) => (opcoes) => {
        window.chamadas.push(opcoes === undefined ? [nome] : [nome, opcoes]);
        return Promise.resolve(resposta);
      };
      // Como o plugin: sem "raw", a lista sai das pastas em disco, e o pacote apagado ("deleted")
      // não tem pasta; com "raw", sai dos registros, que guardam o apagado.
      const listar = plugin('list');
      window.Capacitor = {
        isNativePlatform: () => true,
        Plugins: {
          CapacitorUpdater: {
            notifyAppReady: plugin('notifyAppReady', {}),
            list: (opcoes) =>
              listar(opcoes).then(() => ({
                bundles: opcoes?.raw ? baixados : baixados.filter((b) => b.status !== 'deleted'),
              })),
            current: plugin('current', { bundle: { id: atual }, native: '0.1.0' }),
            set: plugin('set'),
            reset: plugin('reset'),
            download: plugin('download', {}),
          },
          Carimbo: { doApk: plugin('doApk', { texto }) },
        },
      };
    },
    [`export const BUILD = Object.freeze(${JSON.stringify(apk)});\n`, pacotes, emUso],
  );
  const pedidos = [];
  await contexto.route('https://dante-138.github.io/**', (rota) => {
    pedidos.push(rota.request().url());
    return rota.fulfill({ json: anunciado, headers: { 'access-control-allow-origin': '*' } });
  });
  const pagina = await contexto.newPage();
  const erros = [];
  pagina.on('pageerror', (erro) => erros.push(`exceção: ${erro.message}`));
  await pagina.goto(url);
  return { pagina, pedidos, erros };
}

const esperarChamada = (pagina, nome) =>
  pagina.waitForFunction((n) => window.chamadas.some(([chamada]) => chamada === n), nome, ESPERA);
const chamadas = (pagina) => pagina.evaluate(() => window.chamadas);

test('atualização: anúncio mais novo para este APK é baixado, conferido pelo SHA-256', async (t) => {
  const { pagina, pedidos, erros } = await abrir(t, { anunciado: { ...anuncio, quando: MAIS_NOVO } });
  await esperarChamada(pagina, 'download');
  assert.deepEqual(await chamadas(pagina), [
    ['notifyAppReady'],
    ['doApk'],
    ['list', { raw: true }],
    ['current'],
    [
      'download',
      {
        url: `https://dante-138.github.io/app-foco/atualizacao/${anuncio.arquivo}`,
        version: `${MAIS_NOVO}-${anuncio.nativo}`,
        checksum: anuncio.sha256,
      },
    ],
  ]);
  assert.deepEqual(pedidos, [ENDERECO_DO_ANUNCIO]); // a política de segurança deixou passar
  assert.deepEqual(erros, []);
});

test('atualização: o pacote que falhou e foi apagado não é baixado de novo', async (t) => {
  const anunciado = { ...anuncio, quando: MAIS_NOVO };
  const falhou = { id: 'b7', version: `${MAIS_NOVO}-${anuncio.nativo}`, status: 'deleted' };
  const { pagina, pedidos, erros } = await abrir(t, { anunciado, pacotes: [falhou] });
  // Roda a atualização mais uma vez e espera o fim: o que ela não pediu até ali não vem mais.
  await pagina.evaluate(async () => (await import('./js/atualizador.js')).atualizar());
  assert.ok(pedidos.includes(ENDERECO_DO_ANUNCIO)); // leu o anúncio
  assert.ok(!(await chamadas(pagina)).some(([nome]) => nome === 'download'));
  assert.deepEqual(erros, []);
});

test('atualização: pacote já baixado e mais novo entra na abertura, sem ir à rede', async (t) => {
  const pacote = { id: 'b9', version: `${MAIS_NOVO}-${build.nativo}`, status: 'pending' };
  const { pagina, pedidos, erros } = await abrir(t, { pacotes: [pacote] });
  await esperarChamada(pagina, 'set');
  const feitas = await chamadas(pagina);
  assert.deepEqual(feitas.at(-1), ['set', { id: 'b9' }]);
  assert.deepEqual(feitas[0], ['notifyAppReady']);
  assert.deepEqual(pedidos, []);
  assert.deepEqual(erros, []);
});

test('atualização: APK mais novo que o pacote em uso volta ao código do APK', async (t) => {
  const velho = { id: 'b1', version: `${build.quando}-${build.nativo}`, status: 'success' };
  const { pagina, pedidos, erros } = await abrir(t, {
    apk: { ...build, quando: MAIS_NOVO },
    pacotes: [velho],
    emUso: 'b1',
  });
  await esperarChamada(pagina, 'reset');
  assert.deepEqual((await chamadas(pagina)).at(-1), ['reset']);
  assert.deepEqual(pedidos, []);
  assert.deepEqual(erros, []);
});
