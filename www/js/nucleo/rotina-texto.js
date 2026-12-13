// Conversão entre o texto do editor de rotinas e a lista de itens.
// A rotina é editada como texto puro, igual a uma nota: uma linha por item,
// "# Nome" abre uma seção e um horário no começo da linha (22:30) é opcional.

import { uid } from './ids.js';
import { LIMITES } from './esquema.js';

// Restos de checklist colado de outro app, removidos do começo da linha:
// caixa "[ ]" ou "[x]", símbolos de caixa, e marcador de lista seguido de
// espaço ou sozinho na linha. Repete até não sobrar nenhum, para cobrir o
// "- [ ] item" do Markdown. "-5 graus" e "*importante*" ficam intactos:
// colado ao texto, o hífen ou o asterisco não é marcador.
const MARCADOR = /^(?:\[[ xX]?\]\s*|[☐☑✓✔]\s*|[-*•](?:\s+|$))/;
const HORARIO = /^(\d{1,2}):(\d{2})\s+(.+)$/;

function semMarcadores(linha) {
  let texto = linha.trim();
  while (MARCADOR.test(texto)) texto = texto.replace(MARCADOR, '');
  return texto;
}

function linhaParaItem(linha) {
  let texto = semMarcadores(linha);
  if (!texto) return null;

  if (texto.startsWith('#')) {
    texto = texto
      .replace(/^#+\s*/, '')
      .slice(0, LIMITES.textoItem)
      .trim();
    return texto ? { tipo: 'secao', texto, hora: null } : null;
  }

  const m = texto.match(HORARIO);
  if (m && Number(m[1]) < 24 && Number(m[2]) < 60) {
    const resto = m[3]
      .replace(/^[-–—]\s*/, '')
      .slice(0, LIMITES.textoItem)
      .trim();
    if (resto) return { tipo: 'item', texto: resto, hora: `${m[1].padStart(2, '0')}:${m[2]}` };
  }
  return { tipo: 'item', texto: texto.slice(0, LIMITES.textoItem).trim(), hora: null };
}

// Uma linha da nota, como na lista do Google Keep: o texto aparece inteiro, com o horário no
// começo, e não numa coluna à parte. Os avisos e o Painel continuam lendo o horário guardado.
export const textoDaLinha = (item) => (item.hora ? `${item.hora} ${item.texto}` : item.texto);

// O caminho de volta, para a linha editada na nota: um horário no começo ("8:00 Acordar") vira o
// horário do item e o resto, o texto, sem mais nada mudar (quem limpa é o fim da edição).
// Sem horário válido, o texto fica inteiro e o item fica sem horário.
export function lerLinha(texto) {
  const m = texto.match(HORARIO);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return { hora: null, texto };
  return { hora: `${m[1].padStart(2, '0')}:${m[2]}`, texto: m[3] };
}

// Agrupa o que ficou sem par pela âncora: o id do último com par antes dele (null no começo).
// Devolve ancora -> posições, na ordem da lista.
function trechos(lista, idDoPar) {
  const grupos = new Map();
  let ancora = null;
  lista.forEach((valor, n) => {
    const id = idDoPar(valor, n);
    if (id !== null) ancora = id;
    else grupos.set(ancora, [...(grupos.get(ancora) ?? []), n]);
  });
  return grupos;
}

// Reaproveita o id de quem manteve o item, para a edição não apagar as marcas de hoje nem a
// ligação com um hábito. Dois passos: (1) a linha com o mesmo tipo e o mesmo texto de um item
// antigo fica com o id dele, na ordem em que aparecem; (2) o que ficou sem par é olhado por
// trecho (linhas seguidas sem par, ancoradas no último item com par antes delas): trecho novo e
// antigo com a mesma âncora e a mesma quantidade de linhas casam posição a posição, se o tipo
// for o mesmo. É editar a linha no lugar. No caso ambíguo a linha nasce nova. O horário não
// entra na comparação. Linhas além do limite de itens por rotina são descartadas.
export function textoParaItens(texto, antigos = [], gerarId = uid) {
  const chave = (i) => `${i.tipo}|${i.texto}`;
  const livres = new Map();
  antigos.forEach((antigo, n) => {
    const fila = livres.get(chave(antigo)) ?? [];
    fila.push(n);
    livres.set(chave(antigo), fila);
  });
  const novos = texto.split(/\r?\n/).map(linhaParaItem).filter(Boolean).slice(0, LIMITES.itensPorRotina);

  const comPar = new Set();
  const pares = novos.map((item) => {
    const n = livres.get(chave(item))?.shift();
    if (n !== undefined) comPar.add(antigos[n]);
    return n === undefined ? null : antigos[n];
  });

  const sobras = trechos(antigos, (antigo) => (comPar.has(antigo) ? antigo.id : null));
  for (const [ancora, linhas] of trechos(novos, (_, n) => pares[n]?.id ?? null)) {
    const candidatos = sobras.get(ancora) ?? [];
    if (candidatos.length !== linhas.length) continue;
    linhas.forEach((n, k) => {
      const antigo = antigos[candidatos[k]];
      if (antigo.tipo === novos[n].tipo) pares[n] = antigo;
    });
  }

  return novos.map((item, n) => ({
    id: pares[n]?.id ?? gerarId(),
    ...item,
    habitoId: pares[n]?.habitoId ?? null,
  }));
}

export function itensParaTexto(itens) {
  return itens
    .map((i, n) => {
      if (i.tipo === 'secao') return `${n ? '\n' : ''}# ${i.texto}`;
      return i.hora ? `${i.hora} ${i.texto}` : i.texto;
    })
    .join('\n');
}
