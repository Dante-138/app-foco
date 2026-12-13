import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FOLGA, primeiros } from '../../www/js/nucleo/primeiros.js';

const numerico = (a, b) => a - b;
const porChave = (a, b) => a.chave - b.chave;

// Sequência de inteiros de 0 a modulo - 1 por uma conta fixa (gerador congruencial), sem Math.random.
function embaralhado(quantidade, modulo) {
  const itens = [];
  let estado = 12345;
  for (let i = 0; i < quantidade; i += 1) {
    estado = (estado * 1103515245 + 12345) % 2147483648;
    itens.push(estado % modulo);
  }
  return itens;
}

const esperado = (itens, comparar, limite) => [...itens].sort(comparar).slice(0, limite);

function guardar(itens, comparar, limite) {
  const guarda = primeiros(comparar, limite);
  for (const item of itens) guarda.incluir(item);
  return guarda;
}

const LIMITE = 10;
const MUITOS = LIMITE + FOLGA * 4 + 7;

test('menos itens que o limite: devolve todos, em ordem', () => {
  const itens = [5, 3, 9, 1];
  assert.deepEqual(guardar(itens, numerico, LIMITE).emOrdem(), [1, 3, 5, 9]);
});

test('exatamente o limite: devolve todos, em ordem', () => {
  const itens = embaralhado(LIMITE, 1000);
  assert.deepEqual(guardar(itens, numerico, LIMITE).emOrdem(), esperado(itens, numerico, LIMITE));
});

test('muito mais que limite e folga: igual a ordenar tudo e cortar', async (t) => {
  const crescente = Array.from({ length: MUITOS }, (_, i) => i);
  const sequencias = {
    crescente,
    decrescente: [...crescente].reverse(),
    embaralhada: embaralhado(MUITOS, 1_000_000),
    'com repetidos': embaralhado(MUITOS, 50),
  };
  for (const [nome, itens] of Object.entries(sequencias)) {
    await t.test(nome, () => {
      assert.deepEqual(guardar(itens, numerico, LIMITE).emOrdem(), esperado(itens, numerico, LIMITE));
    });
  }
});

test('empates saem na ordem de chegada, também em cima do corte', async (t) => {
  const comChave = (chaves) => chaves.map((chave, n) => ({ chave, n }));
  const casos = {
    'todos iguais': comChave(Array.from({ length: MUITOS }, () => 1)),
    'poucas chaves': comChave(embaralhado(MUITOS, 3)),
    'chaves decrescentes com repetição': comChave(
      Array.from({ length: MUITOS }, (_, i) => Math.floor((MUITOS - i) / 7)),
    ),
  };
  for (const [nome, itens] of Object.entries(casos)) {
    await t.test(nome, () => {
      const obtido = guardar(itens, porChave, LIMITE).emOrdem();
      assert.deepEqual(obtido, esperado(itens, porChave, LIMITE));
    });
  }
  const iguais = guardar(casos['todos iguais'], porChave, LIMITE).emOrdem();
  assert.deepEqual(
    iguais.map((item) => item.n),
    [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  );
});

test('entrada decrescente: guarda no máximo limite mais folga e volta ao limite no corte', () => {
  const guarda = primeiros(numerico, LIMITE);
  const vistos = [];
  for (let i = MUITOS; i > 0; i -= 1) {
    guarda.incluir(i);
    vistos.push(guarda.guardados());
  }
  assert.equal(Math.max(...vistos), LIMITE + FOLGA);
  const aoMaximo = vistos.indexOf(LIMITE + FOLGA);
  assert.equal(vistos[aoMaximo + 1], LIMITE);
});

test('depois de cheio, item que não vem antes do corte não é guardado', () => {
  const guarda = primeiros(porChave, LIMITE);
  for (let i = 0; i <= LIMITE + FOLGA; i += 1) guarda.incluir({ chave: i, n: i });
  assert.equal(guarda.guardados(), LIMITE);
  guarda.incluir({ chave: 100_000, n: -1 }); // depois do corte
  guarda.incluir({ chave: LIMITE - 1, n: -2 }); // empata com o corte e chegou depois
  assert.equal(guarda.guardados(), LIMITE);
  guarda.incluir({ chave: 0, n: -3 }); // antes do corte
  assert.equal(guarda.guardados(), LIMITE + 1);
  const ordem = guarda.emOrdem();
  assert.equal(ordem.length, LIMITE);
  assert.deepEqual(
    ordem.map((item) => item.n),
    [0, -3, 1, 2, 3, 4, 5, 6, 7, 8],
  );
});

test('emOrdem com a lista no limite já fixa o corte', () => {
  const guarda = guardar([5, 4, 3], numerico, 3);
  assert.deepEqual(guarda.emOrdem(), [3, 4, 5]);
  guarda.incluir(9);
  guarda.incluir(5);
  assert.equal(guarda.guardados(), 3);
  guarda.incluir(1);
  assert.deepEqual(guarda.emOrdem(), [1, 3, 4]);
});

test('emOrdem com menos itens que o limite não cria corte: os que chegam depois entram', () => {
  const itens = embaralhado(MUITOS, 1_000_000).map((chave, n) => ({ chave, n }));
  const guarda = primeiros(porChave, LIMITE);
  for (const item of itens.slice(0, 4)) guarda.incluir(item);
  assert.deepEqual(guarda.emOrdem(), esperado(itens.slice(0, 4), porChave, LIMITE));
  for (const item of itens.slice(4)) guarda.incluir(item);
  assert.deepEqual(guarda.emOrdem(), esperado(itens, porChave, LIMITE));
});

test('limite 0: não guarda nada', () => {
  const guarda = primeiros(numerico, 0);
  for (let i = 0; i < FOLGA * 2; i += 1) {
    guarda.incluir(i);
    assert.equal(guarda.guardados(), 0);
  }
  assert.deepEqual(guarda.emOrdem(), []);
  assert.equal(guarda.guardados(), 0);
});

test('emOrdem com menos itens que o limite devolve cópia: mexer nela não muda o guardado', () => {
  const guarda = guardar([3, 1, 2], numerico, LIMITE);
  const primeira = guarda.emOrdem();
  primeira.push(99);
  primeira.reverse();
  assert.equal(guarda.guardados(), 3);
  assert.deepEqual(guarda.emOrdem(), [1, 2, 3]);
});

test('emOrdem duas vezes: listas iguais e objetos diferentes; mexer na lista não muda o guardado', () => {
  const guarda = guardar(embaralhado(100, 1000), numerico, LIMITE);
  const primeira = guarda.emOrdem();
  const segunda = guarda.emOrdem();
  assert.deepEqual(primeira, segunda);
  assert.notEqual(primeira, segunda);
  primeira.length = 0;
  assert.equal(guarda.guardados(), LIMITE);
  assert.deepEqual(guarda.emOrdem(), segunda);
});
