import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { descreverBuild } from '../../www/js/nucleo/build.js';
import { BUILD } from '../../www/js/build-info.js';
import { momento, momentoDoCodigo, resumirNativo } from '../../tools/carimbar-build.mjs';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = join(RAIZ, 'tools', 'carimbar-build.mjs');
const rodar = (...argumentos) => spawnSync(process.execPath, [SCRIPT, ...argumentos], { encoding: 'utf8' });

test('carimbo do build: versão, commit e data; sem commit, é desenvolvimento', () => {
  assert.equal(
    descreverBuild({ versao: '0.1.0', commit: 'abc1234', data: '2026-11-14T03:05' }),
    'Versão 0.1.0 · abc1234 · 14/11/2026 03:05',
  );
  assert.equal(
    descreverBuild({ versao: '0.1.0', commit: 'abc1234+', data: null }),
    'Versão 0.1.0 · abc1234+',
  );
  assert.equal(
    descreverBuild({ versao: '0.1.0', commit: null, data: null }),
    'Versão 0.1.0 · desenvolvimento',
  );
  assert.equal(
    descreverBuild({ versao: '0.1.0', commit: null, data: '2026-11-14T03:05' }),
    'Versão 0.1.0 · desenvolvimento',
  );
});

test('o carimbo do repositório não tem commit, data, momento nem parte nativa; a versão é a do package.json', () => {
  const { version } = JSON.parse(readFileSync(join(RAIZ, 'package.json'), 'utf8'));
  assert.deepEqual({ ...BUILD }, { versao: version, commit: null, data: null, quando: null, nativo: null });
});

test('momento do build: UTC até o segundo, e a ordem do texto é a do tempo', () => {
  assert.equal(momento(new Date('2026-11-24T03:12:56.789Z')), '20261124T031256Z');
  assert.equal(momento(new Date('2026-11-24T00:00:00-03:00')), '20261124T030000Z');
  assert.ok(momento(new Date('2026-11-24T09:59:59Z')) < momento(new Date('2026-11-24T10:00:00Z')));
});

test('parte nativa: muda com o Android, a configuração ou um plugin; não com dependência de desenvolvimento', () => {
  const arvore = '100644 blob 1111111111111111111111111111111111111111\tandroid/app/build.gradle';
  const dependencias = { '@capacitor/core': '^8.6.2', '@capacitor/android': '^8.6.2' };
  const pacote = JSON.stringify({ dependencies: dependencias, devDependencies: { eslint: '^10.15.0' } });
  const trava = ({ core = '8.6.2', eslint = '10.15.0' } = {}) =>
    JSON.stringify({
      packages: {
        '': {},
        'node_modules/@capacitor/core': { version: core },
        'node_modules/@capacitor/android': { version: '8.6.2' },
        'node_modules/eslint': { version: eslint },
      },
    });
  const original = resumirNativo(arvore, pacote, trava());
  assert.match(original, /^[0-9a-f]{12}$/);
  assert.equal(resumirNativo(arvore, pacote, trava()), original);
  assert.equal(resumirNativo(arvore, pacote, trava({ eslint: '10.16.0' })), original);
  assert.notEqual(resumirNativo(arvore, pacote, trava({ core: '8.6.3' })), original);
  assert.notEqual(resumirNativo(arvore.replace('1111', '2222'), pacote, trava()), original);
  // Plugin novo muda a parte nativa, mesmo antes de entrar na trava.
  const comPlugin = JSON.stringify({ dependencies: { ...dependencias, novo: '1.0.0' } });
  assert.notEqual(resumirNativo(arvore, comPlugin, trava()), original);
  // A ordem das dependências no package.json não importa.
  const invertido = JSON.stringify({
    dependencies: { '@capacitor/android': '^8.6.2', '@capacitor/core': '^8.6.2' },
  });
  assert.equal(resumirNativo(arvore, invertido, trava()), original);
  assert.match(resumirNativo('', '{}', '{}'), /^[0-9a-f]{12}$/);
});

test('carimbar o build: regrava o arquivo de destino com versão, commit, data, momento e parte nativa', async (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'foco-build-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true, maxRetries: 3 }));
  const destino = join(pasta, 'build-info.mjs');
  writeFileSync(destino, readFileSync(join(RAIZ, 'www', 'js', 'build-info.js')));

  const antes = momento(new Date());
  const { status, stdout } = rodar(destino);
  const depois = momento(new Date());
  assert.equal(status, 0);
  assert.match(stdout, /^Carimbo do build: /);
  const { BUILD: carimbado } = await import(pathToFileURL(destino).href);
  assert.equal(carimbado.versao, BUILD.versao);
  assert.match(carimbado.commit, /^[0-9a-f]{7,}\+?$/);
  assert.match(carimbado.data, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  // No APK, o momento é o do build (o commit já passou).
  assert.ok(antes <= carimbado.quando && carimbado.quando <= depois, carimbado.quando);
  assert.match(carimbado.nativo, /^[0-9a-f]{12}$/);
  assert.match(descreverBuild(carimbado), /^Versão \S+ · [0-9a-f]{7,}\+? · \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);

  // Na publicação, é o do commit: refazer o build de um commit velho não o faz novo.
  const publicado = join(pasta, 'publicado.mjs');
  writeFileSync(publicado, readFileSync(join(RAIZ, 'www', 'js', 'build-info.js')));
  assert.equal(rodar('--publicacao', publicado).status, 0);
  const { BUILD: doPages } = await import(pathToFileURL(publicado).href);
  const doCommit = execFileSync('git', ['show', '-s', '--format=%ct', 'HEAD'], {
    cwd: RAIZ,
    encoding: 'utf8',
  });
  assert.equal(doPages.quando, momento(new Date(Number(doCommit) * 1000)));
  assert.equal(doPages.nativo, carimbado.nativo);
});

test('momento do código: a publicação leva a hora do commit; o APK, a do build se for depois', () => {
  const commit = new Date('2026-11-24T10:00:00Z');
  const depois = new Date('2026-11-24T12:30:00Z');
  const antes = new Date('2026-11-24T09:00:00Z');
  assert.equal(momentoDoCodigo(commit, depois, true), '20261124T100000Z');
  assert.equal(momentoDoCodigo(commit, depois, false), '20261124T123000Z');
  // Relógio da máquina atrasado: o APK não fica mais velho que o próprio commit.
  assert.equal(momentoDoCodigo(commit, antes, false), '20261124T100000Z');
});

test('carimbar o build: sem o arquivo de destino, avisa e sai com 1', () => {
  const { status, stderr } = rodar(join(tmpdir(), 'foco-build-nao-existe', 'build-info.js'));
  assert.equal(status, 1);
  assert.match(stderr, /Rode "npx cap sync android" antes\./);
});
