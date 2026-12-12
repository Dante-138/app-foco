// Seção "Sincronizar com o Google Drive" dos Ajustes: entrar, sair, estado e "Sincronizar agora".

import { h } from './ui.js';
import { descreverSituacao, ERRO, textoSemSincronia } from './nucleo/sincronia-drive.js';
import {
  aoMudarSituacao,
  entrar,
  sair,
  sincroDisponivel,
  sincronizar,
  situacaoDaSincronia,
} from './sincronia-drive.js';

const TITULO = 'Sincronizar com o Google Drive';

export function secaoDeSincronia() {
  if (!sincroDisponivel()) {
    return h(
      'div',
      { class: 'rotulo' },
      TITULO,
      h('p', { class: 'dica' }, textoSemSincronia(window.Capacitor?.isNativePlatform?.() === true)),
    );
  }

  const situacao = h('p', { class: 'dica', role: 'status' });
  const botoes = h('div', { class: 'linha-botoes inicio' });
  const botao = (rotulo, aoClicar) =>
    h('button', { type: 'button', class: 'botao contorno', onclick: aoClicar }, rotulo);

  const desenhar = () => {
    const s = situacaoDaSincronia();
    situacao.textContent = descreverSituacao(s);
    botoes.replaceChildren(
      ...(s.ligada
        ? [
            s.erro === ERRO.ENTRAR ? botao('Entrar de novo', entrar) : null,
            botao('Sincronizar agora', sincronizar),
            botao('Sair', sair),
          ]
        : [botao('Entrar', entrar)]),
    );
  };
  desenhar();

  const secao = h(
    'div',
    { class: 'rotulo' },
    TITULO,
    botoes,
    situacao,
    h('p', { class: 'dica' }, 'Os mesmos dados do Foco Web, guardados na pasta oculta do app no seu Drive.'),
  );
  const parar = aoMudarSituacao(() => {
    if (secao.isConnected) desenhar();
    else parar();
  });
  return secao;
}
