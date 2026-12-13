// Fluxo ideia > tarefa > hábito > rotina. Ideia e problema são tarefas de duas listas reservadas
// do formato do app (versão 11, nada migra): o id da lista é fixo e o nome pode ser trocado.
// Cada passo cria o destino e só então fecha a origem: sem destino criado, nada muda.
// Funções puras: recebem o estado e devolvem um estado novo (o mesmo objeto, se nada mudou).
// A tela aplica o resultado e guarda o que precisa para o Desfazer.

import { DIAS_DA_SEMANA } from './datas.js';
import { LIMITES } from './esquema.js';
import { COR_PADRAO } from './paleta.js';

export const LISTA_IDEIAS = 'ideias';
export const LISTA_PROBLEMAS = 'problemas';
export const RESERVADAS = Object.freeze([LISTA_IDEIAS, LISTA_PROBLEMAS]);
export const IDEIAS_NO_PAINEL = 3;

const NOME_AO_CRIAR = Object.freeze({ [LISTA_IDEIAS]: 'Ideias', [LISTA_PROBLEMAS]: 'Problemas' });
const ROTULO_DO_PROBLEMA = 'Problema';

const reservada = (id) => RESERVADAS.includes(id);

// A lista das tarefas comuns: a que está aberta, se for comum; senão a primeira comum.
// Sem lista comum (só as reservadas), devolve undefined.
export function listaDeTarefas(app) {
  const comuns = app.listas.filter((lista) => !reservada(lista.id));
  return comuns.find((lista) => lista.id === app.listaAtiva) ?? comuns[0];
}

// Id da lista em que nasce uma tarefa comum, ou null quando não há onde pôr.
// Na aba Tarefas ela nasce na lista aberta, seja qual for (na visão "com estrela", na primeira
// lista comum, ou na primeira de todas se só existirem as reservadas). Fora dela (o "+" do
// Painel) nasce na lista das tarefas comuns e nunca numa reservada.
export function listaDaNovaTarefa(app, naAbaTarefas) {
  if (!naAbaTarefas) return listaDeTarefas(app)?.id ?? null;
  const aberta = app.listas.find((lista) => lista.id === app.listaAtiva);
  return (aberta ?? listaDeTarefas(app) ?? app.listas[0]).id;
}

// Corta a linha no limite sem partir palavra. Palavra maior que o limite é cortada no limite:
// sem espaço, o índice é -1 e slice(0, -1) tira só o caractere a mais do trecho (limite + 1).
// Se esse corte deixou a primeira metade de um emoji (substituto alto) no fim, tira também ela.
export function cortarEmFimDePalavra(linha, limite) {
  if (linha.length <= limite) return linha;
  const trecho = linha.slice(0, limite + 1);
  const corte = trecho.slice(0, trecho.search(/\s\S*$/)).trimEnd();
  return /[\uD800-\uDBFF]$/.test(corte) ? corte.slice(0, -1) : corte;
}

// Título: a primeira linha, até o limite de título. Se algo ficou de fora dele (outras linhas
// ou o fim de uma linha longa), o texto inteiro vai para as notas.
export function dividirTexto(bruto) {
  const texto = bruto.trim();
  const fim = texto.indexOf('\n');
  const primeira = fim === -1 ? texto : texto.slice(0, fim);
  const titulo = cortarEmFimDePalavra(primeira.trim(), LIMITES.tituloTarefa);
  return { titulo, notas: titulo === texto ? '' : texto };
}

// Título e notas de uma captura, ou null quando ela não cabe: texto vazio ou só espaço, ou notas
// acima do limite (nada é cortado). Os detalhes digitados à parte vão depois do texto que ficou
// de fora do título, separados por uma linha em branco.
export function textoDaCaptura(texto, detalhes = '') {
  const { titulo, notas } = dividirTexto(texto);
  const juntas = [notas, detalhes.trim()].filter(Boolean).join('\n\n');
  return titulo && juntas.length <= LIMITES.notasTarefa ? { titulo, notas: juntas } : null;
}

// Anota um texto como tarefa de uma lista reservada, criada aqui se faltar (id fixo e nome padrão;
// se existir, mesmo renomeada, é usada como está). Texto vazio, notas acima do limite, lista que
// não é reservada ou id de tarefa já usado: nada é criado e o estado volta igual (a tela mantém o
// texto). Em "Minha ordem" a nova entra no alto, como toda tarefa nova do app.
export function capturar(app, { id, texto, detalhes = '', agora, lista }) {
  const dados = textoDaCaptura(texto, detalhes);
  if (!dados || !reservada(lista) || app.tarefas.some((t) => t.id === id)) return app;
  const listas = app.listas.some((l) => l.id === lista)
    ? app.listas
    : [...app.listas, { id: lista, nome: NOME_AO_CRIAR[lista] }];
  const nova = {
    id,
    listaId: lista,
    titulo: dados.titulo,
    notas: dados.notas,
    prazo: null,
    hora: null,
    repeticao: null,
    avisos: [],
    estrela: false,
    feita: false,
    criadaEm: agora,
    feitaEm: null,
    subtarefas: [],
  };
  const tarefas = app.ordemTarefas === 'manual' ? [nova, ...app.tarefas] : [...app.tarefas, nova];
  return { ...app, listas, tarefas };
}

// Muda a tarefa de lista, sem mexer no resto. Tarefa ou lista que não existe: nada muda.
export function moverTarefa(app, id, listaId) {
  const tarefa = app.tarefas.find((t) => t.id === id);
  if (!tarefa || tarefa.listaId === listaId || !app.listas.some((l) => l.id === listaId)) return app;
  return { ...app, tarefas: app.tarefas.map((t) => (t === tarefa ? { ...t, listaId } : t)) };
}

// Ideia (ou problema) > tarefa: a mesma tarefa (mesmo id) passa da lista reservada para a lista
// das comuns. Tarefa que não está numa reservada, ou falta de lista comum: nada muda.
export function virarTarefa(app, id) {
  const destino = listaDeTarefas(app);
  const daReservada = app.tarefas.some((t) => t.id === id && reservada(t.listaId));
  return destino && daReservada ? moverTarefa(app, id, destino.id) : app;
}

// O nome do hábito: o título da tarefa, até o limite de nome (sem deixar meio emoji no fim).
const nomeDoHabito = (titulo) => cortarEmFimDePalavra(titulo.trim(), LIMITES.nomeHabito);

// Tarefa > hábito de sim ou não, todo dia, com o nome da tarefa; a tarefa é concluída (sem
// repetição: o hábito passa a ser a série). Sem o hábito criado (tarefa que não existe, nome
// vazio ou id de hábito já usado) nada muda. Tarefa que já estava concluída continua como está.
export function virarHabito(app, { tarefaId, habitoId }, agora) {
  const tarefa = app.tarefas.find((t) => t.id === tarefaId);
  if (!tarefa || app.habitos.some((x) => x.id === habitoId)) return app;
  const nome = nomeDoHabito(tarefa.titulo);
  if (!nome) return app;
  const habito = {
    id: habitoId,
    nome,
    cor: COR_PADRAO,
    tipo: 'simnao',
    unidade: null,
    meta: null,
    arquivado: false,
    diasDaSemana: [...DIAS_DA_SEMANA],
    lembrete: null,
  };
  const concluida = tarefa.feita ? tarefa : { ...tarefa, feita: true, feitaEm: agora, repeticao: null };
  return {
    ...app,
    habitos: [...app.habitos, habito],
    tarefas: app.tarefas.map((t) => (t === tarefa ? concluida : t)),
  };
}

// Desfaz virarHabito: o hábito sai com o que ele ganhou nesse meio-tempo (registros, notas e a
// ligação de itens de rotina) e a tarefa volta a ser a de antes ("antes" é a tarefa como era).
export function desfazerHabito(app, { habitoId, antes }) {
  const semEle = (mapa) => Object.fromEntries(Object.entries(mapa).filter(([id]) => id !== habitoId));
  return {
    ...app,
    habitos: app.habitos.filter((x) => x.id !== habitoId),
    registros: semEle(app.registros),
    notasHabito: semEle(app.notasHabito),
    rotinas: app.rotinas.map((r) => ({
      ...r,
      itens: r.itens.map((i) => (i.habitoId === habitoId ? { ...i, habitoId: null } : i)),
    })),
    tarefas: app.tarefas.map((t) => (t.id === antes.id ? antes : t)),
  };
}

// Hábito > item no fim da rotina escolhida, com o nome do hábito e ligado a ele (marcar o item
// marca o hábito). O hábito continua existindo. Hábito ou rotina que não existe, rotina cheia ou
// id de item já usado: nada muda.
export function porNaRotina(app, { habitoId, rotinaId, itemId }) {
  const habito = app.habitos.find((x) => x.id === habitoId);
  const rotina = app.rotinas.find((r) => r.id === rotinaId);
  if (!habito || !rotina) return app;
  if (rotina.itens.length >= LIMITES.itensPorRotina || rotina.itens.some((i) => i.id === itemId)) return app;
  const item = { id: itemId, tipo: 'item', texto: habito.nome, hora: null, habitoId };
  return {
    ...app,
    rotinas: app.rotinas.map((r) => (r === rotina ? { ...r, itens: [...r.itens, item] } : r)),
  };
}

// Desfaz porNaRotina: tira o item.
export function tirarDaRotina(app, { rotinaId, itemId }) {
  return {
    ...app,
    rotinas: app.rotinas.map((r) =>
      r.id === rotinaId ? { ...r, itens: r.itens.filter((i) => i.id !== itemId) } : r,
    ),
  };
}

// O bloco "Ideias" do Painel: as mais recentes em aberto (ideias e problemas juntos), o total em
// aberto e a lista que o título abre (a das ideias, ou a dos problemas se só houver problemas).
// Problema leva o rótulo no começo da linha. Null sem nada em aberto: o bloco não aparece.
export function ideiasDoPainel(tarefas) {
  const abertas = tarefas
    .filter((t) => reservada(t.listaId) && !t.feita)
    .sort((a, b) => b.criadaEm - a.criadaEm);
  if (!abertas.length) return null;
  return {
    total: abertas.length,
    lista: abertas.some((t) => t.listaId === LISTA_IDEIAS) ? LISTA_IDEIAS : LISTA_PROBLEMAS,
    linhas: abertas.slice(0, IDEIAS_NO_PAINEL).map((tarefa) => ({
      tarefa,
      rotulo: tarefa.listaId === LISTA_PROBLEMAS ? ROTULO_DO_PROBLEMA : null,
    })),
  };
}
