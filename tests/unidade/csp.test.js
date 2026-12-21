import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('a política de segurança deixa a página falar com o Firebase (o fetch fora do app depende disto)', () => {
  const html = readFileSync(new URL('../../www/index.html', import.meta.url), 'utf8');
  const conexao = html.match(/connect-src ([^;]*);/)?.[1].split(' ');
  assert.ok(conexao, 'a política tem connect-src');
  for (const origem of [
    'https://dante-138.github.io',
    'https://identitytoolkit.googleapis.com',
    'https://securetoken.googleapis.com',
    'https://firestore.googleapis.com',
  ]) {
    assert.ok(conexao.includes(origem), origem);
  }
});
