// Deslizar a linha de uma tarefa para a direita conclui, como no Google Tasks: a linha acompanha o
// dedo, e o fundo mostra a marca. Soltar depois de um pedaço da largura conclui; antes, a linha
// volta. Só com o dedo (no mouse, arrastar é mudar a ordem). As regras do gesto estão em
// nucleo/tarefas-lista.js.
//
// O deslize entre abas (app.js) ouve o mesmo dedo no #conteudo. Quando o gesto foi da linha, o
// touchend dele é parado antes de chegar lá, para a aba não trocar junto.

import { comecouDeslize, concluiAoSoltar } from './nucleo/tarefas-lista.js';
import { arrastouAgora, h, icone } from './ui.js';

const SAIR_MS = 180; // a linha concluída sai pela direita
const VOLTAR_MS = 200; // a linha que não chegou volta ao lugar

const semMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// raiz: o #conteudo (fixo, ligar uma vez). linhas: seletor das linhas que deslizam. aoConcluir(id):
// recebe o data-id da linha que passou do ponto.
export function ligarDeslizeDasLinhas(raiz, { linhas, aoConcluir }) {
  let gesto = null; // { linha, x, y, ponteiro, ativo, dx }
  let pararToque = false;

  const deslocar = (linha, dx) => linha.style.setProperty('--deslize', `${dx}px`);

  const comecar = (linha) => {
    linha.classList.add('deslizando');
    linha.prepend(h('span', { class: 'tarefa-fundo', 'aria-hidden': 'true' }, icone('check')));
  };
  const desfazerVisual = (linha) => {
    linha.classList.remove('deslizando');
    linha.querySelector('.tarefa-fundo')?.remove();
    linha.style.removeProperty('--deslize');
  };

  raiz.addEventListener('pointerdown', (e) => {
    gesto = null;
    if (e.pointerType !== 'touch') return;
    const linha = e.target.closest(linhas);
    if (!linha || !raiz.contains(linha)) return;
    gesto = { linha, x: e.clientX, y: e.clientY, ponteiro: e.pointerId, ativo: false, dx: 0 };
  });

  raiz.addEventListener('pointermove', (e) => {
    if (!gesto || e.pointerId !== gesto.ponteiro) return;
    // A linha levantada para mudar de ordem não desliza.
    if (arrastouAgora()) {
      if (gesto.ativo) desfazerVisual(gesto.linha);
      gesto = null;
      return;
    }
    const dx = e.clientX - gesto.x;
    if (!gesto.ativo) {
      if (!comecouDeslize(dx, e.clientY - gesto.y)) return;
      gesto.ativo = true;
      comecar(gesto.linha);
    }
    gesto.dx = Math.max(0, dx);
    deslocar(gesto.linha, gesto.dx);
  });

  const terminar = (e) => {
    if (!gesto || e.pointerId !== gesto.ponteiro) return;
    const { linha, ativo, dx } = gesto;
    gesto = null;
    if (!ativo) return;
    pararToque = true;
    const largura = linha.offsetWidth;
    linha.classList.add('soltando');
    if (e.type === 'pointerup' && concluiAoSoltar(dx, largura)) {
      deslocar(linha, largura);
      setTimeout(() => aoConcluir(linha.dataset.id), semMovimento() ? 0 : SAIR_MS);
      return;
    }
    deslocar(linha, 0);
    setTimeout(
      () => {
        linha.classList.remove('soltando');
        desfazerVisual(linha);
      },
      semMovimento() ? 0 : VOLTAR_MS,
    );
  };
  raiz.addEventListener('pointerup', terminar);
  raiz.addEventListener('pointercancel', terminar);

  // Um toque novo começa sem a marca: se o anterior terminou cancelado (sem touchend), ela não
  // fica esperando para engolir o fim deste.
  window.addEventListener(
    'touchstart',
    () => {
      pararToque = false;
    },
    { capture: true, passive: true },
  );
  // O touchend vem depois do pointerup: na captura, antes de chegar ao #conteudo.
  window.addEventListener(
    'touchend',
    (e) => {
      if (!pararToque) return;
      pararToque = false;
      e.stopPropagation();
    },
    { capture: true },
  );
}
