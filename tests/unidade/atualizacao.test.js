import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FORMATO_DO_ANUNCIO,
  carimbado,
  escolherPacote,
  lerAnuncio,
  lerCarimbo,
  nomeDoPacote,
  precisaBaixar,
} from '../../www/js/nucleo/atualizacao.js';

const NATIVO = 'a1b2c3d4e5f6';
const OUTRO_NATIVO = '0123456789ab';
const apk = {
  versao: '0.1.0',
  commit: 'abc1234',
  data: '2026-11-24T10:00',
  quando: '20261124T130000Z',
  nativo: NATIVO,
};
const anuncio = {
  formato: FORMATO_DO_ANUNCIO,
  quando: '20261124T150000Z',
  nativo: NATIVO,
  versao: 'fadb3e24b764',
  arquivo: 'foco-fadb3e24b764.zip',
  sha256: 'c'.repeat(64),
};
const pacote = (id, quando, status = 'pending', nativo = NATIVO) => ({
  id,
  version: `${quando}-${nativo}`,
  status,
});

test('carimbado: só o build de verdade, com momento e parte nativa, pode se atualizar', () => {
  assert.equal(carimbado(apk), true);
  assert.equal(carimbado({ versao: '0.1.0', commit: null, data: null, quando: null, nativo: null }), false);
  assert.equal(carimbado({ ...apk, quando: '2026-11-24T13:00:00Z' }), false);
  assert.equal(carimbado({ ...apk, nativo: 'A1B2C3D4E5F6' }), false);
  assert.equal(carimbado({ ...apk, quando: 20261124 }), false);
  assert.equal(carimbado(null), false);
  assert.equal(carimbado(undefined), false);
});

test('lerCarimbo: lê o build-info.js gravado no build; outra coisa vira null', () => {
  const texto = `// Gerado por tools/carimbar-build.mjs no build. Não editar.\nexport const BUILD = Object.freeze(${JSON.stringify(apk)});\n`;
  assert.deepEqual(lerCarimbo(texto), apk);
  // O do repositório (sem momento nem parte nativa) não serve para atualizar.
  const repositorio = `export const BUILD = Object.freeze({"versao":"0.1.0","commit":null,"data":null,"quando":null,"nativo":null});`;
  assert.equal(lerCarimbo(repositorio), null);
  assert.equal(lerCarimbo('export const BUILD = Object.freeze({ versao: "0.1.0" });'), null); // não é JSON
  assert.equal(lerCarimbo('export const nada = 1;'), null);
  assert.equal(lerCarimbo(undefined), null);
});

test('lerAnuncio: confere cada campo e devolve só os que importam', () => {
  assert.deepEqual(lerAnuncio({ ...anuncio, extra: 'ignorado' }), {
    quando: anuncio.quando,
    nativo: anuncio.nativo,
    versao: anuncio.versao,
    arquivo: anuncio.arquivo,
    sha256: anuncio.sha256,
  });
  for (const estragado of [
    { ...anuncio, formato: 2 },
    { ...anuncio, quando: '2026-11-24' },
    { ...anuncio, nativo: 'curto' },
    { ...anuncio, versao: 'FADB3E24B764' },
    { ...anuncio, arquivo: 'foco-000000000000.zip' }, // outro zip que não o da versão
    { ...anuncio, arquivo: '../../outro/foco-fadb3e24b764.zip' },
    { ...anuncio, sha256: 'c'.repeat(63) },
  ]) {
    assert.equal(lerAnuncio(estragado), null, JSON.stringify(estragado));
  }
  assert.equal(lerAnuncio(null), null);
  assert.equal(lerAnuncio('texto'), null);
});

test('nomeDoPacote: momento e parte nativa, para a escolha da abertura não depender da rede', () => {
  assert.equal(nomeDoPacote(anuncio), `20261124T150000Z-${NATIVO}`);
});

test('escolherPacote: sem pacote baixado, fica o código do APK', () => {
  assert.equal(escolherPacote([], apk), 'builtin');
});

test('escolherPacote: o pacote baixado mais novo que o APK entra; entre vários, o mais novo', () => {
  assert.equal(escolherPacote([pacote('b1', '20261124T150000Z')], apk), 'b1');
  assert.equal(
    escolherPacote(
      [
        pacote('b1', '20261124T150000Z', 'success'),
        pacote('b3', '20261125T090000Z'),
        pacote('b2', '20261124T180000Z'),
      ],
      apk,
    ),
    'b3',
  );
});

test('escolherPacote: o APK mais novo que os pacotes baixados vale (APK de teste instalado por cima)', () => {
  assert.equal(escolherPacote([pacote('b1', '20261124T120000Z', 'success')], apk), 'builtin');
  assert.equal(escolherPacote([pacote('b1', apk.quando)], apk), 'builtin'); // empate: fica o APK
});

test('escolherPacote: pacote de outra parte nativa, com falha ou incompleto não entra', () => {
  const novo = '20261125T090000Z';
  for (const status of ['error', 'downloading', 'deleting', 'deleted']) {
    assert.equal(escolherPacote([pacote('b1', novo, status)], apk), 'builtin', status);
  }
  assert.equal(escolherPacote([pacote('b1', novo, 'success', OUTRO_NATIVO)], apk), 'builtin');
  assert.equal(escolherPacote([{ id: 'b1', version: '0.1.0', status: 'success' }], apk), 'builtin');
  // O que falhou não esconde um bom mais antigo.
  assert.equal(
    escolherPacote([pacote('ruim', novo, 'error'), pacote('bom', '20261124T150000Z', 'success')], apk),
    'bom',
  );
});

test('precisaBaixar: anúncio mais novo que o código em uso, para este APK, ainda não baixado', () => {
  assert.equal(precisaBaixar(anuncio, apk, apk, []), true);
  // Rodando um pacote já mais novo que o anúncio, ou o próprio anúncio: nada a baixar.
  assert.equal(precisaBaixar(anuncio, apk, { ...apk, quando: anuncio.quando }, []), false);
  assert.equal(precisaBaixar(anuncio, apk, { ...apk, quando: '20261125T000000Z' }, []), false);
});

test('precisaBaixar: outra parte nativa pede APK novo, e não baixa', () => {
  assert.equal(precisaBaixar({ ...anuncio, nativo: OUTRO_NATIVO }, apk, apk, []), false);
});

test('precisaBaixar: o que já foi baixado, ou falhou, não baixa de novo', () => {
  const nome = nomeDoPacote(anuncio);
  for (const status of ['pending', 'success', 'error', 'downloading', 'deleted']) {
    assert.equal(precisaBaixar(anuncio, apk, apk, [{ id: 'b1', version: nome, status }]), false, status);
  }
  assert.equal(precisaBaixar(anuncio, apk, apk, [pacote('velho', '20261124T140000Z')]), true);
});

test('precisaBaixar: sem anúncio válido, nada', () => {
  assert.equal(precisaBaixar(null, apk, apk, []), false);
});
