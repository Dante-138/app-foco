// O apoio dos testes abre a página de novo, do zero, quando a rede da máquina muda na carga. O
// Chrome não deixa simular ERR_NETWORK_CHANGED por rota, então o primeiro teste põe um erro
// qualquer na lista de ambiente do apoio; o segundo confere que, com a lista padrão, uma falha
// comum não é escondida.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botao, prepararNavegador, visivel } from './apoio.js';

// Aborta só a primeira requisição do módulo principal; as seguintes passam.
function abortarPrimeiraCargaDoApp() {
  const estado = { preparos: 0, abortadas: 0 };
  const preparar = async (contexto) => {
    estado.preparos += 1;
    await contexto.route('**/js/app.js', (rota) => {
      if (estado.abortadas === 0) {
        estado.abortadas += 1;
        return rota.abort('failed');
      }
      return rota.continue();
    });
  };
  return { estado, preparar };
}

const comListaDeTeste = prepararNavegador({ errosDeAmbiente: ['net::ERR_FAILED'] });

test('troca de rede na carga: abre de novo do zero e o app sobe limpo', async (t) => {
  const { estado, preparar } = abortarPrimeiraCargaDoApp();
  const { pagina, erros } = await comListaDeTeste(t, { preparar });

  await visivel(botao(pagina, 'Rotinas'));
  assert.deepEqual(erros, []);
  assert.equal(estado.abortadas, 1);
  assert.equal(estado.preparos, 2);
});

const padrao = prepararNavegador();

test('falha comum na carga não é escondida: abre uma vez só e a falha aparece', async (t) => {
  const { estado, preparar } = abortarPrimeiraCargaDoApp();
  const { erros } = await padrao(t, { preparar });

  assert.equal(estado.preparos, 1);
  assert.equal(estado.abortadas, 1);
  assert.notDeepEqual(erros, []);
});
