// Os passos do fluxo ideia > tarefa > hábito > rotina na tela: chamam o núcleo (nucleo/fluxo.js),
// aplicam o estado novo e oferecem o Desfazer, que desfaz só o que o passo fez. Quem chama fecha
// antes a tela de onde veio: o aviso de baixo fica atrás de uma tela cheia.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { LIMITES } from './nucleo/esquema.js';
import {
  desfazerHabito,
  moverTarefa,
  porNaRotina,
  tirarDaRotina,
  virarHabito,
  virarTarefa,
} from './nucleo/fluxo.js';
import { avisar, avisarComDesfazer, redesenhar } from './ui.js';
import { folhaDeOpcoes } from './tarefas-folhas.js';

export const SEM_LISTA_DE_TAREFAS = 'Falta uma lista de tarefas';

// Troca os dados pelo estado novo (as partes que o passo não tocou continuam as mesmas).
export function aplicar(novo) {
  Object.assign(estado, novo);
  salvar();
  redesenhar();
}

// "Virar tarefa": a ideia ou o problema vai para a lista das tarefas comuns.
export function virarTarefaDaIdeia(tarefa) {
  const { id, listaId } = tarefa;
  const novo = virarTarefa(estado, id);
  if (novo === estado) {
    avisar(SEM_LISTA_DE_TAREFAS);
    return;
  }
  aplicar(novo);
  avisarComDesfazer('Virou tarefa', () => aplicar(moverTarefa(estado, id, listaId)));
}

// "Virar hábito": nasce um hábito diário com o nome da tarefa, e a tarefa é concluída.
export function virarHabitoDaTarefa(tarefa) {
  const habitoId = uid();
  const novo = virarHabito(estado, { tarefaId: tarefa.id, habitoId }, Date.now());
  if (novo === estado) return;
  aplicar(novo);
  avisarComDesfazer('Virou hábito', () => aplicar(desfazerHabito(estado, { habitoId, antes: tarefa })));
}

// "Pôr na rotina": um item com o nome do hábito, ligado a ele, no fim da rotina. Com mais de uma
// rotina, pergunta qual. A tela do hábito fecha depois da escolha e antes do aviso.
export function porHabitoNaRotina(habito, fecharTela) {
  const poe = (rotina) => {
    fecharTela();
    const itemId = uid();
    const novo = porNaRotina(estado, { habitoId: habito.id, rotinaId: rotina.id, itemId });
    if (novo === estado) {
      avisar(`Uma rotina pode ter até ${LIMITES.itensPorRotina} linhas.`);
      return;
    }
    aplicar(novo);
    avisarComDesfazer('Posto na rotina', () =>
      aplicar(tirarDaRotina(estado, { rotinaId: rotina.id, itemId })),
    );
  };
  if (estado.rotinas.length === 1) {
    poe(estado.rotinas[0]);
    return;
  }
  folhaDeOpcoes({
    titulo: 'Pôr na rotina',
    opcoes: estado.rotinas.map((rotina) => ({ rotulo: rotina.nome, acao: () => poe(rotina) })),
  });
}
