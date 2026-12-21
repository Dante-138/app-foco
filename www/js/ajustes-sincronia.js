// Página "Sincronia" dos Ajustes (Firebase): entrar com e-mail e senha, sair, estado e
// "Sincronizar agora". Sem elemento form: a política de segurança da página não deixa enviar
// formulário (form-action 'none'), então o botão e a tecla Enter chamam o código.

import { h } from './ui.js';
import { descreverSituacao, textoSemSincronia } from './nucleo/sincronia-firebase.js';
import {
  aoMudarSituacao,
  contaAtual,
  entrar,
  sair,
  sincroDisponivel,
  sincronizar,
  situacaoDaSincronia,
} from './sincronia-firebase.js';

const botao = (rotulo, aoClicar, extra = {}) =>
  h('button', { type: 'button', class: 'botao contorno', onclick: aoClicar, ...extra }, rotulo);

function camposDeEntrada(situacao) {
  const email = h('input', {
    type: 'email',
    class: 'entrada',
    autocomplete: 'username',
    inputmode: 'email',
    autocapitalize: 'off',
  });
  const senha = h('input', {
    type: 'password',
    class: 'entrada',
    autocomplete: 'current-password',
    autocapitalize: 'off',
  });
  const enviar = botao('Entrar', () => tentarEntrar());
  function tentarEntrar() {
    if (enviar.disabled) return;
    enviar.disabled = true;
    const digitado = senha.value;
    senha.value = '';
    entrar(email.value.trim(), digitado).finally(() => {
      enviar.disabled = false;
    });
  }
  const aoApertar = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    tentarEntrar();
  };
  email.addEventListener('keydown', aoApertar);
  senha.addEventListener('keydown', aoApertar);
  const rotulado = (texto, entrada) => h('label', { class: 'rotulo' }, texto, entrada);
  return h(
    'div',
    { class: 'folha-form' },
    rotulado('E-mail', email),
    rotulado('Senha', senha),
    h('div', { class: 'linha-botoes inicio' }, enviar),
    situacao,
  );
}

export function paginaDeSincronia() {
  if (!sincroDisponivel()) {
    return h('div', { class: 'ajuste-pagina' }, h('p', { class: 'dica' }, textoSemSincronia()));
  }

  const situacao = h('p', { class: 'dica', role: 'status' });
  const corpo = h('div', { class: 'ajuste-pagina' });
  const apoio = h('p', { class: 'dica' }, 'Os mesmos dados do Foco Web, guardados na sua conta do Firebase.');
  let dentro = null;

  const desenhar = () => {
    const s = situacaoDaSincronia();
    situacao.textContent = descreverSituacao(s);
    if (s.ligada === dentro) return;
    dentro = s.ligada;
    corpo.replaceChildren(
      ...(s.ligada
        ? [
            h('p', { class: 'dica' }, `Conectado como ${contaAtual()}`),
            h(
              'div',
              { class: 'linha-botoes inicio' },
              botao('Sincronizar agora', sincronizar),
              botao('Sair', sair),
            ),
            situacao,
            apoio,
          ]
        : [camposDeEntrada(situacao), apoio]),
    );
  };
  desenhar();

  const parar = aoMudarSituacao(() => {
    if (corpo.isConnected) desenhar();
    else parar();
  });
  return corpo;
}
