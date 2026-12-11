// Regras da lista de tarefas no jeito do Google Tasks: o chip da data na linha, o contador das
// abas das listas, o deslize que conclui e o arraste que transforma tarefa em subtarefa e volta.
// Lógica pura; a tela fica em js/tarefas.js.

import { diasEntre } from './datas.js';
import { rotuloData } from './prazos.js';
import { LIMITE_DE_SUBTAREFAS } from './subtarefas.js';
import { reordenar } from './reordenar.js';

const RELATIVOS = new Map([
  [-1, 'Ontem'],
  [0, 'Hoje'],
  [1, 'Amanhã'],
]);

// Texto do chip da data: "Hoje", "Amanhã", "Ontem" ou a data ("sex., 20 de nov."), com o
// horário quando houver ("Hoje, 14:30"). dia: hoje, 'AAAA-MM-DD'.
export function rotuloDoChip(prazo, hora, dia) {
  const nome = RELATIVOS.get(diasEntre(dia, prazo)) ?? rotuloData(prazo, dia);
  return hora ? `${nome}, ${hora}` : nome;
}

// Quantas tarefas pendentes cada lista tem: { listaId: número }. Lista sem pendente não aparece.
export function pendentesPorLista(tarefas) {
  const contagem = {};
  for (const t of tarefas) if (!t.feita) contagem[t.listaId] = (contagem[t.listaId] ?? 0) + 1;
  return contagem;
}

// Deslizar a linha para a direita conclui a tarefa, como no Google Tasks.
export const DESLIZE_DA_LINHA = Object.freeze({
  inicio: 12, // px para a direita até o gesto virar deslize da linha
  inclinacao: 1.5, // o movimento para o lado tem que ser essa vez maior que o vertical
  fracao: 0.35, // da largura da linha: soltar depois disso conclui
});

// O dedo andou (dx, dy) desde o toque: é o começo de um deslize da linha?
export function comecouDeslize(dx, dy) {
  return dx >= DESLIZE_DA_LINHA.inicio && dx >= Math.abs(dy) * DESLIZE_DA_LINHA.inclinacao;
}

// Soltou com a linha deslocada dx px, numa linha de "largura" px: conclui?
export function concluiAoSoltar(dx, largura) {
  return dx >= largura * DESLIZE_DA_LINHA.fracao;
}

// Arrastar para o lado: px para a direita (vira subtarefa) ou para a esquerda (volta a tarefa).
export const RECUO_MINIMO = 32;

// -1 (foi para a esquerda), 0 ou 1 (para a direita).
export function recuoDoArraste(dx) {
  if (dx >= RECUO_MINIMO) return 1;
  if (dx <= -RECUO_MINIMO) return -1;
  return 0;
}

// Subtarefa guarda só título e "feita": tarefa com data, detalhes, estrela ou subtarefas
// perderia isso ao virar subtarefa, então fica tarefa.
const cabeEmSubtarefa = (t) => !t.prazo && !t.notas && !t.estrela && !t.subtarefas.length;

// A linha logo acima do lugar onde a linha solta ficou diz de quem ela seria subtarefa: da própria
// linha acima (se for tarefa) ou da mãe dela (se for subtarefa). Devolve { maeId, posicao } ou null.
function lugarSobAcima(ordem, k, tarefas) {
  const acima = ordem[k - 1];
  if (!acima) return null;
  if (!acima.mae) return { maeId: acima.id, posicao: 0 };
  const mae = tarefas.find((t) => t.id === acima.mae);
  return { maeId: acima.mae, posicao: mae.subtarefas.findIndex((s) => s.id === acima.id) + 1 };
}

// Ids das tarefas na ordem da tela, sem as subtarefas (um id de subtarefa pode repetir o de uma
// tarefa em dados vindos de fora).
const idsDasTarefas = (ordem) => ordem.filter((linha) => !linha.mae).map((linha) => linha.id);

const comSubtarefas = (tarefa, subtarefas) => ({ ...tarefa, subtarefas });

// Tarefa solta mais para a direita, logo abaixo de outra: vira subtarefa dela.
function tarefaParaSubtarefa(tarefas, { ordem, k }, gerarId) {
  const tarefa = tarefas.find((t) => t.id === ordem[k].id);
  const lugar = lugarSobAcima(ordem, k, tarefas);
  if (!lugar) return { tarefas: reordenar(tarefas, idsDasTarefas(ordem)), motivo: null };
  if (!cabeEmSubtarefa(tarefa))
    return { tarefas: reordenar(tarefas, idsDasTarefas(ordem)), motivo: 'campos' };
  const mae = tarefas.find((t) => t.id === lugar.maeId);
  if (mae.subtarefas.length >= LIMITE_DE_SUBTAREFAS) {
    return { tarefas: reordenar(tarefas, idsDasTarefas(ordem)), motivo: 'cheia' };
  }
  const subtarefas = [...mae.subtarefas];
  subtarefas.splice(lugar.posicao, 0, { id: gerarId(), titulo: tarefa.titulo, feita: false });
  const novaMae = comSubtarefas(mae, subtarefas);
  return {
    tarefas: tarefas.filter((t) => t !== tarefa).map((t) => (t === mae ? novaMae : t)),
    motivo: null,
  };
}

// Subtarefa solta mais para a esquerda, ou no alto da lista: vira tarefa da mesma lista, logo
// depois da mãe, e as tarefas ficam na ordem da tela.
function subtarefaParaTarefa(tarefas, { ordem, k }, { gerarId, agora }) {
  const { id, mae: maeId } = ordem[k];
  const mae = tarefas.find((t) => t.id === maeId);
  const sub = mae.subtarefas.find((s) => s.id === id);
  const nova = {
    id: gerarId(),
    listaId: mae.listaId,
    titulo: sub.titulo,
    notas: '',
    prazo: null,
    hora: null,
    repeticao: null,
    avisos: [],
    estrela: false,
    feita: sub.feita,
    criadaEm: agora,
    feitaEm: sub.feita ? agora : null,
    subtarefas: [],
  };
  const novaMae = comSubtarefas(
    mae,
    mae.subtarefas.filter((s) => s !== sub),
  );
  const lugar = tarefas.indexOf(mae) + 1;
  const comNova = tarefas.map((t) => (t === mae ? novaMae : t));
  comNova.splice(lugar, 0, nova);
  const ids = ordem.map((linha) => (linha.id === id ? { id: nova.id } : linha));
  return { tarefas: reordenar(comNova, idsDasTarefas(ids)), motivo: null };
}

// Subtarefa que continua subtarefa: vai para debaixo da tarefa da linha acima, no lugar em que
// ficou (pode trocar de mãe).
function moverSubtarefa(tarefas, { ordem, k }) {
  const { id, mae: maeId } = ordem[k];
  const antiga = tarefas.find((t) => t.id === maeId);
  const sub = antiga.subtarefas.find((s) => s.id === id);
  const semEla = tarefas.map((t) =>
    t === antiga
      ? comSubtarefas(
          t,
          t.subtarefas.filter((s) => s !== sub),
        )
      : t,
  );
  const lugar = lugarSobAcima(ordem, k, semEla);
  const destino = semEla.find((t) => t.id === lugar.maeId);
  // Já sem ela, a mãe de antes nunca está cheia: só outra tarefa pode não ter lugar.
  if (destino.subtarefas.length >= LIMITE_DE_SUBTAREFAS) {
    return { tarefas, motivo: 'cheia' };
  }
  const subtarefas = [...destino.subtarefas];
  subtarefas.splice(lugar.posicao, 0, sub);
  return { tarefas: semEla.map((t) => (t === destino ? comSubtarefas(t, subtarefas) : t)), motivo: null };
}

// Resultado de soltar uma linha arrastada na lista.
//   ordem:  as linhas à vista depois do arraste, de cima para baixo: [{ id, mae }] (mae é o id da
//           tarefa dona da subtarefa, ou null na linha de tarefa)
//   id:     a linha que andou
//   recuo:  -1 (o dedo foi para a esquerda), 0 ou 1 (para a direita); ver recuoDoArraste
//   gerar:  { gerarId, agora } para a tarefa ou subtarefa que nasce da troca de nível
// Devolve { tarefas, motivo }: a lista nova (a recebida não muda) e, quando a tarefa não pôde
// virar subtarefa, o porquê: 'campos' (tem data, detalhes, estrela ou subtarefas) ou 'cheia' (a
// tarefa de cima já tem o máximo de subtarefas); senão null.
export function soltarArraste(tarefas, { ordem, id, recuo }, gerar) {
  const k = ordem.findIndex((linha) => linha.id === id);
  const linha = ordem[k];
  if (!linha.mae) {
    if (recuo === 1) return tarefaParaSubtarefa(tarefas, { ordem, k }, gerar.gerarId);
    return { tarefas: reordenar(tarefas, idsDasTarefas(ordem)), motivo: null };
  }
  if (recuo === -1 || k === 0) return subtarefaParaTarefa(tarefas, { ordem, k }, gerar);
  return moverSubtarefa(tarefas, { ordem, k });
}
