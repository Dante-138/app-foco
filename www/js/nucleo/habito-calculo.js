// Regras dos hábitos, sem interface: valores, metas, pontuação e sequências.
// O registro de um hábito é { 'AAAA-MM-DD': 'feito' | 'pulado' | número }.

import { DIAS_DA_SEMANA, deIso, diasEntre, somaDias } from './datas.js';
import { emPausa } from './pausas.js';

// Quem não passa as pausas (férias e feriados, ver pausas.js) faz a conta sem elas.
const SEM_PAUSAS = Object.freeze([]);

// Dias da semana em que o hábito vale (0 = domingo, como Date.getDay). Sem a lista, todos.
const diasDe = (habito) => habito.diasDaSemana ?? DIAS_DA_SEMANA;
const todoDia = (habito) => diasDe(habito).length === 7;

// O hábito pede alguma coisa neste dia? Fora dos dias dele, ou num dia de pausa, o dia é
// folga automática.
export const valeNoDia = (habito, dia, pausas = SEM_PAUSAS) =>
  !emPausa(pausas, dia) && (todoDia(habito) || diasDe(habito).includes(deIso(dia).getDay()));

// Valor do dia como as contas enxergam: o registrado ou, em dia fora da frequência e sem
// registro, a folga ('pulado'). Nada é gravado: a folga automática só existe na conta.
export function valorDoDia(habito, registro, dia, pausas = SEM_PAUSAS) {
  const valor = registro?.[dia];
  if (valor !== undefined || valeNoDia(habito, dia, pausas)) return valor;
  return 'pulado';
}

// Quantos dias, entre duas datas e sem contar as pontas, o hábito pedia.
function devidosEntre(habito, de, ate, pausas) {
  const entre = diasEntre(de, ate) - 1;
  if ((todoDia(habito) && !pausas.length) || entre <= 0) return Math.max(entre, 0);
  let n = 0;
  for (let d = somaDias(de, 1); d < ate; d = somaDias(d, 1)) if (valeNoDia(habito, d, pausas)) n += 1;
  return n;
}

export const formatar = (n) => String(n).replace('.', ',');

const COM_MILHAR = /^[1-9]\d{0,2}(\.\d{3})+(,\d+)?$/; // 1.500 ou 10.000,5
const SIMPLES = /^\d+([.,]\d+)?$/; // 1500, 1,5 ou 1.5

// Lê um número digitado, no costume brasileiro:
// - vírgula é sempre decimal ("1,5");
// - ponto seguido de exatamente três dígitos é milhar ("1.500" = 1500, "10.000,5" = 10000,5);
// - qualquer outro ponto é decimal ("1.5" = 1,5; "0.500" = 0,5).
// Devolve null para o que não for número puro: vazio, negativo, "2abc", "1e3".
export function lerNumero(texto) {
  const t = String(texto).trim();
  let n;
  if (COM_MILHAR.test(t)) n = Number(t.replaceAll('.', '').replace(',', '.'));
  else if (SIMPLES.test(t)) n = Number(t.replace(',', '.'));
  else return null;
  return Number.isFinite(n) ? n : null;
}

export const metaDe = (habito) => habito.meta ?? 1;

export function cumprido(habito, valor) {
  if (habito.tipo === 'numero') return typeof valor === 'number' && valor >= metaDe(habito);
  return valor === 'feito';
}

// O hábito não pede mais nada no dia: foi cumprido ou o dia foi pulado.
export const resolvido = (habito, valor) => valor === 'pulado' || cumprido(habito, valor);

// Quais hábitos aparecem na grade, conforme os filtros. "manter" é o id de um hábito
// que continua na tela mesmo resolvido: o que acabou de ser marcado, enquanto a
// resposta ao toque ainda está sendo mostrada.
export function visiveis(habitos, registros, dia, opcoes) {
  const { ocultarConcluidos, ocultarArquivados, manter = null, pausas = SEM_PAUSAS } = opcoes;
  return habitos.filter((habito) => {
    if (ocultarArquivados && habito.arquivado) return false;
    if (!ocultarConcluidos || habito.id === manter) return true;
    return !resolvido(habito, valorDoDia(habito, registros[habito.id], dia, pausas));
  });
}

// Toque curto em hábito de sim ou não: feito volta a vazio (null); vazio e pulado viram feito.
// Pular o dia só se escolhe na folha do dia (segurar a célula).
export function proximaMarca(atual) {
  return atual === 'feito' ? null : 'feito';
}

// Parte do dia que foi cumprida, de 0 a 1. O numérico conta a fração da meta já feita.
function parteCumprida(habito, valor) {
  if (habito.tipo !== 'numero') return valor === 'feito' ? 1 : 0;
  return typeof valor === 'number' ? Math.min(1, valor / metaDe(habito)) : 0;
}

// Peso do dia anterior na pontuação: o do Loop para hábito diário. Com ele, um hábito
// feito todo dia chega perto de 80% em um mês e de 96% em dois.
const PESO = 0.5 ** (1 / 13);

// Dias com registro até "dia", em ordem.
const diasRegistrados = (registro, dia) =>
  Object.keys(registro)
    .filter((d) => d <= dia)
    .sort();

// Pontuação do hábito, de 0 a 1, como a do Loop: uma média em que os dias recentes pesam mais.
//   a cada dia: nova = anterior * PESO + parteCumprida * (1 - PESO)
// Dia em branco conta como não feito; dia pulado, dia fora da frequência e dia de pausa não
// mexem na pontuação. Hoje só entra na conta depois de registrado, para a pontuação não cair
// antes de o dia acabar.
export function pontuacao(habito, registro, dia, pausas = SEM_PAUSAS) {
  let pontos = 0;
  let anterior = null;
  for (const d of diasRegistrados(registro, dia)) {
    if (anterior) pontos *= PESO ** devidosEntre(habito, anterior, d, pausas); // dias em branco no meio
    if (registro[d] !== 'pulado') {
      pontos = pontos * PESO + parteCumprida(habito, registro[d]) * (1 - PESO);
    }
    anterior = d;
  }
  // dias em branco depois do último registro, até ontem
  if (anterior && anterior < dia) pontos *= PESO ** devidosEntre(habito, anterior, dia, pausas);
  return pontos;
}

// Sequências de dias seguidos cumprindo o hábito: { atual, melhor }.
// Dia pulado, dia fora da frequência e dia de pausa não quebram a sequência nem entram na
// contagem; dia em branco que o hábito pedia quebra.
// A atual vale até ontem: hoje ainda em branco não a interrompe.
export function sequencias(habito, registro, dia, pausas = SEM_PAUSAS) {
  let corrida = 0;
  let melhor = 0;
  let anterior = null;
  for (const d of diasRegistrados(registro, dia)) {
    if (anterior === null || devidosEntre(habito, anterior, d, pausas) > 0) corrida = 0;
    if (cumprido(habito, registro[d])) corrida += 1;
    else if (registro[d] !== 'pulado') corrida = 0; // numérico abaixo da meta
    melhor = Math.max(melhor, corrida);
    anterior = d;
  }
  const viva = anterior !== null && devidosEntre(habito, anterior, dia, pausas) === 0;
  return { atual: viva ? corrida : 0, melhor };
}

// Pontuação de cada dia de "de" até "ate", como o gráfico de estabilidade do Loop mostra:
// [{ dia, valor }], o valor de cada dia igual ao de pontuacao(habito, registro, dia, pausas).
// A conta anda um dia por vez desde o primeiro registro, em vez de refazer o histórico a cada dia.
export function serieDePontuacao(habito, registro, { de, ate, pausas = SEM_PAUSAS }) {
  const serie = [];
  const primeiro = diasRegistrados(registro, ate)[0];
  let pontos = 0;
  for (let d = primeiro && primeiro < de ? primeiro : de; d <= ate; d = somaDias(d, 1)) {
    const valor = registro[d];
    const registrado = valor !== undefined && valor !== 'pulado';
    const doDia = registrado ? pontos * PESO + parteCumprida(habito, valor) * (1 - PESO) : pontos;
    if (d >= de) serie.push({ dia: d, valor: doDia });
    // Dia em branco que o hábito pedia pesa nos dias seguintes; o próprio dia ainda não.
    if (valor !== undefined) pontos = doDia;
    else if (valeNoDia(habito, d, pausas)) pontos *= PESO;
  }
  return serie;
}

// Visão geral da tela do hábito, como a do Loop: a pontuação de hoje, quanto ela mudou desde 30 e
// 365 dias atrás e quantas vezes o hábito foi cumprido (o numérico conta os dias que bateram a meta).
export function visaoGeral(habito, registro, dia, pausas = SEM_PAUSAS) {
  const hoje = pontuacao(habito, registro, dia, pausas);
  return {
    pontuacao: hoje,
    mes: hoje - pontuacao(habito, registro, somaDias(dia, -30), pausas),
    ano: hoje - pontuacao(habito, registro, somaDias(dia, -365), pausas),
    total: diasRegistrados(registro, dia).filter((d) => cumprido(habito, registro[d])).length,
  };
}

// Todas as correntes (sequências de dias cumprindo o hábito) até "dia", da mais antiga para a mais
// nova: [{ inicio, fim, tamanho }], início e fim no primeiro e no último dia cumprido. Mesma regra
// de sequencias(): o tamanho conta só os dias cumpridos; folga e pausa não quebram nem contam.
export function correntes(habito, registro, dia, pausas = SEM_PAUSAS) {
  const lista = [];
  let corrida = null;
  let anterior = null;
  const fechar = () => {
    if (corrida) lista.push(corrida);
    corrida = null;
  };
  for (const d of diasRegistrados(registro, dia)) {
    if (anterior !== null && devidosEntre(habito, anterior, d, pausas) > 0) fechar();
    if (cumprido(habito, registro[d])) {
      corrida = corrida
        ? { ...corrida, fim: d, tamanho: corrida.tamanho + 1 }
        : { inicio: d, fim: d, tamanho: 1 };
    } else if (registro[d] !== 'pulado') fechar();
    anterior = d;
  }
  fechar();
  return lista;
}

// As "correntes mais longas" do Loop: as n maiores (no empate, a mais recente), da mais recente para
// a mais antiga.
export function maioresCorrentes(lista, n = 10) {
  return [...lista]
    .sort((a, b) => b.tamanho - a.tamanho || b.fim.localeCompare(a.fim))
    .slice(0, n)
    .sort((a, b) => b.fim.localeCompare(a.fim));
}
