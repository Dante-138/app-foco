// Aba Rotinas, como o Google Keep: cada rotina é uma nota de lista. A aba mostra as notas em
// cartões, com a busca no alto, no lugar do topo do app; tocar no cartão abre a nota
// (rotina-nota.js), segurar seleciona e arrastar muda a ordem. O + cria uma nota nova. As marcas
// valem para o dia corrente e zeram sozinhas no dia seguinte.

import { estado, salvar, marcasDeHoje } from './store.js';
import { uid } from './nucleo/ids.js';
import { hoje } from './nucleo/datas.js';
import { reordenar } from './nucleo/reordenar.js';
import { abrirRotinaDoDia, rotinaDoDia } from './nucleo/rotina-do-dia.js';
import { combinaComABusca, emOrdemDeCartoes, previa } from './nucleo/nota-lista.js';
import { alternarMarca, copiarRotina, desfazerUltimaMarca, excluirRotinas } from './rotina-acoes.js';
import { abrirNota, desenharNota, fecharNota, notaAberta } from './rotina-nota.js';
import { iconeDaRotina } from './rotina-icones.js';
import { abrirAjustes } from './ajustes.js';
import { h, icone, aoSegurar, estadoVazio, guardarVoltar, redesenhar, reordenavel } from './ui.js';

const conteudo = () => document.getElementById('conteudo');

// ---------------------------------------------------------------- busca

// Busca do Keep: filtra os cartões pelo nome e pelo texto das linhas enquanto se digita. Os
// cartões que não combinam só se escondem: o campo não é redesenhado e não perde o cursor.
let termo = '';

function aplicarBusca() {
  const raiz = conteudo();
  let algum = false;
  for (const el of raiz.querySelectorAll('.notas > li[data-id]')) {
    const rotina = estado.rotinas.find((r) => r.id === el.dataset.id);
    const combina = Boolean(rotina) && combinaComABusca(rotina, termo);
    el.hidden = !combina;
    algum ||= combina;
  }
  raiz.querySelector('.notas-grupo')?.toggleAttribute('hidden', !algum);
  raiz.querySelector('.notas-nada')?.toggleAttribute('hidden', algum);
}

function barraDeBusca() {
  const campo = h('input', {
    type: 'search',
    class: 'busca-campo',
    value: termo,
    placeholder: 'Pesquisar nas rotinas',
    enterKeyHint: 'search',
    autocomplete: 'off',
    'aria-label': 'Pesquisar nas rotinas',
  });
  const limpar = h(
    'button',
    {
      type: 'button',
      class: 'botao-icone',
      'aria-label': 'Limpar a pesquisa',
      hidden: !termo,
      onclick: () => {
        termo = '';
        campo.value = '';
        limpar.hidden = true;
        aplicarBusca();
        campo.focus();
      },
    },
    icone('x'),
  );
  campo.addEventListener('input', () => {
    termo = campo.value;
    limpar.hidden = !termo;
    aplicarBusca();
  });
  // A busca é o topo da aba, como no Keep: o título e a engrenagem do topo do app somem nesta tela
  // (rotinas.css), e os Ajustes ficam à direita da busca, onde o Keep põe a conta.
  return h(
    'div',
    { class: 'notas-topo busca-notas' },
    h('div', { class: 'busca-pilula' }, campo, limpar),
    h(
      'button',
      { type: 'button', class: 'botao-icone busca-ajustes', 'aria-label': 'Ajustes', onclick: abrirAjustes },
      icone('ajustes'),
    ),
  );
}

// ------------------------------------------------------------- seleção

// Segurar um cartão seleciona, como no Keep: o alto da tela vira a barra de ação da seleção e,
// enquanto houver seleção, tocar num cartão marca ou desmarca em vez de abrir. O voltar do Android
// desfaz a seleção. A tela muda no lugar, sem redesenhar: o cartão segurado pode estar no dedo.
const selecionadas = new Set();
let tirarGuardaDaSelecao = null;

function atualizarSelecao() {
  const raiz = conteudo();
  for (const el of raiz.querySelectorAll('.notas > li[data-id]')) {
    const selecionada = selecionadas.has(el.dataset.id);
    el.classList.toggle('selecionada', selecionada);
    const toque = el.querySelector('.nota-toque');
    if (selecionadas.size) toque.setAttribute('aria-pressed', String(selecionada));
    else toque.removeAttribute('aria-pressed');
  }
  raiz.querySelector('.notas-topo')?.replaceWith(topoDaLista());
}

function limparSelecao() {
  selecionadas.clear();
  tirarGuardaDaSelecao?.();
  tirarGuardaDaSelecao = null;
  atualizarSelecao();
}

function selecionar(id, selecionada) {
  if (selecionada) selecionadas.add(id);
  else selecionadas.delete(id);
  if (!selecionadas.size) {
    limparSelecao();
    return;
  }
  tirarGuardaDaSelecao ??= guardarVoltar(limparSelecao);
  atualizarSelecao();
}

const selecionadasNaOrdem = () => estado.rotinas.filter((r) => selecionadas.has(r.id));

function barraDeSelecao() {
  const n = selecionadas.size;
  return h(
    'div',
    { class: 'notas-topo selecao-notas' },
    h(
      'button',
      { type: 'button', class: 'botao-icone', 'aria-label': 'Cancelar a seleção', onclick: limparSelecao },
      icone('x'),
    ),
    h('span', { class: 'selecao-conta', 'aria-live': 'polite' }, String(n)),
    h('span', { class: 'espaco' }),
    h(
      'button',
      {
        type: 'button',
        class: 'botao-icone',
        'aria-label': 'Fazer uma cópia',
        disabled: n !== 1,
        onclick: () => {
          const [rotina] = selecionadasNaOrdem();
          limparSelecao();
          copiarRotina(rotina);
          redesenhar();
        },
      },
      iconeDaRotina('copiar'),
    ),
    h(
      'button',
      {
        type: 'button',
        class: 'botao-icone',
        'aria-label': 'Excluir',
        onclick: () => {
          const lista = selecionadasNaOrdem();
          limparSelecao();
          excluirRotinas(lista);
        },
      },
      iconeDaRotina('lixeira'),
    ),
  );
}

const topoDaLista = () => (selecionadas.size ? barraDeSelecao() : barraDeBusca());

// --------------------------------------------------------------- cartões

function linhaDaPrevia(linha) {
  return h(
    'span',
    { class: `previa-linha${linha.marcada ? ' feita' : ''}`, 'data-nivel': String(linha.nivel) },
    h('span', { class: 'previa-caixa' }, linha.marcada ? icone('check', { tam: 12 }) : null),
    h('span', { class: 'previa-texto' }, linha.texto),
  );
}

function tocarNoCartao(rotina) {
  if (selecionadas.size) selecionar(rotina.id, !selecionadas.has(rotina.id));
  else abrirNota(rotina);
}

// Cartão do Keep: título, as primeiras linhas com a caixa e o recuo dos subitens, "..." quando
// corta, "Mais N itens marcados" e o marcador. doDia: a rotina do dia, primeiro na lista.
function cartao(rotina, doDia) {
  const { linhas, cortou, marcados } = previa(
    rotina.itens,
    new Set(marcasDeHoje()[rotina.id] ?? []),
    estado.marcadosNoFim,
  );
  const selecionada = selecionadas.has(rotina.id);
  const toque = h(
    'button',
    {
      type: 'button',
      class: 'nota-toque',
      'aria-label': rotina.nome,
      'aria-pressed': selecionadas.size ? String(selecionada) : null,
      onclick: () => tocarNoCartao(rotina),
    },
    h('span', { class: 'nota-cartao-titulo' }, rotina.nome),
    linhas.length ? h('span', { class: 'nota-previa' }, linhas.map(linhaDaPrevia)) : null,
    cortou ? h('span', { class: 'nota-previa-mais' }, '...') : null,
    marcados
      ? h(
          'span',
          { class: 'nota-cartao-marcados' },
          `Mais ${marcados} ${marcados === 1 ? 'item marcado' : 'itens marcados'}`,
        )
      : null,
    h('span', { class: 'nota-marcador' }, 'Rotinas'),
  );
  aoSegurar(toque, () => selecionar(rotina.id, true));
  const classes = ['nota-cartao'];
  if (doDia) classes.push('do-dia');
  if (selecionada) classes.push('selecionada');
  return h('li', { class: classes.join(' '), 'data-id': rotina.id }, toque);
}

// Segurar e arrastar um cartão muda a ordem das rotinas. A rotina do dia fica primeiro: não sai
// do lugar e nenhuma passa para antes dela.
function aoSoltarCartao(ids) {
  const doDia = rotinaDoDia(estado.rotinas, hoje());
  estado.rotinas = reordenar(
    estado.rotinas,
    ids.filter((id) => id !== doDia?.id),
  );
  salvar();
  redesenhar();
}

function desenharLista(raiz) {
  for (const id of selecionadas) if (!estado.rotinas.some((r) => r.id === id)) selecionadas.delete(id);
  if (!selecionadas.size && tirarGuardaDaSelecao) limparSelecao();
  if (!estado.rotinas.length) {
    raiz.replaceChildren(
      topoDaLista(),
      estadoVazio('Nenhuma rotina ainda', 'Toque em + para criar a primeira.'),
    );
    return;
  }
  const doDia = rotinaDoDia(estado.rotinas, hoje());
  raiz.replaceChildren(
    topoDaLista(),
    h('h2', { class: 'notas-grupo' }, 'Fixadas'),
    h(
      'ul',
      { class: 'notas' },
      emOrdemDeCartoes(estado.rotinas, doDia?.id).map((rotina) => cartao(rotina, rotina === doDia)),
    ),
    h('p', { class: 'notas-nada', hidden: true }, 'Nenhuma rotina encontrada'),
  );
  aplicarBusca();
}

// O arraste mora no #conteudo, que é o mesmo em todas as abas: liga uma vez só.
let arrasteLigado = false;

function render(raiz) {
  if (!arrasteLigado) {
    reordenavel(raiz, {
      linhas: '.notas > li[data-id]',
      pega: '.nota-cartao:not(.do-dia) > .nota-toque',
      alvos: () => '.nota-cartao:not(.do-dia)',
      aoSoltar: aoSoltarCartao,
    });
    arrasteLigado = true;
  }
  const nota = notaAberta();
  if (nota) {
    desenharNota(raiz, nota);
    return;
  }
  document.body.classList.remove('nota-aberta');
  desenharLista(raiz);
}

// O + da aba cria uma nota de lista nova, no alto, e já abre com o cursor no título.
function novaRotina() {
  if (selecionadas.size) limparSelecao();
  const nova = {
    id: uid(),
    nome: '',
    diasDaSemana: [],
    itens: [{ id: uid(), tipo: 'item', texto: '', hora: null, habitoId: null }],
  };
  estado.rotinas.unshift(nova);
  abrirNota(nova, { nova: true });
}

// Ao abrir o app e ao virar o dia: a rotina do dia da semana passa a ser a do Painel, uma vez
// por dia (nucleo/rotina-do-dia.js). Quem chama redesenha depois. Só grava quando ela mudou:
// abrir o app sem tocar em nada continua sem gravar nada.
export function conferirRotinaDoDia() {
  const antes = estado.rotinaAtiva;
  abrirRotinaDoDia(estado, hoje());
  if (estado.rotinaAtiva !== antes) salvar();
}

// ---------------------------------------------------------------- Painel

// O Painel marca itens da rotina pelo mesmo caminho da nota (marca, hábito ligado e desfazer).
export function alternarItemDaRotina(rotina, item) {
  alternarMarca(rotina, item);
  redesenhar();
}

// Botão flutuante do Painel: desfazer a última marca da rotina do Painel, enquanto houver marca.
export function desfazerMarcaDoPainel() {
  const ativa = estado.rotinas.find((r) => r.id === estado.rotinaAtiva);
  if (!ativa || !marcasDeHoje()[ativa.id]?.length) return null;
  return { icone: 'desfazer', rotulo: 'Desfazer a última marca', acao: () => desfazerUltimaMarca(ativa) };
}

// "Ver rotina completa" no Painel: abre a nota da rotina na aba Rotinas.
export function verRotinaCompleta(rotina) {
  abrirNota(rotina);
  document.dispatchEvent(new CustomEvent('foco:ir-para-aba', { detail: 'rotinas' }));
}

export const rotinas = {
  id: 'rotinas',
  titulo: 'Rotinas',
  rotuloAdicionar: 'Nova rotina',
  render,
  aoAdicionar: novaRotina,
  // Sair da aba fecha a nota aberta (arrumada, como no voltar) e desfaz a seleção e a busca.
  aoSair: () => {
    if (notaAberta()) fecharNota();
    if (selecionadas.size) limparSelecao();
    termo = '';
  },
};
