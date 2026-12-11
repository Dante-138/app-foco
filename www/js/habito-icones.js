// Ícones das telas de hábitos que o resto do app não usa: desenhos próprios no mesmo estilo de
// traço dos ícones de ui.js (área de 24 x 24), para as barras e a tela do hábito no jeito do Loop.

import { h, svg } from './ui.js';

const FORMAS = {
  voltar: [['path', { d: 'M19 12H5M11 6l-6 6 6 6' }]],
  paleta: [
    [
      'path',
      {
        d: 'M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1-1.6-1-2.6 0-.9.7-1.5 1.7-1.5h2.2a3.8 3.8 0 0 0 3.8-3.8C20.5 6.6 16.7 3.5 12 3.5z',
      },
    ],
    ['circle', { cx: 7.8, cy: 11, r: 1.2, fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: 10, cy: 7.3, r: 1.2, fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: 14.6, cy: 7.3, r: 1.2, fill: 'currentColor', stroke: 'none' }],
  ],
  calendario: [
    ['rect', { x: 4, y: 5.5, width: 16, height: 14.5, rx: 2 }],
    ['path', { d: 'M4 10h16M8.5 3.5v4M15.5 3.5v4' }],
  ],
  sino: [
    ['path', { d: 'M6.5 16.5v-5.5a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z' }],
    ['path', { d: 'M10 20.5a2.2 2.2 0 0 0 4 0' }],
  ],
  seta: [['path', { d: 'M10 7l5 5-5 5', fill: 'currentColor' }]],
  triangulo: [['path', { d: 'M7.5 10l4.5 4.5 4.5-4.5z', fill: 'currentColor' }]],
};

export function iconeHabito(nome, { tam = 24 } = {}) {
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
