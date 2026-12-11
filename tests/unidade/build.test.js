import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { descreverBuild } from '../../www/js/nucleo/build.js';
import { BUILD } from '../../www/js/build-info.js';
import { carimbado } from '../../www/js/nucleo/atualizacao.js';
import { lerArgumentos, momento, momentoDoCodigo, resumirNativo } from '../../tools/carimbar-build.mjs';

const RAIZ = fileURLToPath(new URL('../..', import.meta.url));
const SCRIPT = join(RAIZ, 'tools', 'carimbar-build.mjs');
const rodar = (...argumentos) => spawnSync(process.execPath, [SCRIPT, ...argumentos], { encoding: 'utf8' });
const maisNovo = (a, b) => (a > b ? a : b);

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
  const copiar = (nome) => {
    const arquivo = join(pasta, nome);
    writeFileSync(arquivo, readFileSync(join(RAIZ, 'www', 'js', 'build-info.js')));
    return arquivo;
  };
  const ler = async (arquivo) => (await import(pathToFileURL(arquivo).href)).BUILD;
  const segundos = execFileSync('git', ['show', '-s', '--format=%ct', 'HEAD'], {
    cwd: RAIZ,
    encoding: 'utf8',
  });
  const doCommit = momento(new Date(Number(segundos) * 1000));

  const destino = copiar('build-info.mjs');
  const antes = momento(new Date());
  const { status, stdout } = rodar(destino);
  const depois = momento(new Date());
  assert.equal(status, 0);
  assert.match(stdout, /^Carimbo do build: /);
  const doApk = await ler(destino);
  assert.equal(doApk.versao, BUILD.versao);
  assert.match(doApk.commit, /^[0-9a-f]{7,}\+?$/);
  assert.match(doApk.data, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  // No APK de teste, o momento é o do build, ou o do commit se o relógio da máquina estiver atrás.
  assert.ok(
    maisNovo(antes, doCommit) <= doApk.quando && doApk.quando <= maisNovo(depois, doCommit),
    doApk.quando,
  );
  assert.match(doApk.nativo, /^[0-9a-f]{12}$/);
  assert.ok(carimbado(doApk));
  assert.match(descreverBuild(doApk), /^Versão \S+ · [0-9a-f]{7,}\+? · \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);

  // Na publicação e no release, é o do commit: refazer o build de um commit velho não o faz novo.
  const publicado = copiar('publicado.mjs');
  assert.equal(rodar('--hora-do-commit', publicado).status, 0);
  const doPages = await ler(publicado);
  assert.equal(doPages.quando, doCommit);
  assert.equal(doPages.nativo, doApk.nativo);

  // No APK de PR, nem momento nem parte nativa: o atualizador não age.
  const doPr = copiar('pr.mjs');
  const pr = rodar('--sem-atualizacao', doPr);
  assert.equal(pr.status, 0);
  const semAtualizacao = await ler(doPr);
  assert.deepEqual(
    { ...semAtualizacao, commit: doApk.commit, data: doApk.data },
    { ...doApk, quando: null, nativo: null },
  );
  assert.equal(carimbado(semAtualizacao), false);
  assert.match(pr.stdout, /\(sem atualização pela internet\)$/m);
});

test('carimbar o build: argumento que não é um uso válido avisa e sai com 2, sem gravar', (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'foco-build-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true, maxRetries: 3 }));
  const destino = join(pasta, 'build-info.mjs');
  const original = readFileSync(join(RAIZ, 'www', 'js', 'build-info.js'), 'utf8');
  writeFileSync(destino, original);
  const { status, stderr } = rodar('--publicacao', destino);
  assert.equal(status, 2);
  assert.match(stderr, /^Uso: node tools\/carimbar-build\.mjs /);
  assert.equal(readFileSync(destino, 'utf8'), original);
});

test('argumentos do carimbo: uma opção conhecida e um destino, no máximo', () => {
  assert.deepEqual(lerArgumentos([]), { modo: 'build', destino: null });
  assert.deepEqual(lerArgumentos(['saida.js']), { modo: 'build', destino: 'saida.js' });
  assert.deepEqual(lerArgumentos(['--hora-do-commit', 'saida.js']), { modo: 'commit', destino: 'saida.js' });
  assert.deepEqual(lerArgumentos(['saida.js', '--sem-atualizacao']), {
    modo: 'sem-atualizacao',
    destino: 'saida.js',
  });
  assert.equal(lerArgumentos(['--publicacao']), null);
  assert.equal(lerArgumentos(['--hora-do-commit', '--sem-atualizacao']), null);
  assert.equal(lerArgumentos(['--hora-do-commit', '--hora-do-commit']), null);
  assert.equal(lerArgumentos(['a.js', 'b.js']), null);
  assert.equal(lerArgumentos(['--__proto__']), null);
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
