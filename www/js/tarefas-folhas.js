// Folhas da aba Tarefas no desenho do Google Tasks: sem puxador, cantos grandes e opções em
// linhas altas. A mecânica (voltar do Android, fechar no fundo) é a de abrirFolha, em ui.js.

import { abrirFolha, h, icone } from './ui.js';

// Folha sem o topo da folha comum (puxador e título). classe: classes a mais no <dialog>.
// Devolve a função que fecha.
export function abrirFolhaTarefas({ corpo, classe = '', aoFechar, fecharNoFundo = true }) {
  const fechar = abrirFolha({ corpo, aoFechar, fecharNoFundo });
  const dialogo = corpo.closest('dialog');
  dialogo.classList.add('tasks-folha', ...classe.split(' ').filter(Boolean));
  dialogo.querySelector('.folha-topo')?.remove();
  return fechar;
}

// Lista de opções. Cada opção: { rotulo, acao, atual, desativado, dica }.
//   comMarca: reserva a coluna da marca à esquerda (o "Ordenar por" marca a escolhida ali).
//   dica: texto pequeno embaixo do rótulo (o motivo de a opção estar desativada).
export function folhaDeOpcoes({ titulo, opcoes, comMarca = false }) {
  const fechar = abrirFolhaTarefas({
    classe: 'tasks-opcoes',
    corpo: h(
      'div',
      { class: 'tasks-opcoes-corpo' },
      titulo ? h('h2', { class: 'tasks-opcoes-titulo' }, titulo) : null,
      opcoes.map((o) =>
        h(
          'button',
          {
            type: 'button',
            class: `tasks-opcao${comMarca ? ' com-marca' : ''}`,
            'aria-current': o.atual ? 'true' : null,
            // O nome é só o rótulo; a dica fica como descrição.
            'aria-label': o.dica ? o.rotulo : null,
            'aria-description': o.dica ?? null,
            disabled: Boolean(o.desativado),
            onclick: () => {
              fechar();
              o.acao();
            },
          },
          comMarca ? h('span', { class: 'tasks-opcao-marca' }, o.atual ? icone('check') : null) : null,
          h(
            'span',
            { class: 'tasks-opcao-texto' },
            h('span', {}, o.rotulo),
            o.dica ? h('small', {}, o.dica) : null,
          ),
        ),
      ),
    ),
  });
  return fechar;
}
