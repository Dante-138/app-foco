// Ordem da lista de hábitos, como o menu Ordenar do Loop: Manualmente, Por nome, Por cor, Por
// pontuação e Por status. Escolher de novo a ordem que já está valendo inverte o sentido. A ordem
// anterior fica de segunda: desempata a nova. Lógica pura.

import { CORES } from './paleta.js';

// A primeira de cada par é a que vale ao escolher; a segunda, a invertida.
const PARES = Object.freeze({
  nome: ['nome', 'nome-desc'],
  cor: ['cor', 'cor-desc'],
  pontuacao: ['pontuacao', 'pontuacao-asc'],
  status: ['status', 'status-desc'],
});

export const ORDENS_HABITOS = Object.freeze(['manual', ...Object.values(PARES).flat()]);
export const ORDEM_PADRAO = Object.freeze({ primaria: 'manual', secundaria: 'nome' });

// Ordem lida de fora (o armazenamento do aparelho): o que não for reconhecido vira a padrão.
export function ordemValida(valor) {
  const ok = (v) => ORDENS_HABITOS.includes(v);
  if (!valor || !ok(valor.primaria) || !ok(valor.secundaria)) return { ...ORDEM_PADRAO };
  return { primaria: valor.primaria, secundaria: valor.secundaria };
}

// A ordem depois de escolher "escolha" ('manual', 'nome', 'cor', 'pontuacao' ou 'status') no menu.
export function escolherOrdem({ primaria, secundaria }, escolha) {
  if (escolha === 'manual') return { primaria: 'manual', secundaria };
  const [padrao, invertida] = PARES[escolha];
  if (primaria === padrao) return { primaria: invertida, secundaria };
  return { primaria: padrao, secundaria: primaria === invertida ? secundaria : primaria };
}

// Qual das cinco opções do menu está valendo.
export const opcaoDaOrdem = (primaria) =>
  Object.keys(PARES).find((chave) => PARES[chave].includes(primaria)) ?? 'manual';

const nomes = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
const posicaoDaCor = (chave) => CORES.findIndex((c) => c.chave === chave);

// Status do dia para comparar, como o do Loop: o cumprido hoje primeiro, depois o numérico, depois o
// valor do dia (no sim ou não: folga acima de feito acima de vazio).
const VALOR_DA_MARCA = { feito: 2, pulado: 3 };
function porStatus(a, b) {
  if (a.cumprido !== b.cumprido) return a.cumprido ? -1 : 1;
  if (a.numerico !== b.numerico) return a.numerico ? -1 : 1;
  const valor = (x) => (typeof x.valor === 'number' ? x.valor : (VALOR_DA_MARCA[x.valor] ?? 0));
  return valor(b) - valor(a);
}

const porNome = (a, b) => nomes.compare(a.habito.nome, b.habito.nome);
const porCor = (a, b) => posicaoDaCor(a.habito.cor) - posicaoDaCor(b.habito.cor);
const porPontuacao = (a, b) => b.pontuacao - a.pontuacao; // a maior primeiro
const inverter = (comparar) => (a, b) => comparar(b, a);

const COMPARAR = Object.freeze({
  manual: (a, b) => a.posicao - b.posicao,
  nome: porNome,
  'nome-desc': inverter(porNome),
  cor: porCor,
  'cor-desc': inverter(porCor),
  pontuacao: porPontuacao,
  'pontuacao-asc': inverter(porPontuacao),
  status: inverter(porStatus), // o que falta fazer hoje primeiro
  'status-desc': porStatus,
});

// Os hábitos na ordem pedida. "info" diz, de cada hábito, { pontuacao, cumprido, valor } de hoje.
// A ordem manual é a da lista recebida; empate nas duas ordens também fica nela. Devolve uma lista
// nova.
export function ordenarHabitos(habitos, { primaria, secundaria }, info) {
  const primeira = COMPARAR[primaria];
  const segunda = COMPARAR[secundaria];
  return habitos
    .map((habito, posicao) => ({ habito, posicao, numerico: habito.tipo === 'numero', ...info(habito) }))
    .sort((a, b) => primeira(a, b) || segunda(a, b))
    .map((x) => x.habito);
}
