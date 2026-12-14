// Modelo do Painel, o dia numa tela só: as três barras, a rotina de agora, os hábitos que faltam,
// as tarefas, a agenda e o próximo aviso. Lógica pura: recebe o estado, a data e a hora e devolve
// o que a tela desenha; bloco sem nada para mostrar vem como null (ou lista vazia) e a tela não
// o desenha.

import { deIso, somaDias } from './datas.js';
import { cumprido, valorDoDia } from './habito-calculo.js';
import { porPrazo, rotuloData, rotuloDoDia } from './prazos.js';
import { horarioDaRotina } from './rotina-horario.js';
import { sequenciasEmRisco } from './em-risco.js';
import { agendaPorDia } from './agenda.js';
import { TIPO_DE_AVISO_DO_ALARME } from './alarmes.js';

export const PROXIMOS_DA_ROTINA = 3;
export const TAREFAS_NO_PAINEL = 8;
export const DIAS_DA_AGENDA_NO_PAINEL = 3; // hoje e os 2 dias seguintes

// Como a tela chama cada origem de aviso. O alarme não entra aqui: ele tem bloco próprio (o
// "Próximo alarme"), e o bloco do aviso o ignora (ver proximoAviso).
const ORIGENS = Object.freeze({
  tarefa: 'Tarefa',
  habito: 'Hábito',
  rotina: 'Rotina',
  manha: 'Resumo do dia',
  noite: 'Revisão do dia',
});

// A rotina no Painel. Devolve null sem rotina ou sem itens.
//   destaque:  { item, feito }: o item do horário atual, marcado ou não (tocar marca e desmarca);
//              sem horário que já chegou, o primeiro que falta. Null com a rotina toda feita.
//   proximos:  os que faltam depois do destaque, na ordem da rotina (o que ficou para trás vem
//              no fim), até o limite; o próximo item com horário entra sempre, mesmo além dele
//   depois:    { id, faltam } do próximo item com horário que falta marcar; faltam em minutos
//   atrasados: itens de horário anterior ao atual ainda sem marca
//   feita:     nada falta: a tela mostra só "Rotina feita"
function blocoDaRotina(rotina, marcadas, hora) {
  const itens = rotina ? rotina.itens.filter((item) => item.tipo === 'item') : [];
  if (!itens.length) return null;
  const { atual, atualFeito, proximo, faltam, atrasados } = horarioDaRotina(itens, marcadas, hora);

  const inicio = atual ? itens.indexOf(atual) : 0;
  const pendentes = [...itens.slice(inicio), ...itens.slice(0, inicio)].filter(
    (item) => !marcadas.has(item.id),
  );
  const feita = pendentes.length === 0;
  const destaque = feita ? null : { item: atual ?? pendentes[0], feito: atual !== null && atualFeito };

  const proximos = pendentes.filter((item) => item !== destaque?.item).slice(0, PROXIMOS_DA_ROTINA);
  const depois = proximo && !marcadas.has(proximo.id) ? proximo : null;
  if (depois && depois !== destaque?.item && !proximos.includes(depois)) proximos.push(depois);

  return {
    nome: rotina.nome,
    feitos: itens.filter((item) => marcadas.has(item.id)).length,
    total: itens.length,
    feita,
    destaque,
    proximos,
    depois: depois ? { id: depois.id, faltam } : null,
    atrasados,
  };
}

// Os hábitos de hoje que ainda faltam, na ordem da lista, e o contador "feitos de total". Pular o
// dia, ser dia de folga do hábito ou de pausa tira da conta. Cada linha traz, em emRisco, a
// sequência (em dias) que acaba hoje se o hábito ficar em branco, ou null. "manter" é o hábito
// que acabou de ser marcado: fica na lista neste desenho, para a resposta ao toque aparecer.
function blocoDosHabitos({ habitos, registros, dia, pausas, manter }) {
  const contam = habitos.filter(
    (x) => !x.arquivado && valorDoDia(x, registros[x.id], dia, pausas) !== 'pulado',
  );
  const feitos = contam.filter((x) => cumprido(x, registros[x.id]?.[dia])).length;
  const emRisco = new Map(
    sequenciasEmRisco(habitos, registros, dia, pausas).map(({ habito, dias }) => [habito.id, dias]),
  );
  const pendentes = contam
    .filter((x) => !cumprido(x, registros[x.id]?.[dia]) || x.id === manter)
    .map((habito) => ({ habito, emRisco: emRisco.get(habito.id) ?? null }));
  return { feitos, total: contam.length, pendentes };
}

// As tarefas pendentes com prazo até hoje, as atrasadas primeiro, até o limite; o que passa dele
// vira "restantes". Cada linha traz o texto de baixo: a data da atrasada (que não muda) e a hora.
// amanha: quantas tarefas pendentes vencem amanhã. Null sem nada disso.
function blocoDasTarefas(tarefas, dia) {
  const pendentes = tarefas.filter((t) => !t.feita && t.prazo).sort(porPrazo);
  const doDia = pendentes.filter((t) => t.prazo <= dia);
  const amanha = pendentes.filter((t) => t.prazo === somaDias(dia, 1)).length;
  if (!doDia.length && !amanha) return null;
  return {
    total: doDia.length,
    atrasadas: doDia.filter((t) => t.prazo < dia).length,
    linhas: doDia.slice(0, TAREFAS_NO_PAINEL).map((tarefa) => {
      const atrasada = tarefa.prazo < dia;
      const sub = [atrasada ? rotuloData(tarefa.prazo, dia) : null, tarefa.hora].filter(Boolean).join(', ');
      return { tarefa, atrasada, sub };
    }),
    restantes: Math.max(0, doDia.length - TAREFAS_NO_PAINEL),
    amanha,
  };
}

// As três barras do dia, cada uma { chave, nome, feitos, total, parcelas } (total 0: nada pedido).
//   Disciplina = hábitos cumpridos entre os que o dia pede;
//   Execução   = itens marcados da rotina aberta;
//   Entrega    = das tarefas com prazo até hoje, as concluídas hoje contra essas mais as que faltam.
// parcelas: de onde vem o número, uma linha cada, { rotulo, valor }. Null quando as três estão em zero.
function barras({ habitos, rotina, tarefas, dia }) {
  // Concluída hoje: a marca de conclusão (em milissegundos) é de hoje, no fuso do aparelho.
  const inicioDoDia = deIso(dia).getTime();
  const entregues = tarefas.filter(
    (t) => t.feita && t.prazo && t.prazo <= dia && t.feitaEm >= inicioDoDia,
  ).length;
  const faltam = tarefas.filter((t) => !t.feita && t.prazo && t.prazo <= dia).length;

  const lista = [
    {
      chave: 'disciplina',
      nome: 'Disciplina',
      feitos: habitos.feitos,
      total: habitos.total,
      parcelas: [
        { rotulo: 'Hábitos cumpridos hoje', valor: habitos.feitos },
        { rotulo: 'Hábitos que o dia pede', valor: habitos.total },
      ],
    },
    {
      chave: 'execucao',
      nome: 'Execução',
      feitos: rotina?.feitos ?? 0,
      total: rotina?.total ?? 0,
      parcelas: [
        { rotulo: 'Itens da rotina marcados', valor: rotina?.feitos ?? 0 },
        { rotulo: 'Itens da rotina', valor: rotina?.total ?? 0 },
      ],
    },
    {
      chave: 'entrega',
      nome: 'Entrega',
      feitos: entregues,
      total: entregues + faltam,
      parcelas: [
        { rotulo: 'Tarefas concluídas hoje', valor: entregues },
        { rotulo: 'Tarefas atrasadas e de hoje que faltam', valor: faltam },
      ],
    },
  ];
  return lista.some((barra) => barra.total > 0) ? lista : null;
}

// O próximo aviso que o app vai disparar: { quando, hora, titulo, origem, rotuloDaOrigem,
// rotuloDoDia }. avisos: o plano de notificações, em qualquer ordem (cada um com quando, titulo
// e tipo); o que já passou fica de fora, e entre os que faltam vale o de menor quando (empate: o
// primeiro da lista). rotuloDoDia é vazio quando o aviso é de hoje. O aviso de alarme fica de
// fora: o alarme tem o bloco dele (blocoDoAlarme).
function proximoAviso(avisos, dia, hora) {
  const agora = `${dia}T${hora}`;
  let aviso = null;
  for (const candidato of avisos) {
    if (candidato.tipo === TIPO_DE_AVISO_DO_ALARME) continue;
    if (candidato.quando > agora && (!aviso || candidato.quando < aviso.quando)) aviso = candidato;
  }
  if (!aviso) return null;
  return {
    quando: aviso.quando,
    hora: aviso.quando.slice(11),
    titulo: aviso.titulo,
    origem: aviso.tipo,
    rotuloDaOrigem: ORIGENS[aviso.tipo] ?? 'Aviso',
    rotuloDoDia: rotuloDoDia(aviso.quando.slice(0, 10), dia),
  };
}

// O próximo alarme: { hora, rotuloDoDia, rotulo, grupo, depois, semAviso }, ou null sem alarme
// ativo (a tela escreve "Nenhum alarme ligado"). proximo: o resultado de proximoAlarme
// (nucleo/alarmes.js); rotuloDoDia é vazio quando o alarme é de hoje; grupo é o nome do grupo ou
// null; depois são as horas seguintes do mesmo grupo no mesmo dia; semAviso: a chave "Lembretes"
// está desligada, o horário aparece mas nada vai avisar.
function blocoDoAlarme(proximo, dia, lembretes) {
  if (!proximo) return null;
  return {
    hora: proximo.hora,
    rotuloDoDia: rotuloDoDia(proximo.dia, dia),
    rotulo: proximo.rotulo,
    grupo: proximo.grupoNome,
    depois: proximo.sequencia,
    semAviso: !lembretes,
  };
}

// rotina: a rotina aberta (ou null); marcadas: Set com os ids marcados hoje nela.
// dia: hoje, 'AAAA-MM-DD'; hora: agora, 'HH:MM'; pausas: as férias e feriados do estado.
// eventos e calendarios: a agenda guardada (nucleo/agenda.js); avisos: o plano de notificações.
// alarme: o resultado de proximoAlarme (nucleo/alarmes.js) ou null; lembretes: a chave geral das
// notificações (estado.lembretes); manter: id do hábito recém-marcado (ver blocoDosHabitos).
// Devolve { barras, rotina, habitos, tarefas, agenda, alarme, aviso }. Cada bloco vem null (a
// agenda, lista vazia) quando não há nada para mostrar nele; sem hábito faltando, o bloco dos
// hábitos some.
export function resumoDoDia({
  rotina,
  marcadas,
  habitos,
  registros,
  tarefas,
  dia,
  hora,
  pausas = [],
  eventos = [],
  calendarios = [],
  avisos = [],
  alarme = null,
  lembretes = true,
  manter = null,
}) {
  const daRotina = blocoDaRotina(rotina, marcadas, hora);
  const dosHabitos = blocoDosHabitos({ habitos, registros, dia, pausas, manter });
  return {
    barras: barras({ habitos: dosHabitos, rotina: daRotina, tarefas, dia }),
    rotina: daRotina,
    habitos: dosHabitos.pendentes.length ? dosHabitos : null,
    tarefas: blocoDasTarefas(tarefas, dia),
    agenda: agendaPorDia(eventos, calendarios, dia, DIAS_DA_AGENDA_NO_PAINEL),
    alarme: blocoDoAlarme(alarme, dia, lembretes),
    aviso: proximoAviso(avisos, dia, hora),
  };
}
