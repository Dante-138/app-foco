// Ações sobre uma tarefa que a lista, a tela da tarefa e o Painel usam: concluir (com a próxima
// ocorrência da que repete), reabrir, excluir e concluir uma subtarefa. Todas gravam e oferecem
// o Desfazer quando apagam ou concluem.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { hoje } from './nucleo/datas.js';
import { proximaData } from './nucleo/repeticao.js';
import { devolver, retirar } from './nucleo/desfazer.js';
import { paraProximaOcorrencia } from './nucleo/subtarefas.js';
import { avisarComDesfazer, redesenhar, vibrar } from './ui.js';

// Tarefa que se repete: ao concluir, nasce a próxima ocorrência, e a série segue nela.
// A concluída fica no histórico sem a repetição, para reabrir não criar outra série.
// Devolve o id da próxima, para o Desfazer poder tirá-la.
function criarProximaOcorrencia(tarefa) {
  const id = uid();
  // A próxima fica logo depois da concluída: em Minha ordem, a série não muda de lugar.
  estado.tarefas.splice(estado.tarefas.indexOf(tarefa) + 1, 0, {
    ...tarefa,
    id,
    prazo: proximaData(tarefa.prazo, tarefa.repeticao, hoje()),
    avisos: [...tarefa.avisos],
    feita: false,
    feitaEm: null,
    criadaEm: Date.now(),
    // As subtarefas vão junto, todas por fazer; as da concluída ficam como estavam.
    subtarefas: paraProximaOcorrencia(tarefa.subtarefas, uid),
  });
  tarefa.repeticao = null;
  return id;
}

// Conclui e oferece o Desfazer: reabre a tarefa, devolve a repetição e tira a próxima
// ocorrência que a conclusão criou. Não redesenha: quem chama decide quando.
export function marcarConcluida(tarefa) {
  const repeticao = tarefa.repeticao;
  tarefa.feita = true;
  tarefa.feitaEm = Date.now();
  const proxima = repeticao ? criarProximaOcorrencia(tarefa) : null;
  salvar();
  avisarComDesfazer('Tarefa concluída', () => {
    tarefa.feita = false;
    tarefa.feitaEm = null;
    tarefa.repeticao = repeticao;
    if (proxima) estado.tarefas = estado.tarefas.filter((t) => t.id !== proxima);
    salvar();
    redesenhar();
  });
}

export function reabrir(tarefa) {
  tarefa.feita = false;
  tarefa.feitaEm = null;
  salvar();
}

// Concluir sem a animação da lista: usado pelo Painel e pela tela da tarefa.
export function concluirTarefa(tarefa) {
  if (tarefa.feita) return;
  marcarConcluida(tarefa);
  vibrar('concluido');
  redesenhar();
}

// Como no Google Tasks: exclui na hora, e o aviso traz o Desfazer.
export function excluirTarefa(tarefa) {
  const { restantes, removidos } = retirar(estado.tarefas, (t) => t.id === tarefa.id);
  estado.tarefas = restantes;
  salvar();
  redesenhar();
  avisarComDesfazer('Tarefa excluída', () => {
    estado.tarefas = devolver(estado.tarefas, removidos);
    salvar();
    redesenhar();
  });
}

// Subtarefa concluída na lista: sai das pendentes e fica na tela da tarefa, marcada.
export function concluirSubtarefa(subtarefa) {
  subtarefa.feita = true;
  salvar();
  avisarComDesfazer('Subtarefa concluída', () => {
    subtarefa.feita = false;
    salvar();
    redesenhar();
  });
}
