// Dados dos gráficos da tela do hábito, como os do Loop, sem interface: períodos (semana, mês...),
// histórico por período, frequência por dia da semana e mês, e as semanas do calendário.
// A semana começa na segunda, como no calendário do Loop do aparelho de referência.
// O registro de um hábito é { 'AAAA-MM-DD': 'feito' | 'pulado' | número } (ver habito-calculo.js).

import { deIso, isoLocal, somaDias } from './datas.js';
import { cumprido, valeNoDia } from './habito-calculo.js';

// Seletor dos gráficos: a chave e o rótulo, na ordem do Loop.
export const PERIODOS = Object.freeze([
  { chave: 'dia', rotulo: 'Dia' },
  { chave: 'semana', rotulo: 'Semana' },
  { chave: 'mes', rotulo: 'Mês' },
  { chave: 'trimestre', rotulo: 'Trimestre' },
  { chave: 'ano', rotulo: 'Ano' },
]);

// O histórico do hábito de sim ou não não tem a opção Dia (uma barra por dia seria 0 ou 1).
export const periodosDoHistorico = (habito) =>
  habito.tipo === 'numero' ? PERIODOS : PERIODOS.filter((p) => p.chave !== 'dia');

export const MESES_CURTOS = Object.freeze([
  'jan.',
  'fev.',
  'mar.',
  'abr.',
  'mai.',
  'jun.',
  'jul.',
  'ago.',
  'set.',
  'out.',
  'nov.',
  'dez.',
]);

// De segunda a domingo, a ordem das linhas do calendário e da frequência.
export const DIAS_CURTOS = Object.freeze(['seg.', 'ter.', 'qua.', 'qui.', 'sex.', 'sáb.', 'dom.']);

// Posição do dia na semana que começa na segunda: 0 = segunda ... 6 = domingo.
const posicaoNaSemana = (dia) => (deIso(dia).getDay() + 6) % 7;

// Primeiro dia do período que contém "dia".
export function inicioDoPeriodo(dia, periodo) {
  const [ano, mes] = dia.split('-');
  if (periodo === 'semana') return somaDias(dia, -posicaoNaSemana(dia));
  if (periodo === 'mes') return `${ano}-${mes}-01`;
  if (periodo === 'trimestre') {
    const primeiroMes = Math.floor((Number(mes) - 1) / 3) * 3 + 1;
    return `${ano}-${String(primeiroMes).padStart(2, '0')}-01`;
  }
  if (periodo === 'ano') return `${ano}-01-01`;
  return dia;
}

const media = (valores) => valores.reduce((a, b) => a + b, 0) / valores.length;
const soma = (valores) => valores.reduce((a, b) => a + b, 0);

// Junta uma série diária [{ dia, valor }] por período: [{ inicio, valor }], do mais antigo para o
// mais novo. "como" junta os valores de um período: 'media' (estabilidade) ou 'soma' (histórico).
export function porPeriodo(serie, periodo, como) {
  const grupos = new Map();
  for (const { dia, valor } of serie) {
    const inicio = inicioDoPeriodo(dia, periodo);
    if (!grupos.has(inicio)) grupos.set(inicio, []);
    grupos.get(inicio).push(valor);
  }
  const juntar = como === 'media' ? media : soma;
  return [...grupos].map(([inicio, valores]) => ({ inicio, valor: juntar(valores) }));
}

// Primeiro dia dos gráficos: o registro mais antigo, ou "ate" sem nenhum.
export function primeiroDia(registro, ate) {
  const dias = Object.keys(registro).filter((d) => d <= ate);
  return dias.length ? dias.reduce((a, b) => (a < b ? a : b)) : ate;
}

// O que o dia soma no histórico: 1 por dia feito (sim ou não); a quantidade (numérico).
function valorNoHistorico(habito, valor) {
  if (habito.tipo === 'numero') return typeof valor === 'number' ? valor : 0;
  return valor === 'feito' ? 1 : 0;
}

// Histórico do Loop: quanto foi feito em cada período, do primeiro registro até "ate".
export function historico(habito, registro, ate, periodo) {
  const serie = [];
  for (let d = primeiroDia(registro, ate); d <= ate; d = somaDias(d, 1)) {
    serie.push({ dia: d, valor: valorNoHistorico(habito, registro[d]) });
  }
  return porPeriodo(serie, periodo, 'soma');
}

// 'AAAA-MM' de um dia.
const mesDe = (dia) => dia.slice(0, 7);

// Meses de "de" até "ate", em ordem: ['2026-07', '2026-08', ...].
export function mesesEntre(de, ate) {
  const meses = [];
  for (let m = `${mesDe(de)}-01`; m <= ate;) {
    meses.push(mesDe(m));
    const data = deIso(m);
    data.setMonth(data.getMonth() + 1);
    m = isoLocal(data);
  }
  return meses;
}

// Frequência do Loop: para cada mês com registro, quanto foi feito em cada dia da semana (de segunda
// a domingo): { 'AAAA-MM': [7 números] }. Sim ou não conta os dias feitos; numérico soma a quantidade.
export function frequencia(habito, registro, ate) {
  const porMes = {};
  for (const [dia, valor] of Object.entries(registro)) {
    if (dia > ate) continue;
    const linha = (porMes[mesDe(dia)] ??= [0, 0, 0, 0, 0, 0, 0]);
    linha[posicaoNaSemana(dia)] += valorNoHistorico(habito, valor);
  }
  return porMes;
}

// Quantas vezes cada dia da semana (de segunda a domingo) aparece no mês 'AAAA-MM'.
export function diasDaSemanaNoMes(mes) {
  const contagem = [0, 0, 0, 0, 0, 0, 0];
  for (let d = `${mes}-01`; mesDe(d) === mes; d = somaDias(d, 1)) contagem[posicaoNaSemana(d)] += 1;
  return contagem;
}

// Tamanho da bolinha da frequência, de 0 a 1: no sim ou não, a parte das segundas (terças...) do mês
// que foram feitas; no numérico, a quantidade perto da maior de todas as bolinhas.
export function escalaDaFrequencia(habito, valor, { mes, posicao, maior }) {
  const limite = habito.tipo === 'numero' ? maior : diasDaSemanaNoMes(mes)[posicao];
  return limite > 0 ? Math.min(1, Math.max(0, valor) / limite) : 0;
}

// Rótulo de um mês 'AAAA-MM' embaixo da grade de frequência: [mês abreviado, ano]. Como no Loop, o
// ano aparece só embaixo de fevereiro; nos outros meses fica vazio.
export function rotuloDoMesNaFrequencia(mes) {
  const [ano, numero] = mes.split('-').map(Number);
  return [MESES_CURTOS[numero - 1], numero === 2 ? String(ano) : ''];
}

// Colunas do calendário: "semanas" semanas de segunda a domingo, a última com "hoje".
// Cada coluna: { dias: [7 dias], rotulo }. O rótulo, como no Loop, é o mês abreviado na primeira
// semana de cada mês e, na semana seguinte à do rótulo do mês, o ano, quando ele muda.
export function semanasDoCalendario(hoje, semanas) {
  const ultimaSegunda = inicioDoPeriodo(hoje, 'semana');
  let mesImpresso = '';
  let anoImpresso = '';
  return Array.from({ length: semanas }, (_, i) => {
    const segunda = somaDias(ultimaSegunda, (i - semanas + 1) * 7);
    const dias = Array.from({ length: 7 }, (__, k) => somaDias(segunda, k));
    const mes = MESES_CURTOS[deIso(segunda).getMonth()];
    const ano = segunda.slice(0, 4);
    let rotulo = '';
    if (mes !== mesImpresso) {
      rotulo = mes;
      mesImpresso = mes;
    } else if (ano !== anoImpresso) {
      rotulo = ano;
      anoImpresso = ano;
    }
    return { dias, rotulo };
  });
}

// Quantas semanas o calendário mostra: do primeiro registro até hoje, no mínimo "minimo" (para a
// tela não ficar vazia) e no máximo "maximo".
export function semanasDesde(registro, hoje, { minimo, maximo }) {
  const primeiro = inicioDoPeriodo(primeiroDia(registro, hoje), 'semana');
  const ultima = inicioDoPeriodo(hoje, 'semana');
  const semanas = Math.round((deIso(ultima) - deIso(primeiro)) / (7 * 86_400_000)) + 1;
  return Math.min(maximo, Math.max(minimo, semanas));
}

// Quadrado de um dia do calendário, como o do Loop:
//   'futuro'  depois de hoje (fica em branco);
//   'feito'   cumprido (cor cheia);
//   'parcial' numérico com alguma quantidade abaixo da meta (cor apagada);
//   'pulado'  folga marcada, dia fora da frequência ou de pausa (hachurado);
//   'nao'     o resto (cinza).
export function quadradoDoDia(habito, registro, dia, { hoje, pausas }) {
  if (dia > hoje) return 'futuro';
  const valor = registro[dia];
  if (cumprido(habito, valor)) return 'feito';
  if (typeof valor === 'number' && valor > 0) return 'parcial';
  if (valor === 'pulado' || (valor === undefined && !valeNoDia(habito, dia, pausas))) return 'pulado';
  return 'nao';
}

// Rótulo de uma coluna no eixo de baixo dos gráficos de estabilidade e histórico, em duas linhas:
// [cima, baixo]. Como no Loop: o dia do mês, ou o mês abreviado quando o período começa um mês, e o
// ano embaixo de janeiro. A primeira coluna (a mais antiga) mostra sempre o mês e o ano.
export function rotuloDoPeriodo(inicio, periodo, { primeiro = false } = {}) {
  const [ano, mes, dia] = inicio.split('-').map(Number);
  if (periodo === 'ano') return [String(ano), ''];
  let comecaOMes = true; // mês e trimestre
  if (periodo === 'dia') comecaOMes = dia === 1;
  else if (periodo === 'semana') comecaOMes = dia <= 7;
  const cima = primeiro || comecaOMes ? MESES_CURTOS[mes - 1] : String(dia);
  const baixo = primeiro || (comecaOMes && mes === 1) ? String(ano) : '';
  return [cima, baixo];
}

// Frequência na tela do hábito: "Todo dia" ou os dias, de segunda a domingo ("seg., qua. e sex.").
export function rotuloDaFrequencia(diasDaSemana) {
  if (diasDaSemana.length === 7) return 'Todo dia';
  const nomes = [...diasDaSemana]
    .map((d) => (d + 6) % 7)
    .sort((a, b) => a - b)
    .map((i) => DIAS_CURTOS[i]);
  return nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}`;
}

// Porcentagem arredondada, como a visão geral do Loop: "25%"; com sinal, "+3%" ou "−1%" (sinal de
// menos de verdade, não o hífen).
export function porcentagem(fracao, { sinal = false } = {}) {
  const inteiro = Math.round(fracao * 100);
  if (!sinal) return `${inteiro}%`;
  return inteiro < 0 ? `\u2212${-inteiro}%` : `+${inteiro}%`;
}
