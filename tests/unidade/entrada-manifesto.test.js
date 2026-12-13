// O manifesto da versão web amarra as duas pontas da entrada de fora: os parâmetros do
// "Compartilhar" e os atalhos do ícone têm que ser o que a regra do núcleo entende.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LISTA_IDEIAS, LISTA_PROBLEMAS } from '../../www/js/nucleo/fluxo.js';
import { CAMPOS_DE_ENTRADA, MODO_TAREFA, lerEntrada, separarEntrada } from '../../www/js/nucleo/entrada.js';

const manifesto = JSON.parse(
  readFileSync(new URL('../../www/manifest.webmanifest', import.meta.url), 'utf8'),
);

test('compartilhar: o app recebe o texto por GET na raiz e cada parametro e um campo da entrada', () => {
  const alvo = manifesto.share_target;
  assert.equal(alvo.action, './');
  assert.equal(alvo.method, 'GET');
  assert.deepEqual(Object.keys(alvo.params).sort(), ['text', 'title', 'url']);
  for (const campo of Object.values(alvo.params)) {
    assert.ok(CAMPOS_DE_ENTRADA.includes(campo), `${campo} não é campo da entrada`);
  }
  // Fim a fim: o endereço que o sistema monta com esses nomes vira a folha preenchida.
  const { title, text, url } = alvo.params;
  const busca = new URLSearchParams({ [title]: 'Artigo', [text]: 'resumo', [url]: 'https://exemplo.test/a' });
  const { bruto } = separarEntrada(`?${busca}`);
  assert.deepEqual(lerEntrada(bruto), {
    modo: LISTA_IDEIAS,
    titulo: 'Artigo',
    notas: 'resumo\nhttps://exemplo.test/a',
    cortado: false,
  });
});

test('atalhos: Nova tarefa, Nova ideia e Novo problema, nessa ordem, cada um abrindo o modo do nome', () => {
  const esperado = [
    ['Nova tarefa', 'Tarefa', MODO_TAREFA],
    ['Nova ideia', 'Ideia', LISTA_IDEIAS],
    ['Novo problema', 'Problema', LISTA_PROBLEMAS],
  ];
  assert.deepEqual(
    manifesto.shortcuts.map((a) => [a.name, a.short_name]),
    esperado.map(([nome, curto]) => [nome, curto]),
  );
  manifesto.shortcuts.forEach((atalho, i) => {
    assert.ok(atalho.url.startsWith('./'), `${atalho.url} sai da raiz do app`);
    const { bruto, resto } = separarEntrada(new URL(atalho.url, 'https://exemplo.test/app/').search);
    assert.equal(resto, '');
    assert.equal(lerEntrada(bruto).modo, esperado[i][2], atalho.name);
    assert.deepEqual(
      atalho.icons.map((icone) => icone.src),
      ['icone-192.png'],
    );
  });
});
