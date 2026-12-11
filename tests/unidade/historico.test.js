import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LIMITE_DO_HISTORICO,
  desfazer,
  historicoVazio,
  podeDesfazer,
  podeRefazer,
  refazer,
  registrar,
} from '../../www/js/nucleo/historico.js';

test('registrar guarda a foto de antes; a mesma foto seguida conta uma vez', () => {
  const vazio = historicoVazio();
  const um = registrar(vazio, 'a');
  assert.deepEqual(um, { passado: ['a'], futuro: [] });
  assert.equal(registrar(um, 'a'), um);
  assert.deepEqual(registrar(um, 'b'), { passado: ['a', 'b'], futuro: [] });
  assert.deepEqual(vazio, { passado: [], futuro: [] }); // o recebido não muda
});

test('desfazer volta a foto anterior e guarda a tela de agora para refazer', () => {
  const historico = registrar(registrar(historicoVazio(), 'a'), 'b');
  const passo = desfazer(historico, 'c');
  assert.deepEqual(passo, { historico: { passado: ['a'], futuro: ['c'] }, alvo: 'b' });
  const deVolta = refazer(passo.historico, 'b');
  assert.deepEqual(deVolta, { historico: { passado: ['a', 'b'], futuro: [] }, alvo: 'c' });
});

test('foto igual à tela não conta como passo; sem passo diferente, nada a fazer', () => {
  // A foto tirada ao focar um campo, sem nada digitado depois, é igual à tela.
  const historico = registrar(registrar(historicoVazio(), 'a'), 'b');
  assert.deepEqual(desfazer(historico, 'b'), { historico: { passado: [], futuro: ['b'] }, alvo: 'a' });
  assert.equal(desfazer(registrar(historicoVazio(), 'a'), 'a'), null);
  assert.equal(desfazer(historicoVazio(), 'a'), null);
  assert.equal(refazer(historicoVazio(), 'a'), null);
});

test('uma mudança nova apaga o que havia para refazer', () => {
  const { historico } = desfazer(registrar(historicoVazio(), 'a'), 'b');
  assert.deepEqual(historico.futuro, ['b']);
  assert.deepEqual(registrar(historico, 'a2'), { passado: ['a2'], futuro: [] });
});

test('pode desfazer e refazer só quando há passo diferente da tela', () => {
  const historico = registrar(historicoVazio(), 'a');
  assert.equal(podeDesfazer(historico, 'a'), false);
  assert.equal(podeDesfazer(historico, 'b'), true);
  assert.equal(podeRefazer(historico, 'b'), false);
  const { historico: depois } = desfazer(historico, 'b');
  assert.equal(podeRefazer(depois, 'a'), true);
  assert.equal(podeRefazer(depois, 'b'), false);
});

test('passado do limite, a foto mais antiga sai', () => {
  let historico = historicoVazio();
  for (let n = 0; n <= LIMITE_DO_HISTORICO; n += 1) historico = registrar(historico, `f${n}`);
  assert.equal(historico.passado.length, LIMITE_DO_HISTORICO);
  assert.equal(historico.passado[0], 'f1');
  assert.equal(historico.passado.at(-1), `f${LIMITE_DO_HISTORICO}`);
});
