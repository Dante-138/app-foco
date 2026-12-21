import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gunzipSync, gzipSync } from 'node:zlib';
import { comprimir, compressaoDisponivel, descomprimir } from '../../www/js/compressao.js';
import { deBase64, paraBase64 } from '../../www/js/nucleo/firebase.js';

// Texto grande, com acento, emoji e pouca repetição (o arquivo real tem uns 2,8 MB).
function textoGrande(minimo) {
  const partes = [];
  let tamanho = 0;
  for (let i = 0; tamanho < minimo; i += 1) {
    const parte = `{"id":"item-${i}","titulo":"Ação ${i * 7919} é coração ☕ 日本","n":${(i * 2_654_435_761) % 1_000_003}}`;
    partes.push(parte);
    tamanho += parte.length;
  }
  return partes.join(',');
}

test('a plataforma sabe comprimir', () => {
  assert.equal(compressaoDisponivel(), true);
});

test('ida e volta com texto de 3 MB e acentos: gzip, base64 e de volta, igual ao original', async () => {
  const texto = textoGrande(3_000_000);
  assert.ok(texto.length >= 3_000_000);
  const bytes = await comprimir(texto);
  assert.ok(bytes.length < texto.length / 2, 'comprimiu');
  // É gzip de verdade: o zlib do Node abre.
  assert.equal(gunzipSync(bytes).toString('utf8'), texto);
  const volta = deBase64(paraBase64(bytes));
  assert.equal(await descomprimir(volta), texto);
  // E o gzip que o Node faz, o app abre.
  assert.equal(await descomprimir(new Uint8Array(gzipSync(Buffer.from(texto, 'utf8')))), texto);
});

test('texto pequeno com acento e texto vazio voltam iguais', async () => {
  for (const texto of ['', 'a', 'Ação, coração, pão ☕ 日本 😀']) {
    assert.equal(await descomprimir(await comprimir(texto)), texto);
  }
});

test('o que não é gzip inteiro de UTF-8 vale como null, sem lançar', async () => {
  const bom = await comprimir('dados de teste, dados de teste, dados de teste');
  assert.equal(await descomprimir(new Uint8Array(0)), null);
  assert.equal(await descomprimir(new Uint8Array([1, 2, 3, 4])), null);
  assert.equal(await descomprimir(bom.slice(0, bom.length - 5)), null, 'cortado');
  // gzip que abre, mas não é UTF-8.
  assert.equal(await descomprimir(new Uint8Array(gzipSync(Buffer.from([0xff, 0xfe, 0xfd])))), null);
});
