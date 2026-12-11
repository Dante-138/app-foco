// Ícones próprios da aba Tarefas, no mesmo traço dos de ui.js (24 x 24, linha de 2 px, pontas
// redondas). Desenhos simples do Foco, no estilo dos ícones do Material.

import { h, svg } from './ui.js';

const FORMAS = {
  // Duas setas, uma subindo e outra descendo: mudar a ordem da lista.
  ordenar: [['path', { d: 'M8 19V5M4.5 8.5L8 5l3.5 3.5M16 5v14M12.5 15.5L16 19l3.5-3.5' }]],
  // Linhas de texto: os detalhes da tarefa.
  detalhes: [['path', { d: 'M4 7h16M4 12h16M4 17h11' }]],
  relogio: [
    ['circle', { cx: 12, cy: 12, r: 8.5 }],
    ['path', { d: 'M12 7.5V12l3 2' }],
  ],
  // Seta que desce e vira para a direita: subtarefa.
  subtarefa: [['path', { d: 'M7 4.5V12a3 3 0 0 0 3 3h9.5M16 11.5l3.5 3.5-3.5 3.5' }]],
  voltar: [['path', { d: 'M19.5 12h-15M11 5.5L4.5 12l6.5 6.5' }]],
  // Triângulo cheio, apontando para baixo: abre a lista de opções.
  triangulo: [['path', { d: 'M7.5 10h9L12 14.5z', fill: 'currentColor' }]],
  repetir: [
    ['path', { d: 'M16.5 3l3 3-3 3M4.5 11V10a4 4 0 0 1 4-4h11' }],
    ['path', { d: 'M7.5 21l-3-3 3-3M19.5 13v1a4 4 0 0 1-4 4h-11' }],
  ],
};

export function iconeTarefas(nome, { tam = 24 } = {}) {
  return h(
    'span',
    { class: 'icone' },
    svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: tam,
        height: tam,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      },
      ...FORMAS[nome].map(([tag, atributos]) => svg(tag, atributos)),
    ),
  );
}
