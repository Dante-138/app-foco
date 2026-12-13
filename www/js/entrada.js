// A porta da entrada de fora (texto compartilhado e atalhos do ícone): lê o endereço da página e
// escuta o evento foco:entrada, e abre a folha "Nova tarefa" preenchida. A regra do que vale está em
// nucleo/entrada.js. Nada é gravado aqui: a entrada só preenche a folha, e quem grava é o Salvar.

import { lerEntrada, separarEntrada } from './nucleo/entrada.js';
import { abrirNovaTarefa } from './tarefa-nova.js';

// A entrada que espera a tela ficar livre. A mais nova substitui a que esperava.
let esperando = null;
let vigia = null;

const telaLivre = () => document.querySelector('dialog[open]') === null;

function abrirSeLivre() {
  if (esperando === null || !telaLivre()) return;
  const entrada = esperando;
  esperando = null;
  vigia?.disconnect();
  // Para a aba Painel pelo mesmo caminho que o Painel usa para trocar de aba.
  document.dispatchEvent(new CustomEvent('foco:ir-para-aba', { detail: 'painel' }));
  abrirNovaTarefa({ noPainel: true, deFora: entrada });
}

function entregar(bruto) {
  const entrada = lerEntrada(bruto);
  if (entrada === null) return;
  esperando = entrada;
  // Com folha ou diálogo aberto, espera: o ui.js e a tela cheia tiram o <dialog> do corpo da
  // página na hora em que fecham (o evento "close" não borbulha e chega depois), então é a saída
  // dele do corpo que diz que a tela ficou livre.
  vigia ??= new MutationObserver(abrirSeLivre);
  vigia.observe(document.body, { childList: true });
  abrirSeLivre();
}

// Chamada uma vez, depois do primeiro desenho.
export function ligarEntrada() {
  document.addEventListener('foco:entrada', (e) => entregar(e.detail));

  const { bruto, resto } = separarEntrada(window.location.search);
  if (bruto === null) return;
  // O endereço sai limpo mesmo quando a entrada não vale: recarregar não tenta de novo. O estado do
  // histórico (a guarda das folhas), o hash e as chaves desconhecidas ficam como estavam.
  const { pathname, hash } = window.location;
  window.history.replaceState(window.history.state, '', `${pathname}${resto}${hash}`);
  entregar(bruto);
}
