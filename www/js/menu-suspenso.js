// Menu suspenso, como o do Android (o filtro e o ⋮ do Loop): abre colado ao botão que o chamou,
// por cima da barra, e fecha no toque fora dele ou no voltar. É uma janela de ui.js (abrirJanela),
// então usa a mesma guarda do botão voltar das folhas.
//
// Cada item: { rotulo, acao } e, se for o caso:
//   marcado (verdadeiro ou falso): caixa de marcar à direita, como "Ocultar arquivado";
//   atual (verdadeiro ou falso):   a opção escolhida entre várias (Ordenar);
//   submenu: () => itens            troca o menu pelos itens do submenu (Ordenar >).

import { h, icone, abrirJanela } from './ui.js';
import { iconeHabito } from './habito-icones.js';

const MARGEM = 4; // px entre o menu e a borda da tela

function papel(opcao) {
  if (opcao.marcado != null) return 'menuitemcheckbox';
  if (opcao.atual != null) return 'menuitemradio';
  return 'menuitem';
}

// aria-checked em texto: h() pula o atributo com valor false.
function marcacao(opcao) {
  const valor = opcao.marcado ?? opcao.atual;
  return valor == null ? null : String(valor);
}

function marcaDoItem(opcao) {
  if (opcao.submenu) return iconeHabito('seta', { tam: 20 });
  if (opcao.marcado == null) return null;
  return h(
    'span',
    { class: `menu-suspenso-caixa${opcao.marcado ? ' marcada' : ''}`, 'aria-hidden': 'true' },
    opcao.marcado ? icone('check', { tam: 16 }) : null,
  );
}

export function abrirMenuSuspenso(ancora, itens, { rotulo }) {
  const lista = h('div', { class: 'menu-suspenso-lista', role: 'menu', 'aria-label': rotulo });
  let fechar = () => {};

  const desenhar = (opcoes) => {
    lista.replaceChildren(
      ...opcoes.map((opcao) =>
        h(
          'button',
          {
            type: 'button',
            class: 'menu-suspenso-item',
            role: papel(opcao),
            'aria-checked': marcacao(opcao),
            'aria-haspopup': opcao.submenu ? 'menu' : null,
            onclick: () => {
              if (opcao.submenu) {
                desenhar(opcao.submenu());
                return;
              }
              fechar();
              opcao.acao();
            },
          },
          h('span', {}, opcao.rotulo),
          marcaDoItem(opcao),
        ),
      ),
    );
  };
  desenhar(itens);

  fechar = abrirJanela({ rotulo, ancora, corpo: lista });
  const dialogo = lista.closest('dialog');
  dialogo.classList.add('menu-suspenso');
  posicionar(dialogo, ancora);
  return fechar;
}

// Por cima do botão: o canto de cima do menu no canto de cima do botão, a borda direita na dele
// (sem sair da tela). Sem espaço embaixo, sobe o necessário.
function posicionar(dialogo, ancora) {
  const alvo = ancora.getBoundingClientRect();
  const largura = dialogo.offsetWidth;
  const altura = dialogo.offsetHeight;
  const esquerda = Math.min(Math.max(alvo.right - largura, MARGEM), window.innerWidth - largura - MARGEM);
  const topo = Math.max(MARGEM, Math.min(alvo.top, window.innerHeight - altura - MARGEM));
  dialogo.style.setProperty('left', `${esquerda}px`);
  dialogo.style.setProperty('top', `${topo}px`);
  dialogo.style.setProperty('transform-origin', `${alvo.right - esquerda}px 0`);
}
