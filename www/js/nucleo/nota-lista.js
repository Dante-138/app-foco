// A rotina como nota de lista do Google Keep. A rotina guarda uma lista só, de seções e itens
// (esquema.js); o Keep mostra dois níveis, item principal e subitem. Aqui:
//   seção                              = item principal (nível 0);
//   item depois de uma seção           = subitem dela (nível 1);
//   item antes da primeira seção       = item principal sem subitens (nível 0).
// Funções puras: devolvem listas novas, sem alterar as recebidas, e nunca trocam o id de uma linha
// (a marca do dia e a ligação com o hábito ficam).

import { emAreas } from './rotina-ordem.js';
import { lerLinha, textoDaLinha } from './rotina-texto.js';
import { normalizar } from './ligacao.js';

// Cada linha com o nível em que aparece na nota.
export function comNiveis(itens) {
  let dentroDeSecao = false;
  return itens.map((item) => {
    if (item.tipo === 'secao') dentroDeSecao = true;
    return { item, nivel: item.tipo === 'item' && dentroDeSecao ? 1 : 0 };
  });
}

const temSecaoAntes = (itens, posicao) => itens.slice(0, posicao).some((i) => i.tipo === 'secao');

// Arrastar para a direita: a linha vira subitem do item principal de cima. Quem muda é a seção:
// vira item da seção anterior, e os itens dela vão junto para lá (o Keep tem só dois níveis). O
// horário escrito no começo do nome vira o horário do item. Subitem já está recuado, e item solto
// (antes da primeira seção) ou a primeira seção não têm seção acima onde entrar: ficam como estão.
export function recuar(itens, id) {
  const posicao = itens.findIndex((i) => i.id === id);
  const linha = itens[posicao];
  if (linha?.tipo !== 'secao' || !temSecaoAntes(itens, posicao)) return itens;
  const { hora, texto } = lerLinha(linha.texto);
  return itens.map((i) => (i === linha ? { ...i, tipo: 'item', texto, hora, habitoId: null } : i));
}

// Arrastar para a esquerda: o subitem vira item principal (uma seção). Os subitens que vinham
// depois dele passam a ser dele, como no Keep. O horário volta para o começo do texto e a ligação
// com o hábito sai: seção não marca hábito. Linha que já é principal fica como está.
export function tirarRecuo(itens, id) {
  const posicao = itens.findIndex((i) => i.id === id);
  const linha = itens[posicao];
  if (linha?.tipo !== 'item' || !temSecaoAntes(itens, posicao)) return itens;
  const secao = { ...linha, tipo: 'secao', texto: textoDaLinha(linha), hora: null, habitoId: null };
  return itens.map((i) => (i === linha ? secao : i));
}

// Apagar no começo de uma linha com texto, como no Keep: o texto dela vai para o fim da linha de
// cima, e ela sai. A de cima continua a mesma (id, marca e hábito); a que sai leva os seus. No
// item, um horário que fique no começo vira o horário dele, como ao digitar. O texto junto fica
// no limite. Devolve { itens, cursor } (onde as duas se juntaram, no texto da linha de cima) ou
// null quando uma das duas não existe.
export function juntarComACima(itens, idDeCima, id, limite) {
  const cima = itens.find((i) => i.id === idDeCima);
  const linha = itens.find((i) => i.id === id);
  if (!cima || !linha || cima === linha) return null;
  const antes = textoDaLinha(cima);
  const junto = antes + textoDaLinha(linha);
  const lido = cima.tipo === 'secao' ? { texto: junto } : lerLinha(junto);
  const novo = { ...cima, ...lido, texto: lido.texto.slice(0, limite) };
  return {
    itens: itens.filter((i) => i !== linha).map((i) => (i === cima ? novo : i)),
    cursor: Math.min(antes.length, textoDaLinha(novo).length),
  };
}

// Só as marcas de itens que existem (seção não tem marca própria), na mesma ordem.
export function marcasValidas(itens, marcas) {
  const marcaveis = new Set(itens.filter((i) => i.tipo === 'item').map((i) => i.id));
  return marcas.filter((id) => marcaveis.has(id));
}

// Itens cuja marca mudou entre duas fotos da mesma rotina, para acertar o hábito ligado ao
// desfazer ou refazer. Só conta o item que existe nas duas: o que entrou ou saiu da lista não
// mexe no hábito (tirar o item não desfaz o que já foi feito). Devolve [{ item, marcou }].
export function marcasQueMudaram(antes, depois) {
  const marcadosAntes = new Set(antes.marcas);
  const marcadosDepois = new Set(depois.marcas);
  const existiam = new Set(antes.itens.filter((i) => i.tipo === 'item').map((i) => i.id));
  return depois.itens
    .filter((i) => i.tipo === 'item' && existiam.has(i.id))
    .filter((i) => marcadosAntes.has(i.id) !== marcadosDepois.has(i.id))
    .map((item) => ({ item, marcou: marcadosDepois.has(item.id) }));
}

// Quantas linhas o cartão da lista de notas mostra, como no Keep.
export const LINHAS_DA_PREVIA = 10;

// Prévia do cartão na lista de notas. Com os marcados no fim, mostra só o que falta e conta os
// marcados à parte ("Mais N itens marcados"); sem, mostra tudo na ordem, cada linha com a marca.
// Devolve { linhas: [{ id, nivel, texto, marcada }], cortou (havia mais linhas: "..."), marcados }.
// marcadas: Set com os ids marcados hoje.
export function previa(itens, marcadas, marcadosNoFim, limite = LINHAS_DA_PREVIA) {
  const { pendentes } = emAreas(itens, marcadas, marcadosNoFim);
  const linhas = pendentes.flatMap(({ secao, itens: doBloco }) => {
    const subitens = doBloco.map((item) => ({
      id: item.id,
      nivel: secao ? 1 : 0,
      texto: textoDaLinha(item),
      marcada: marcadas.has(item.id),
    }));
    if (!secao) return subitens;
    const completa = doBloco.length > 0 && doBloco.every((item) => marcadas.has(item.id));
    return [{ id: secao.id, nivel: 0, texto: secao.texto, marcada: completa }, ...subitens];
  });
  const marcados = marcadosNoFim ? itens.filter((i) => i.tipo === 'item' && marcadas.has(i.id)).length : 0;
  return { linhas: linhas.slice(0, limite), cortou: linhas.length > limite, marcados };
}

// Busca da lista de notas, como no Keep: o termo aparece no nome ou no texto de alguma linha, sem
// diferença de maiúsculas nem de acentos. Termo em branco acha todas.
export function combinaComABusca(rotina, termo) {
  const alvo = normalizar(termo);
  if (!alvo) return true;
  return [rotina.nome, ...rotina.itens.map(textoDaLinha)].some((texto) => normalizar(texto).includes(alvo));
}

// Ordem dos cartões: a rotina do dia primeiro; as outras na ordem guardada.
export function emOrdemDeCartoes(rotinas, idDoDia) {
  const doDia = rotinas.find((r) => r.id === idDoDia);
  return doDia ? [doDia, ...rotinas.filter((r) => r !== doDia)] : rotinas;
}
