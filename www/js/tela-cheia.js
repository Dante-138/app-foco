// Tela cheia por cima do app (a tela do hábito e a edição, como as telas próprias do Loop): ocupa a
// tela toda, barra de abas inclusive, e o voltar do Android fecha a tela em vez de sair do app.
// É um <dialog> modal: o que abrir por cima dela (folha, janela, menu) fica na frente.

import { h, guardarVoltar, salvarAvisos } from './ui.js';

// rotulo: nome para o leitor de tela. conteudo: elementos da tela. aoFechar: depois de fechar.
// Devolve { dialogo, fechar }.
export function abrirTelaCheia({ rotulo, classe = '', conteudo, aoFechar }) {
  const dialogo = h('dialog', { class: `tela-cheia ${classe}`.trim(), 'aria-label': rotulo }, conteudo);
  document.body.append(dialogo);

  let tirarGuarda = () => {};
  let fechada = false;
  const fechar = () => {
    if (fechada) return;
    fechada = true;
    tirarGuarda();
    if (dialogo.open) dialogo.close();
    salvarAvisos(dialogo);
    dialogo.remove();
    aoFechar?.();
  };
  tirarGuarda = guardarVoltar(fechar);

  // Tecla Esc fecha na hora, pelo mesmo caminho.
  dialogo.addEventListener('cancel', (e) => {
    if (e.target !== dialogo) return;
    e.preventDefault();
    fechar();
  });

  dialogo.showModal();
  return { dialogo, fechar };
}
