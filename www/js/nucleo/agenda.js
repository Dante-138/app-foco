// Agenda do Painel: do iCal de um calendário para os eventos guardados (formato em
// nucleo/rede.js), e deles para o que o Painel mostra hoje e amanhã. Lógica pura.

import { somaDias } from './datas.js';
import { lerIcal, pareceIcal } from './ical.js';
import { EVENTOS_POR_CALENDARIO } from './rede.js';

// A janela lida e guardada, para o calendário do mês ter os eventos de cada dia: de 7 dias
// antes de hoje até 42 dias depois (50 dias contando hoje). O Painel só mostra hoje e amanhã.
export const DIAS_ANTES_DA_AGENDA = 7;
export const DIAS_DEPOIS_DA_AGENDA = 42;
export const DIAS_DA_AGENDA = DIAS_ANTES_DA_AGENDA + 1 + DIAS_DEPOIS_DA_AGENDA;

// texto: o corpo que o calendário respondeu; dia: hoje, 'AAAA-MM-DD'.
// Devolve os eventos da janela no formato guardado, ou null quando a resposta não é um
// calendário (página de erro, por exemplo): aí quem chama mantém o que já tinha.
export function eventosDoCalendario(texto, calendarioId, dia) {
  if (!pareceIcal(texto)) return null;
  return lerIcal(texto, {
    de: somaDias(dia, -DIAS_ANTES_DA_AGENDA),
    dias: DIAS_DA_AGENDA,
    teto: EVENTOS_POR_CALENDARIO,
  }).map((ocorrencia) => ({
    calendarioId,
    titulo: ocorrencia.titulo,
    dia: ocorrencia.dia,
    hora: ocorrencia.hora,
  }));
}

// Troca os eventos de um calendário pelos que acabaram de ser lidos; os dos outros ficam.
export function trocarEventos(eventos, calendarioId, novos) {
  return [...eventos.filter((evento) => evento.calendarioId !== calendarioId), ...novos];
}

// Dia inteiro primeiro, depois pelo relógio; no empate, pelo título.
const porHora = (a, b) => (a.hora ?? '').localeCompare(b.hora ?? '') || a.titulo.localeCompare(b.titulo);

// eventos e calendarios: do formato guardado; dia: hoje.
// Devolve { hoje, amanha }, cada um com [{ hora: 'HH:MM' | null, titulo, calendario: nome }].
export function agendaDoDia(eventos, calendarios, dia) {
  const nomes = new Map(calendarios.map((calendario) => [calendario.id, calendario.nome]));
  const doDia = (quando) =>
    eventos
      .filter((evento) => evento.dia === quando && nomes.has(evento.calendarioId))
      .sort(porHora)
      .map((evento) => ({
        hora: evento.hora,
        titulo: evento.titulo,
        calendario: nomes.get(evento.calendarioId),
      }));
  return { hoje: doDia(dia), amanha: doDia(somaDias(dia, 1)) };
}
