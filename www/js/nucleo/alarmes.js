// Alarmes e grupos de alarmes: regras puras, sem DOM e sem relógio.
//   grupo  = { id, nome, ligado }   (a chave geral: desligado, nenhum alarme dele toca)
//   alarme = { id, grupoId: id | null, rotulo, hora: 'HH:MM', dias: [0 a 6] (vazio = "uma vez"),
//              data: 'AAAA-MM-DD' | null (só "uma vez": o dia em que toca), ligado }
// "agora" entra sempre por parâmetro, texto local "AAAA-MM-DDTHH:MM" (agoraLocal, em datas.js).
// As operações recebem o estado do app e devolvem um valor novo, sem alterar o recebido:
//   { ok: true, estado, id | ids }   ou   { ok: false, motivo }  (motivo é uma chave de MOTIVO;
//   o texto para a tela está em TEXTO_DO_MOTIVO).

import { deIso, diasValidos, horaValida, somaDias } from './datas.js';
import { devolver } from './desfazer.js';
import { LIMITES } from './esquema.js';
import { idDaNotificacao } from './lembretes.js';
import { rotuloData, rotuloDoDia } from './prazos.js';
import { NOMES_CURTOS_DOS_DIAS } from './rotina-do-dia.js';

// Tetos da tela (a leitura do dado não tem teto).
export const LIMITE_DE_GRUPOS = 30;
export const LIMITE_DE_ALARMES = 100;
export const INTERVALOS_DE_SEQUENCIA = Object.freeze([5, 10, 15, 20, 30]);
export const MINIMO_NA_SEQUENCIA = 2;
export const MAXIMO_NA_SEQUENCIA = 6;
// Quantos dias à frente "ocorrencias" olha, e quantos avisos o plano de notificações leva.
export const DIAS_A_FRENTE = 7;
export const MAXIMO_DE_ALARMES_NO_PLANO = 60;

// O tipo dos avisos do plano de notificações que vêm dos alarmes (planejarAlarmes).
export const TIPO_DE_AVISO_DO_ALARME = 'alarme';

export const MOTIVO = Object.freeze({
  LIMITE_DE_GRUPOS: 'limite-de-grupos',
  LIMITE_DE_ALARMES: 'limite-de-alarmes',
  HORA_INVALIDA: 'hora-invalida',
  GRUPO_INEXISTENTE: 'grupo-inexistente',
  ALARME_INEXISTENTE: 'alarme-inexistente',
  SEQUENCIA_INVALIDA: 'sequencia-invalida',
});

export const TEXTO_DO_MOTIVO = Object.freeze({
  [MOTIVO.LIMITE_DE_GRUPOS]: `Limite de ${LIMITE_DE_GRUPOS} grupos`,
  [MOTIVO.LIMITE_DE_ALARMES]: `Limite de ${LIMITE_DE_ALARMES} alarmes`,
  [MOTIVO.HORA_INVALIDA]: 'Hora inválida',
  [MOTIVO.GRUPO_INEXISTENTE]: 'Grupo não encontrado',
  [MOTIVO.ALARME_INEXISTENTE]: 'Alarme não encontrado',
  [MOTIVO.SEQUENCIA_INVALIDA]: 'Sequência inválida',
});

const aparar = (valor, limite) => (typeof valor === 'string' ? valor.trim().slice(0, limite).trim() : '');
const falha = (motivo) => ({ ok: false, motivo });

// ------------------------------------------------------------------ leitura

const grupoDe = (alarme, grupos) => grupos.find((g) => g.id === alarme.grupoId) ?? null;

// "Uma vez" que já passou, ou que não tem data: o que conta é depois de agora (no minuto exato
// da hora ele já passou).
const jaPassou = (alarme, agora) => alarme.data === null || `${alarme.data}T${alarme.hora}` <= agora;

// O que a chave do alarme mostra na tela: ligado e, sendo "uma vez", ainda por vir. Não olha o
// grupo (a chave do grupo é outra).
export const chaveDoAlarme = (alarme, agora) =>
  alarme.ligado && (alarme.dias.length > 0 || !jaPassou(alarme, agora));

// A chave do alarme ligada e o grupo (se existir) ligado. Grupo que não existe vale como sem
// grupo.
export const alarmeAtivo = (alarme, grupos, agora) =>
  chaveDoAlarme(alarme, agora) && grupoDe(alarme, grupos)?.ligado !== false;

// Uma vez em que o alarme toca, no formato de "ocorrencias".
function ocorrenciaDe(alarme, dia, grupos) {
  const grupo = grupoDe(alarme, grupos);
  return {
    dia,
    hora: alarme.hora,
    quando: `${dia}T${alarme.hora}`,
    alarmeId: alarme.id,
    rotulo: alarme.rotulo,
    grupoId: grupo?.id ?? null,
    grupoNome: grupo?.nome ?? null,
  };
}

// Em ordem de tempo; no empate, pelo rótulo e depois pelo id.
const porTempo = (a, b) =>
  a.quando.localeCompare(b.quando) ||
  a.rotulo.localeCompare(b.rotulo) ||
  a.alarmeId.localeCompare(b.alarmeId);

// As vezes em que os alarmes ativos tocam depois de "agora" e até o mesmo minuto "dias" dias
// depois, incluído. Em ordem de tempo; no empate, pelo rótulo e depois pelo id.
//   [{ dia, hora, quando, alarmeId, rotulo, grupoId | null, grupoNome | null }]
export function ocorrencias(estado, agora, dias = DIAS_A_FRENTE) {
  const hoje = agora.slice(0, 10);
  const limite = `${somaDias(hoje, dias)}T${agora.slice(11)}`;
  const grupos = estado.gruposDeAlarme;
  const ativos = estado.alarmes.filter((alarme) => alarmeAtivo(alarme, grupos, agora));
  const saida = [];
  for (let passo = 0; passo <= dias; passo += 1) {
    const dia = somaDias(hoje, passo);
    const semana = deIso(dia).getDay();
    for (const alarme of ativos) {
      const toca = alarme.dias.length ? alarme.dias.includes(semana) : alarme.data === dia;
      const quando = `${dia}T${alarme.hora}`;
      if (!toca || quando <= agora || quando > limite) continue;
      saida.push(ocorrenciaDe(alarme, dia, grupos));
    }
  }
  return saida.sort(porTempo);
}

// As horas das ocorrências seguintes do mesmo grupo no mesmo dia, em ordem (vazia sem grupo).
const horasSeguintes = (primeira, demais) =>
  primeira.grupoId === null
    ? []
    : demais.filter((o) => o.grupoId === primeira.grupoId && o.dia === primeira.dia).map((o) => o.hora);

// O "uma vez" ativo mais próximo, ou null. Serve quando a janela de "ocorrencias" está vazia: aí
// só sobra "uma vez" com a data longe (vem de cópia e pode estar anos à frente), e não há laço dia
// a dia. Alarme com dias sempre toca dentro da janela, então não chega aqui.
function umaVezMaisProximo(estado, agora) {
  const grupos = estado.gruposDeAlarme;
  const [primeira, ...demais] = estado.alarmes
    .filter((alarme) => alarmeAtivo(alarme, grupos, agora))
    .map((alarme) => ocorrenciaDe(alarme, alarme.data, grupos))
    .sort(porTempo);
  return primeira ? { ...primeira, sequencia: horasSeguintes(primeira, demais) } : null;
}

// A primeira ocorrência, ou null. "sequencia" traz as horas das ocorrências seguintes do mesmo
// grupo no mesmo dia, em ordem (vazia sem grupo ou sozinho no dia). Sem ocorrência na janela de
// DIAS_A_FRENTE, vale o "uma vez" ativo mais próximo: null só quando não há alarme ativo.
export function proximoAlarme(estado, agora) {
  const [primeira, ...demais] = ocorrencias(estado, agora);
  if (!primeira) return umaVezMaisProximo(estado, agora);
  return { ...primeira, sequencia: horasSeguintes(primeira, demais) };
}

const doisDigitos = (n) => String(n).padStart(2, '0');

// As horas "HH:MM" de uma sequência; a primeira é o início e a lista para antes de passar de
// 23:59. Intervalo fora da lista, quantidade fora de 2 a 6 ou início inválido: lista vazia.
export function horasDaSequencia({ inicio, intervalo, quantidade }) {
  const valida =
    horaValida(inicio) &&
    INTERVALOS_DE_SEQUENCIA.includes(intervalo) &&
    Number.isInteger(quantidade) &&
    quantidade >= MINIMO_NA_SEQUENCIA &&
    quantidade <= MAXIMO_NA_SEQUENCIA;
  if (!valida) return [];
  const [h, m] = inicio.split(':').map(Number);
  const horas = [];
  for (let i = 0; i < quantidade; i += 1) {
    const minutos = h * 60 + m + i * intervalo;
    if (minutos >= 24 * 60) break;
    horas.push(`${doisDigitos(Math.floor(minutos / 60))}:${doisDigitos(minutos % 60)}`);
  }
  return horas;
}

// A linha do próximo alarme no alto da tela: "Próximo: amanhã 06:00 · Acordar" (hoje, sem o dia).
// proximo: o resultado de proximoAlarme; dia: hoje, 'AAAA-MM-DD'.
export function textoDoProximo(proximo, dia) {
  if (!proximo) return 'Nenhum alarme ligado';
  const quando = [rotuloDoDia(proximo.dia, dia), proximo.hora].filter(Boolean).join(' ');
  return `Próximo: ${juntar(quando, proximo.rotulo)}`;
}

// O texto curto da linha do alarme.
export function resumoDeRepeticao(alarme, agora) {
  const { dias } = alarme;
  if (dias.length === 7) return 'Todos os dias';
  if (dias.join() === '1,2,3,4,5') return 'Dias úteis';
  if (dias.join() === '0,6') return 'Fim de semana';
  if (dias.length) return dias.map((d) => NOMES_CURTOS_DOS_DIAS[d]).join(', ');
  if (jaPassou(alarme, agora)) return 'Uma vez';
  const hoje = agora.slice(0, 10);
  if (alarme.data === hoje) return 'Hoje';
  if (alarme.data === somaDias(hoje, 1)) return 'Amanhã';
  return rotuloData(alarme.data, hoje);
}

// Quantos alarmes estão ativos agora.
export const contarAtivos = (estado, agora) =>
  estado.alarmes.filter((alarme) => alarmeAtivo(alarme, estado.gruposDeAlarme, agora)).length;

// Quantos alarmes cada grupo tem (ligados ou não): Map id do grupo -> quantidade, com todos os
// grupos, também os vazios.
export function alarmesPorGrupo(estado) {
  const contagem = new Map(estado.gruposDeAlarme.map((grupo) => [grupo.id, 0]));
  for (const { grupoId } of estado.alarmes) {
    if (contagem.has(grupoId)) contagem.set(grupoId, contagem.get(grupoId) + 1);
  }
  return contagem;
}

// Os alarmes em ordem de hora; no empate, pelo rótulo e depois pelo id.
const porHora = (a, b) =>
  a.hora.localeCompare(b.hora) || a.rotulo.localeCompare(b.rotulo) || a.id.localeCompare(b.id);

// O que a tela mostra: cada grupo, na ordem em que estão guardados, com os alarmes dele em ordem
// de hora (ligados ou não), e os alarmes sem grupo (também os de grupo que não existe).
//   { grupos: [{ id, nome, ligado, alarmes: [alarme] }], semGrupo: [alarme] }
export function listarAlarmes(estado) {
  const existentes = new Set(estado.gruposDeAlarme.map((g) => g.id));
  return {
    grupos: estado.gruposDeAlarme.map((grupo) => ({
      ...grupo,
      alarmes: estado.alarmes.filter((a) => a.grupoId === grupo.id).sort(porHora),
    })),
    semGrupo: estado.alarmes.filter((a) => !existentes.has(a.grupoId)).sort(porHora),
  };
}

const juntar = (...partes) => partes.filter(Boolean).join(' · ');

// As ocorrências no formato dos avisos que o plano de notificações junta (ver avisos-do-dia.js).
// O id é estável: o mesmo alarme no mesmo dia e na mesma hora tem sempre o mesmo número. A hora
// entra nele para que, mudando a hora, o aviso da hora velha saia do plano e seja cancelado.
export function planejarAlarmes(estado, agora, maximo = MAXIMO_DE_ALARMES_NO_PLANO) {
  return ocorrencias(estado, agora)
    .slice(0, maximo)
    .map((o) => ({
      id: idDaNotificacao(`alarme:${o.alarmeId}:${o.dia}:${o.hora}`),
      tipo: TIPO_DE_AVISO_DO_ALARME,
      dia: o.dia,
      titulo: o.rotulo || 'Alarme',
      corpo: juntar(o.hora, o.grupoNome),
      quando: o.quando,
      habitoId: null,
      comFeito: false,
    }));
}

// ---------------------------------------------------------------- operações

// Hoje, se a hora ainda não passou; senão amanhã.
const dataDaProximaVez = (hora, agora) => {
  const hoje = agora.slice(0, 10);
  return hora > agora.slice(11) ? hoje : somaDias(hoje, 1);
};

const motivoDoAlarme = ({ hora, grupoId }, grupos) => {
  if (!horaValida(hora)) return MOTIVO.HORA_INVALIDA;
  if (grupoId !== null && !grupos.some((g) => g.id === grupoId)) return MOTIVO.GRUPO_INEXISTENTE;
  return null;
};

// O alarme no formato guardado. Sem dias ("uma vez"), a data é a da próxima vez que a hora chega,
// a não ser que "manterData" traga a data que o alarme já tinha.
function montarAlarme({ id, grupoId, rotulo, hora, dias, ligado }, agora, manterData = false, data = null) {
  const diasCertos = diasValidos(dias);
  const dataCerta = manterData ? data : dataDaProximaVez(hora, agora);
  return {
    id,
    grupoId,
    rotulo: aparar(rotulo, LIMITES.rotuloAlarme),
    hora,
    dias: diasCertos,
    data: diasCertos.length ? null : dataCerta,
    ligado,
  };
}

const comGrupos = (estado, gruposDeAlarme) => ({ ...estado, gruposDeAlarme });
const comAlarmes = (estado, alarmes) => ({ ...estado, alarmes });
const trocar = (lista, id, novo) => lista.map((item) => (item.id === id ? novo : item));

export function criarGrupo(estado, nome, gerarId) {
  if (estado.gruposDeAlarme.length >= LIMITE_DE_GRUPOS) return falha(MOTIVO.LIMITE_DE_GRUPOS);
  const grupo = { id: gerarId(), nome: aparar(nome, LIMITES.nomeGrupoDeAlarme) || 'Grupo', ligado: true };
  return { ok: true, estado: comGrupos(estado, [...estado.gruposDeAlarme, grupo]), id: grupo.id };
}

function mudarGrupo(estado, grupoId, mudar) {
  const grupo = estado.gruposDeAlarme.find((g) => g.id === grupoId);
  if (!grupo) return falha(MOTIVO.GRUPO_INEXISTENTE);
  return { ok: true, estado: comGrupos(estado, trocar(estado.gruposDeAlarme, grupoId, mudar(grupo))) };
}

// Nome vazio (ou só espaços) mantém o nome que o grupo tinha.
export const renomearGrupo = (estado, grupoId, nome) =>
  mudarGrupo(estado, grupoId, (grupo) => ({
    ...grupo,
    nome: aparar(nome, LIMITES.nomeGrupoDeAlarme) || grupo.nome,
  }));

// Só a chave do grupo muda: o "ligado" de cada alarme fica como estava.
export const ligarGrupo = (estado, grupoId, ligado) =>
  mudarGrupo(estado, grupoId, (grupo) => ({ ...grupo, ligado: ligado === true }));

// Excluir o grupo exclui os alarmes dele.
export function excluirGrupo(estado, grupoId) {
  if (!estado.gruposDeAlarme.some((g) => g.id === grupoId)) return falha(MOTIVO.GRUPO_INEXISTENTE);
  return {
    ok: true,
    estado: {
      ...estado,
      gruposDeAlarme: estado.gruposDeAlarme.filter((g) => g.id !== grupoId),
      alarmes: estado.alarmes.filter((a) => a.grupoId !== grupoId),
    },
  };
}

// campos: { grupoId (padrão null), rotulo, hora, dias }. Sem dias é "uma vez".
export function criarAlarme(estado, campos, agora, gerarId) {
  if (estado.alarmes.length >= LIMITE_DE_ALARMES) return falha(MOTIVO.LIMITE_DE_ALARMES);
  const { grupoId = null, rotulo, hora, dias } = campos;
  const motivo = motivoDoAlarme({ hora, grupoId }, estado.gruposDeAlarme);
  if (motivo) return falha(motivo);
  const alarme = montarAlarme({ id: gerarId(), grupoId, rotulo, hora, dias, ligado: true }, agora);
  return { ok: true, estado: comAlarmes(estado, [...estado.alarmes, alarme]), id: alarme.id };
}

// mudancas: os campos de criarAlarme que mudam; o resto fica. O "ligado" não muda aqui.
// A data de um "uma vez" só é recalculada quando a hora mudou ou o alarme tinha dias; só o rótulo
// ou o grupo mudando (ou a folha salvando os mesmos valores), a data fica como estava, também
// quando é nula ou já passou.
export function editarAlarme(estado, alarmeId, mudancas, agora) {
  const atual = estado.alarmes.find((a) => a.id === alarmeId);
  if (!atual) return falha(MOTIVO.ALARME_INEXISTENTE);
  const campos = { ...atual, ...mudancas };
  const motivo = motivoDoAlarme(campos, estado.gruposDeAlarme);
  if (motivo) return falha(motivo);
  const recalcula = atual.dias.length > 0 || campos.hora !== atual.hora;
  const alarme = montarAlarme(
    { ...campos, id: atual.id, ligado: atual.ligado },
    agora,
    !recalcula,
    atual.data,
  );
  return { ok: true, estado: comAlarmes(estado, trocar(estado.alarmes, alarmeId, alarme)) };
}

// Ligar um "uma vez" vencido põe a data na próxima vez que a hora chega.
export function ligarAlarme(estado, alarmeId, ligado, agora) {
  const atual = estado.alarmes.find((a) => a.id === alarmeId);
  if (!atual) return falha(MOTIVO.ALARME_INEXISTENTE);
  const venceu = atual.dias.length === 0 && jaPassou(atual, agora);
  const alarme = {
    ...atual,
    ligado: ligado === true,
    data: ligado === true && venceu ? dataDaProximaVez(atual.hora, agora) : atual.data,
  };
  return { ok: true, estado: comAlarmes(estado, trocar(estado.alarmes, alarmeId, alarme)) };
}

export function excluirAlarme(estado, alarmeId) {
  if (!estado.alarmes.some((a) => a.id === alarmeId)) return falha(MOTIVO.ALARME_INEXISTENTE);
  return {
    ok: true,
    estado: comAlarmes(
      estado,
      estado.alarmes.filter((a) => a.id !== alarmeId),
    ),
  };
}

// Devolve um alarme excluído (o desfazer da tela) à posição que ele tinha na lista. Se o grupo
// dele não existe mais, volta sem grupo. Já havendo um alarme com o mesmo id, não duplica. No teto
// de alarmes, recusa.
export function devolverAlarme(estado, alarme, posicao) {
  if (estado.alarmes.some((a) => a.id === alarme.id)) return { ok: true, estado };
  if (estado.alarmes.length >= LIMITE_DE_ALARMES) return falha(MOTIVO.LIMITE_DE_ALARMES);
  const grupoId = estado.gruposDeAlarme.some((g) => g.id === alarme.grupoId) ? alarme.grupoId : null;
  const volta = [{ item: { ...alarme, grupoId }, indice: posicao }];
  return { ok: true, estado: comAlarmes(estado, devolver(estado.alarmes, volta)) };
}

// Uma sequência vira alarmes comuns do grupo, um por hora de horasDaSequencia. O que passaria
// de 23:59 não é criado. Sem dias ("uma vez"), todos os alarmes têm a mesma data: a da próxima vez
// que a primeira hora chega. campos: { grupoId, inicio, intervalo, quantidade, rotulo, dias }.
// Se não couber no teto, não cria nenhum.
export function criarSequencia(estado, campos, agora, gerarId) {
  const { grupoId, rotulo, dias } = campos;
  if (!estado.gruposDeAlarme.some((g) => g.id === grupoId)) return falha(MOTIVO.GRUPO_INEXISTENTE);
  const horas = horasDaSequencia(campos);
  if (!horas.length) return falha(MOTIVO.SEQUENCIA_INVALIDA);
  if (estado.alarmes.length + horas.length > LIMITE_DE_ALARMES) return falha(MOTIVO.LIMITE_DE_ALARMES);
  const data = dataDaProximaVez(horas[0], agora);
  const novos = horas.map((hora) =>
    montarAlarme({ id: gerarId(), grupoId, rotulo, hora, dias, ligado: true }, agora, true, data),
  );
  return {
    ok: true,
    estado: comAlarmes(estado, [...estado.alarmes, ...novos]),
    ids: novos.map((a) => a.id),
  };
}
