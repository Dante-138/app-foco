// Ícones da lista de Ajustes que o resto do app não usa: desenhos próprios no mesmo estilo de traço
// dos de ui.js (área de 24 x 24). Os que já existem (paleta, sino, calendário) vêm de habito-icones.js.

import { h, svg } from './ui.js';
import { iconeHabito } from './habito-icones.js';

const FORMAS = {
  pausa: [
    ['circle', { cx: 12, cy: 12, r: 8.5 }],
    ['path', { d: 'M10 9v6M14 9v6' }],
  ],
  nuvem: [['path', { d: 'M7.5 18.5a4.2 4.2 0 0 1-.7-8.3A5.6 5.6 0 0 1 17.4 9a4.8 4.8 0 0 1-.4 9.5z' }]],
  dados: [
    ['ellipse', { cx: 12, cy: 6, rx: 7, ry: 3 }],
    ['path', { d: 'M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3' }],
  ],
  info: [
    ['circle', { cx: 12, cy: 12, r: 8.5 }],
    ['path', { d: 'M12 11v5.5M12 7.8v.1' }],
  ],
  direita: [['path', { d: 'M9.5 6.5l5.5 5.5-5.5 5.5' }]],
};

function desenho(nome, tam) {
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

// Ícone de cada seção, pelo id de nucleo/ajustes.js.
const DA_SECAO = {
  aparencia: () => iconeHabito('paleta'),
  notificacoes: () => iconeHabito('sino'),
  pausas: () => desenho('pausa', 24),
  agenda: () => iconeHabito('calendario'),
  sincronia: () => desenho('nuvem', 24),
  dados: () => desenho('dados', 24),
  sobre: () => desenho('info', 24),
};

export const iconeDaSecao = (id) => DA_SECAO[id]();
export const setaDaLinha = () => desenho('direita', 20);
