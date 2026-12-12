import { test } from 'node:test';
import assert from 'node:assert/strict';
import { abrirComRedeEstavel, ehErroDeAmbiente, TENTATIVAS } from '../../tools/rede-dos-testes.mjs';

const TROCA = 'net::ERR_NETWORK_CHANGED';
const GOTO_CAIU = `page.goto: ${TROCA} at http://localhost:1/`;

// Monta um "tentar" que devolve ou lança o que a lista disser, uma entrada por tentativa.
function montar(...passos) {
  const chamadas = [];
  const desfeitos = [];
  const avisos = [];
  const tentar = (n) => {
    chamadas.push(n);
    const passo = passos[chamadas.length - 1];
    if (passo instanceof Error) throw passo;
    return passo;
  };
  const opcoes = {
    desfazer: (resultado) => desfeitos.push(resultado),
    avisar: (n, texto) => avisos.push([n, texto]),
  };
  return { tentar, opcoes, chamadas, desfeitos, avisos };
}

test('primeira tentativa limpa: devolve o resultado, uma chamada, sem aviso', async () => {
  const limpo = { falhas: [] };
  const { tentar, opcoes, chamadas, desfeitos, avisos } = montar(limpo);
  assert.equal(await abrirComRedeEstavel(tentar, opcoes), limpo);
  assert.deepEqual(chamadas, [1]);
  assert.deepEqual(desfeitos, []);
  assert.deepEqual(avisos, []);
});

test('o goto lança troca de rede e depois dá certo: devolve o segundo resultado e avisa uma vez', async () => {
  const limpo = { falhas: [] };
  const { tentar, opcoes, chamadas, desfeitos, avisos } = montar(new Error(GOTO_CAIU), limpo);
  assert.equal(await abrirComRedeEstavel(tentar, opcoes), limpo);
  assert.deepEqual(chamadas, [1, 2]);
  assert.deepEqual(desfeitos, []);
  assert.deepEqual(avisos, [[1, GOTO_CAIU]]);
});

test('a carga devolve troca de rede em falhas: desfaz o primeiro resultado e devolve o segundo', async () => {
  const meio = { falhas: [TROCA] };
  const limpo = { falhas: [] };
  const { tentar, opcoes, desfeitos, avisos } = montar(meio, limpo);
  assert.equal(await abrirComRedeEstavel(tentar, opcoes), limpo);
  assert.deepEqual(desfeitos, [meio]);
  assert.equal(avisos.length, 1);
});

test('erro comum lançado é relançado na hora, sem tentar de novo', async () => {
  for (const mensagem of [
    'page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:1/',
    'Timeout 5000ms exceeded',
  ]) {
    const { tentar, opcoes, chamadas, avisos } = montar(new Error(mensagem), { falhas: [] });
    await assert.rejects(abrirComRedeEstavel(tentar, opcoes), { message: mensagem });
    assert.deepEqual(chamadas, [1]);
    assert.deepEqual(avisos, []);
  }
});

test('falhas comuns de requisição voltam como vieram, sem tentar de novo', async () => {
  const comuns = { falhas: ['net::ERR_ABORTED', 'net::ERR_FAILED'] };
  const { tentar, opcoes, chamadas, desfeitos, avisos } = montar(comuns, { falhas: [] });
  assert.equal(await abrirComRedeEstavel(tentar, opcoes), comuns);
  assert.deepEqual(chamadas, [1]);
  assert.deepEqual(desfeitos, []);
  assert.deepEqual(avisos, []);
});

test('troca de rede em todas as tentativas: lança depois de exatamente as tentativas e desfaz cada resultado', async () => {
  const a = { falhas: [TROCA] };
  const b = { falhas: ['net::ERR_ABORTED', TROCA] };
  const c = { falhas: [TROCA] };
  const { tentar, opcoes, chamadas, desfeitos, avisos } = montar(a, b, c, { falhas: [] });
  await assert.rejects(abrirComRedeEstavel(tentar, opcoes), /a rede mudou em 3 tentativas seguidas/);
  assert.deepEqual(chamadas, [1, 2, 3]);
  assert.deepEqual(desfeitos, [a, b, c]);
  assert.equal(avisos.length, 2);
});

test('troca de rede lançada em todas as tentativas: lança sem desfazer nada e respeita "tentativas"', async () => {
  const { tentar, opcoes, chamadas, desfeitos } = montar(new Error(TROCA), new Error(TROCA), { falhas: [] });
  await assert.rejects(
    abrirComRedeEstavel(tentar, { ...opcoes, tentativas: 2 }),
    /a rede mudou em 2 tentativas/,
  );
  assert.deepEqual(chamadas, [1, 2]);
  assert.deepEqual(desfeitos, []);
});

test('sem dizer "tentativas", o limite é o TENTATIVAS do módulo', async () => {
  const chamadas = [];
  const tentar = (n) => {
    chamadas.push(n);
    return { falhas: [TROCA] };
  };
  await assert.rejects(abrirComRedeEstavel(tentar), {
    message: `a rede mudou em ${TENTATIVAS} tentativas seguidas: ${TROCA}`,
  });
  assert.equal(chamadas.length, TENTATIVAS);
});

test('o que foi lançado sem ser um erro é relançado como veio', async () => {
  for (const lancado of [null, undefined, 'texto solto']) {
    const tentar = () => {
      throw lancado;
    };
    await assert.rejects(abrirComRedeEstavel(tentar), (recebido) => recebido === lancado);
  }
});

test('sem desfazer nem avisar, tenta de novo do mesmo jeito', async () => {
  const limpo = { falhas: [] };
  const { tentar } = montar({ falhas: [TROCA] }, limpo);
  assert.equal(await abrirComRedeEstavel(tentar), limpo);
});

test('a lista de erros pode ser trocada', async () => {
  const limpo = { falhas: [] };
  const { tentar, opcoes, chamadas } = montar({ falhas: ['net::ERR_FAILED'] }, limpo);
  assert.equal(await abrirComRedeEstavel(tentar, { ...opcoes, erros: ['net::ERR_FAILED'] }), limpo);
  assert.deepEqual(chamadas, [1, 2]);
});

test('ehErroDeAmbiente: basta um erro da lista aparecer no texto, e lista vazia não casa nada', () => {
  const lista = [TROCA, 'net::ERR_FAILED'];
  assert.equal(ehErroDeAmbiente('net::ERR_FAILED', lista), true);
  assert.equal(ehErroDeAmbiente(GOTO_CAIU, lista), true);
  assert.equal(ehErroDeAmbiente('net::ERR_ABORTED', lista), false);
  assert.equal(ehErroDeAmbiente(TROCA, []), false);
});

test('ehErroDeAmbiente: só a troca de rede conta', () => {
  assert.equal(ehErroDeAmbiente(TROCA), true);
  assert.equal(ehErroDeAmbiente(GOTO_CAIU), true);
  assert.equal(ehErroDeAmbiente('net::ERR_INTERNET_DISCONNECTED'), false);
  assert.equal(ehErroDeAmbiente('net::ERR_ABORTED'), false);
  assert.equal(ehErroDeAmbiente(''), false);
  assert.equal(ehErroDeAmbiente(undefined), false);
});
