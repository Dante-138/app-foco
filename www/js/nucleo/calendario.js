// Calendário do mês, aberto pela data do Painel: a grade do mês e o que cada dia tem.
// Lógica pura: recebe os dados do app e os eventos guardados da agenda (formato em
// nucleo/rede.js) e devolve listas prontas para a tela. Nada aqui pede à rede.
//
// Dia passado mostra o que foi feito (a fração dos hábitos feitos); dia futuro mostra o que está
// marcado (eventos, tarefas com data e a rotina do dia da semana).

import { deIso, isoLocal, somaDias } from './datas.js';
import { cumprido, valorDoDia } from './habito-calculo.js';
import { rotinaDoDia } from './rotina-do-dia.js';

// Cor de cada calendário, pela posição dele na lista de Ajustes (chaves da paleta dos hábitos,
// uma para cada um dos até cinco calendários).
export const CORES_DOS_CALENDARIOS = Object.freeze(['azul', 'verde', 'laranja', 'lilas', 'rosa']);

// 'AAAA-MM' de um dia 'AAAA-MM-DD'.
export const mesDe = (dia) => dia.slice(0, 7);

// O mês 'AAAA-MM' somado de "passo" meses (negativo volta).
export function somaMeses(mes, passo) {
  const [ano, numero] = mes.split('-').map(Number);
  return mesDe(isoLocal(new Date(ano, numero - 1 + passo, 1)));
}

// Semanas do mês, de domingo a sábado (como o Google Agenda em pt-BR): do domingo da semana do
// dia 1 ao sábado da semana do último dia. As pontas trazem dias dos meses vizinhos.
export function gradeDoMes(mes) {
  const primeiro = `${mes}-01`;
  const ultimo = somaDias(`${somaMeses(mes, 1)}-01`, -1);
  const fim = somaDias(ultimo, 6 - deIso(ultimo).getDay());
  const semanas = [];
  let dia = somaDias(primeiro, -deIso(primeiro).getDay());
  while (dia <= fim) {
    const semana = [];
    for (let i = 0; i < 7; i += 1) {
      semana.push(dia);
      dia = somaDias(dia, 1);
    }
    semanas.push(semana);
  }
  return semanas;
}

// Sem hora (dia inteiro, tarefa sem horário) primeiro, depois pelo relógio; no mesmo horário,
// o evento antes da tarefa; no empate, pelo título.
const ORDEM_DO_TIPO = { evento: 0, tarefa: 1 };
const porHorario = (a, b) =>
  (a.hora ?? '').localeCompare(b.hora ?? '') ||
  ORDEM_DO_TIPO[a.tipo] - ORDEM_DO_TIPO[b.tipo] ||
  a.titulo.localeCompare(b.titulo);

// Eventos do dia, com o nome e a cor do calendário. Evento de calendário que saiu da lista
// não aparece.
function eventosDoDia(eventos, calendarios, dia) {
  const porId = new Map(
    calendarios.map((calendario, i) => [
      calendario.id,
      { calendario: calendario.nome, cor: CORES_DOS_CALENDARIOS[i % CORES_DOS_CALENDARIOS.length] },
    ]),
  );
  return eventos
    .filter((evento) => evento.dia === dia && porId.has(evento.calendarioId))
    .map((evento) => ({
      tipo: 'evento',
      hora: evento.hora,
      titulo: evento.titulo,
      ...porId.get(evento.calendarioId),
    }));
}

// Tarefas com prazo no dia, feitas ou não.
const tarefasDoDia = (tarefas, dia) =>
  tarefas
    .filter((tarefa) => tarefa.prazo === dia)
    .map((tarefa) => ({
      tipo: 'tarefa',
      id: tarefa.id,
      hora: tarefa.hora,
      titulo: tarefa.titulo,
      feita: tarefa.feita,
    }));

// dados: { eventos, calendarios } da agenda guardada e { tarefas, rotinas, habitos, registros,
// pausas } do estado; dia: o dia pedido; hoje: o dia de hoje (todos 'AAAA-MM-DD').
// Devolve:
//   agenda:  eventos e tarefas do dia, em ordem de horário (ver porHorario)
//            evento: { tipo: 'evento', hora, titulo, calendario, cor }
//            tarefa: { tipo: 'tarefa', id, hora, titulo, feita }
//   rotina:  { id, nome } da rotina que abre nesse dia da semana, ou null
//   habitos: [{ id, nome, cor, feito }] dos não arquivados que contam no dia (pular o dia, ser
//            folga do hábito ou dia de pausa tira da conta, como no Painel)
//   fracao:  parte dos hábitos feitos, de 0 a 1, até hoje; null em dia futuro ou sem hábito
export function doDia(dados, dia, hoje) {
  const { eventos, calendarios, tarefas, rotinas, habitos, registros, pausas } = dados;
  const rotina = rotinaDoDia(rotinas, dia);
  const contam = habitos
    .filter(
      (habito) => !habito.arquivado && valorDoDia(habito, registros[habito.id], dia, pausas) !== 'pulado',
    )
    .map((habito) => ({
      id: habito.id,
      nome: habito.nome,
      cor: habito.cor,
      feito: cumprido(habito, registros[habito.id]?.[dia]),
    }));
  const feitos = contam.filter((habito) => habito.feito).length;
  return {
    agenda: [...eventosDoDia(eventos, calendarios, dia), ...tarefasDoDia(tarefas, dia)].sort(porHorario),
    rotina: rotina ? { id: rotina.id, nome: rotina.nome } : null,
    habitos: contam,
    fracao: dia <= hoje && contam.length ? feitos / contam.length : null,
  };
}

// O mês inteiro para a grade: as semanas, cada dia com { dia, foraDoMes, hoje } e o que ele tem
// (ver doDia).
export function doMes(dados, mes, hoje) {
  return gradeDoMes(mes).map((semana) =>
    semana.map((dia) => ({
      dia,
      foraDoMes: mesDe(dia) !== mes,
      hoje: dia === hoje,
      ...doDia(dados, dia, hoje),
    })),
  );
}
