// "Definir data/hora": a folha que escolhe o dia, o horário, a repetição e os avisos antecipados
// de uma tarefa. Serve à folha "Nova tarefa" e à tela da tarefa. No Google Tasks a repetição
// mora no mesmo lugar que a data; os avisos antes do prazo são do Foco.

import { hoje, somaDias } from './nucleo/datas.js';
import { MAXIMO_DE_INTERVALOS } from './nucleo/repeticao.js';
import { campoDeAvisos } from './conta.js';
import { h, linhaCampo } from './ui.js';
import { abrirFolhaTarefas } from './tarefas-folhas.js';

// Os campos de data de uma tarefa sem data (um objeto novo a cada vez: a lista de avisos é dela).
export const semData = () => ({ prazo: null, hora: null, repeticao: null, avisos: [] });

// Campos de repetição: a unidade ("Não repete", dias, semanas...) e de quantas em quantas. O
// segundo só aparece quando a tarefa repete.
function camposDeRepeticao(repeticao) {
  const unidade = h(
    'select',
    { class: 'entrada' },
    [
      ['', 'Não repete'],
      ['dia', 'Dias'],
      ['semana', 'Semanas'],
      ['mes', 'Meses'],
      ['ano', 'Anos'],
    ].map(([valor, rotulo]) => h('option', { value: valor }, rotulo)),
  );
  unidade.value = repeticao?.unidade ?? '';
  const cada = h('input', {
    class: 'entrada',
    type: 'number',
    inputMode: 'numeric',
    min: 1,
    max: MAXIMO_DE_INTERVALOS,
    value: String(repeticao?.cada ?? 1),
  });
  const campoCada = linhaCampo('A cada', cada);
  const mostrarCada = () => {
    campoCada.hidden = !unidade.value;
  };
  unidade.addEventListener('change', mostrarCada);
  mostrarCada();

  return {
    campoUnidade: linhaCampo('Repetir', unidade),
    campoCada,
    // Devolve { cada, unidade } ou null. Número fora da faixa é trazido para dentro dela.
    ler() {
      if (!unidade.value) return null;
      const n = Number.parseInt(cada.value, 10);
      const vezes = Math.min(Math.max(Number.isInteger(n) ? n : 1, 1), MAXIMO_DE_INTERVALOS);
      return { cada: vezes, unidade: unidade.value };
    },
  };
}

// valores: { prazo, hora, repeticao, avisos } de agora. aoConcluir recebe os escolhidos, no
// mesmo formato. Horário, repetição ou aviso sem dia valem a partir de hoje, como no Google Tasks.
export function escolherDataHora(valores, aoConcluir) {
  const prazo = h('input', { class: 'entrada', type: 'date', value: valores.prazo ?? '' });
  const hora = h('input', { class: 'entrada', type: 'time', value: valores.hora ?? '' });
  const repetir = camposDeRepeticao(valores.repeticao);
  const avisar = campoDeAvisos(valores.avisos);

  // Hoje e Amanhã: o atalho do dia escolhido fica marcado, também quando o dia vem do campo.
  const atalhos = h('div', { class: 'atalhos' });
  const marcarAtalho = () => {
    for (const botao of atalhos.children) botao.classList.toggle('ativo', botao.dataset.dia === prazo.value);
  };
  const atalho = (rotulo, valor) =>
    h(
      'button',
      {
        type: 'button',
        class: 'chip',
        'data-dia': valor,
        onclick: () => {
          prazo.value = valor;
          marcarAtalho();
        },
      },
      rotulo,
    );
  atalhos.append(atalho('Hoje', hoje()), atalho('Amanhã', somaDias(hoje(), 1)));
  prazo.addEventListener('input', marcarAtalho);
  marcarAtalho();

  const concluir = () => {
    const repeticao = repetir.ler();
    const avisos = avisar.ler();
    const dia = prazo.value || (hora.value || repeticao || avisos.length ? hoje() : null);
    fechar();
    aoConcluir(dia ? { prazo: dia, hora: hora.value || null, repeticao, avisos } : semData());
  };

  const fechar = abrirFolhaTarefas({
    classe: 'tasks-data',
    corpo: h(
      'div',
      { class: 'tasks-data-corpo' },
      h('h2', { class: 'tasks-opcoes-titulo' }, 'Definir data/hora'),
      atalhos,
      h(
        'div',
        { class: 'grupo-campos' },
        linhaCampo('Data', prazo),
        linhaCampo('Horário', hora),
        repetir.campoUnidade,
        repetir.campoCada,
      ),
      avisar.elemento,
      h(
        'div',
        { class: 'tasks-data-botoes' },
        h('button', { type: 'button', class: 'tasks-texto-botao', onclick: () => fechar() }, 'Cancelar'),
        h('button', { type: 'button', class: 'tasks-texto-botao', onclick: concluir }, 'Concluído'),
      ),
    ),
  });
}
