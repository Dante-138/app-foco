// Calendário do mês: folha aberta pela data do Painel. A grade do mês, com a semana começando no
// domingo (como o Google Agenda em pt-BR), marcas pequenas em cada dia e, embaixo, a lista do
// dia tocado. Ali dá para concluir uma tarefa e abrir a folha dela; o resto é só leitura.
//
// O que cada dia tem vem de nucleo/calendario.js. Os eventos saem do cache da agenda
// (js/agenda.js): o calendário não pede nada à rede.

import { estado } from './store.js';
import { deIso, hoje } from './nucleo/datas.js';
import { doDia, doMes, mesDe, somaMeses } from './nucleo/calendario.js';
import { agendaGuardada, redeDisponivel } from './agenda.js';
import { concluirTarefa, editarTarefa } from './tarefas.js';
import { abrirFolha, h, icone, svg } from './ui.js';

const fmtMes = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const fmtDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtDiaCurto = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });
const SEMANA = [
  ['D', 'domingo'],
  ['S', 'segunda'],
  ['T', 'terça'],
  ['Q', 'quarta'],
  ['Q', 'quinta'],
  ['S', 'sexta'],
  ['S', 'sábado'],
];
const MARCAS_POR_TIPO = 3; // pontos de evento e círculos de tarefa em cada dia; o resto vira "+"

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function dadosDoApp() {
  const { eventos, calendarios } = agendaGuardada();
  const { tarefas, rotinas, habitos, registros, pausas } = estado;
  return { eventos, calendarios, tarefas, rotinas, habitos, registros, pausas };
}

// Setas do cabeçalho, no traço dos ícones do app.
function seta(caminho) {
  return h(
    'span',
    { class: 'icone' },
    svg(
      'svg',
      {
        viewBox: '0 0 24 24',
        width: 24,
        height: 24,
        fill: 'none',
        stroke: 'currentColor',
        'stroke-width': 2,
        'stroke-linecap': 'round',
        'stroke-linejoin': 'round',
        'aria-hidden': 'true',
      },
      svg('path', { d: caminho }),
    ),
  );
}

// A fração dos hábitos feitos num anel pequeno, como o do Loop.
function anelDosHabitos(fracao, tam) {
  const raio = 5;
  const volta = 2 * Math.PI * raio;
  const circulo = { cx: 7, cy: 7, r: raio, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.5 };
  return svg(
    'svg',
    { class: 'cal-anel', viewBox: '0 0 14 14', width: tam, height: tam, 'aria-hidden': 'true' },
    svg('circle', { ...circulo, 'stroke-opacity': 0.25 }),
    fracao > 0
      ? svg('circle', {
          ...circulo,
          'stroke-dasharray': `${(fracao * volta).toFixed(2)} ${volta.toFixed(2)}`,
          transform: 'rotate(-90 7 7)',
        })
      : null,
  );
}

// O que o leitor de tela fala de um dia da grade.
function rotuloDoDia(celula) {
  const eventos = celula.agenda.filter((item) => item.tipo === 'evento').length;
  const tarefas = celula.agenda.length - eventos;
  return [
    `${fmtDiaCurto.format(deIso(celula.dia))}${celula.hoje ? ', hoje' : ''}`,
    eventos ? plural(eventos, 'evento', 'eventos') : null,
    tarefas ? plural(tarefas, 'tarefa', 'tarefas') : null,
    celula.rotina ? `rotina ${celula.rotina.nome}` : null,
    celula.fracao === null ? null : `hábitos ${Math.round(celula.fracao * 100)}%`,
  ]
    .filter(Boolean)
    .join(', ');
}

function marcasDoDia(celula) {
  const eventos = celula.agenda.filter((item) => item.tipo === 'evento');
  const tarefas = celula.agenda.filter((item) => item.tipo === 'tarefa');
  const sobra = Math.max(eventos.length - MARCAS_POR_TIPO, 0) + Math.max(tarefas.length - MARCAS_POR_TIPO, 0);
  return h(
    'span',
    { class: 'cal-marcas', 'aria-hidden': 'true' },
    eventos
      .slice(0, MARCAS_POR_TIPO)
      .map((evento) => h('span', { class: 'cal-evento', style: { color: `var(--cor-${evento.cor})` } })),
    tarefas
      .slice(0, MARCAS_POR_TIPO)
      .map((tarefa) => h('span', { class: `cal-tarefa${tarefa.feita ? ' feita' : ''}` })),
    sobra ? h('span', { class: 'cal-mais' }, '+') : null,
    celula.fracao === null ? null : anelDosHabitos(celula.fracao, 10),
  );
}

// Toda linha da lista do dia tem a mesma forma: uma marca na coluna da esquerda (onde fica o
// círculo da tarefa) e, ao lado, o título e uma linha menor.
function linhaSoDeLeitura(marca, titulo, sub, classe = '') {
  return h(
    'li',
    { class: `tarefa ${classe}`.trim() },
    h('span', { class: 'cal-lado', 'aria-hidden': 'true' }, marca),
    h(
      'div',
      { class: 'cal-corpo' },
      h('span', { class: 'tarefa-titulo' }, titulo),
      h('span', { class: 'tarefa-sub' }, sub),
    ),
  );
}

const linhaDoEvento = (evento) =>
  linhaSoDeLeitura(
    h('span', { class: 'cal-evento grande', style: { color: `var(--cor-${evento.cor})` } }),
    evento.titulo,
    `${evento.hora ?? 'dia inteiro'} · ${evento.calendario}`,
  );

function linhaDaTarefa(item) {
  const tarefa = estado.tarefas.find((t) => t.id === item.id);
  return h(
    'li',
    { class: `tarefa${item.feita ? ' feita' : ''}` },
    h(
      'button',
      {
        type: 'button',
        class: 'tarefa-check',
        role: 'checkbox',
        'aria-checked': String(item.feita),
        'aria-label': `${item.feita ? 'Concluída' : 'Concluir'}: ${item.titulo}`,
        'aria-disabled': item.feita ? 'true' : null,
        onclick: () => concluirTarefa(tarefa),
      },
      item.feita ? icone('check') : h('span', { class: 'circulo' }),
    ),
    h(
      'button',
      { type: 'button', class: 'tarefa-corpo', onclick: () => editarTarefa(tarefa) },
      h('span', { class: 'tarefa-titulo' }, item.titulo),
      h('span', { class: 'tarefa-sub' }, item.hora ? `${item.hora} · tarefa` : 'tarefa'),
    ),
  );
}

const linhaDaRotina = (rotina) =>
  linhaSoDeLeitura(icone('rotinas', { tam: 22 }), rotina.nome, 'rotina do dia');

const linhaDoHabito = (habito) =>
  linhaSoDeLeitura(
    h('span', { class: 'cal-bola', style: { color: `var(--cor-${habito.cor})` } }),
    habito.nome,
    habito.feito ? 'hábito feito' : 'hábito não feito',
    habito.feito ? 'cal-feito' : '',
  );

// A lista do dia escolhido: eventos e tarefas em ordem de horário; depois a rotina e os hábitos.
function listaDoDia(dia) {
  const { agenda, rotina, habitos } = doDia(dadosDoApp(), dia, hoje());
  const linhas = [
    ...agenda.map((item) => (item.tipo === 'evento' ? linhaDoEvento(item) : linhaDaTarefa(item))),
    rotina ? linhaDaRotina(rotina) : null,
    ...habitos.map(linhaDoHabito),
  ].filter(Boolean);
  return h(
    'section',
    { class: 'cal-dia', 'aria-label': `Dia ${fmtDiaCurto.format(deIso(dia))}` },
    h('h3', { class: 'grupo-titulo' }, fmtDia.format(deIso(dia))),
    redeDisponivel()
      ? null
      : h('p', { class: 'tarefa-sub cal-aviso' }, 'A agenda e o clima funcionam no app Android.'),
    linhas.length
      ? h('ul', { class: 'cal-lista' }, linhas)
      : h('p', { class: 'tarefa-sub cal-aviso' }, 'Nada neste dia.'),
  );
}

function celulaDoDia(celula, escolhido, escolher) {
  return h(
    'button',
    {
      type: 'button',
      class: `cal-celula${celula.foraDoMes ? ' fora' : ''}${celula.hoje ? ' hoje' : ''}`,
      'aria-label': rotuloDoDia(celula),
      'aria-pressed': String(celula.dia === escolhido),
      'aria-current': celula.hoje ? 'date' : null,
      onclick: () => escolher(celula.dia),
    },
    h('span', { class: 'cal-numero', 'aria-hidden': 'true' }, String(Number(celula.dia.slice(8)))),
    h('span', { class: 'cal-nome-rotina', 'aria-hidden': 'true' }, celula.rotina?.nome ?? ''),
    marcasDoDia(celula),
  );
}

// Abre a folha no mês de hoje, com hoje escolhido.
export function abrirCalendario() {
  let escolhido = hoje();
  let mes = mesDe(escolhido);
  const corpo = h('div', { class: 'calendario' });

  const escolher = (dia) => {
    escolhido = dia;
    mes = mesDe(dia);
    desenhar();
  };
  const mudarMes = (passo) => {
    mes = somaMeses(mes, passo);
    escolhido = mes === mesDe(hoje()) ? hoje() : `${mes}-01`;
    desenhar();
  };

  function desenhar() {
    const semanas = doMes(dadosDoApp(), mes, hoje());
    corpo.replaceChildren(
      h(
        'div',
        { class: 'cal-cabecalho' },
        h(
          'button',
          { type: 'button', class: 'botao-icone', 'aria-label': 'Mês anterior', onclick: () => mudarMes(-1) },
          seta('M14.5 6l-6 6 6 6'),
        ),
        h('h3', { class: 'cal-mes', 'aria-live': 'polite' }, fmtMes.format(deIso(`${mes}-01`))),
        h(
          'button',
          { type: 'button', class: 'botao-icone', 'aria-label': 'Próximo mês', onclick: () => mudarMes(1) },
          seta('M9.5 6l6 6-6 6'),
        ),
      ),
      h(
        'div',
        { class: 'cal-grade', role: 'group', 'aria-label': 'Dias do mês' },
        SEMANA.map(([letra, nome]) => h('abbr', { class: 'cal-semana', title: nome }, letra)),
        semanas.flat().map((celula) => celulaDoDia(celula, escolhido, escolher)),
      ),
      listaDoDia(escolhido),
    );
    // O aviso com "Desfazer" (ui.js) nasce no body, que fica inerte atrás da folha modal: sem
    // isto, o "Desfazer" de uma tarefa concluída aqui ficava atrás do véu, sem dar para tocar.
    // Concluir redesenha o app, então a cada redesenho o aviso passa para dentro da folha.
    corpo.closest('dialog')?.append(...document.querySelectorAll('body > .aviso'));
  }

  // Concluir ou editar uma tarefa redesenha o app: a folha acompanha enquanto está aberta.
  document.addEventListener('foco:redesenhar', desenhar);
  desenhar();
  abrirFolha({
    titulo: 'Calendário',
    corpo,
    aoFechar: () => {
      document.removeEventListener('foco:redesenhar', desenhar);
      // A folha já saiu da página: o aviso que estava nela volta para o body e segue valendo.
      document.body.append(...corpo.closest('dialog').querySelectorAll('.aviso'));
    },
  });
}
