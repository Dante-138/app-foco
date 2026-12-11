// Ícones da aba Rotinas que o resto do app não usa: desenhos próprios, no traço dos ícones de
// ui.js (área de 24 x 24, linha de 2), para a nota e a lista de notas parecidas com as do Keep.

import { h, svg } from './ui.js';

const FORMAS = {
  voltar: [['path', { d: 'M19.5 12H5M11 5.5L4.5 12l6.5 6.5' }]],
  lixeira: [['path', { d: 'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 11v5M14 11v5' }]],
  caixaMais: [
    ['rect', { x: 4, y: 4, width: 16, height: 16, rx: 2.5 }],
    ['path', { d: 'M12 8.5v7M8.5 12h7' }],
  ],
  copiar: [
    ['rect', { x: 8.5, y: 8.5, width: 11.5, height: 11.5, rx: 2 }],
    ['path', { d: 'M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5' }],
  ],
};

export function iconeDaRotina(nome, { tam = 24 } = {}) {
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
