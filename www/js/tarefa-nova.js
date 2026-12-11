// Folha "Nova tarefa", como no Google Tasks: o título com o teclado aberto e, embaixo, os ícones
// de detalhes, data/hora e estrela, com o Salvar à direita (só vale com texto). Enter salva e
// deixa a folha aberta para a próxima; o Salvar salva e fecha. Fechar sem salvar guarda o que foi
// digitado para a próxima vez que a folha abrir.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { hoje } from './nucleo/datas.js';
import { LIMITES, VISAO_ESTRELA } from './nucleo/esquema.js';
import { rotuloDoChip } from './nucleo/tarefas-lista.js';
import { pedirPermissaoSeFaltar } from './lembretes.js';
import { h, icone, redesenhar } from './ui.js';
import { abrirFolhaTarefas } from './tarefas-folhas.js';
import { iconeTarefas } from './tarefas-icones.js';
import { escolherDataHora, semData } from './tarefa-data.js';

let rascunho = null;

const vazia = () => ({
  titulo: '',
  notas: '',
  ...semData(),
  avisos: [],
  estrela: estado.listaAtiva === VISAO_ESTRELA,
});

// Grava a tarefa nova na lista aberta (na visão "com estrela", na primeira lista, já com estrela).
// Em Minha ordem a nova entra no alto, como no Google Tasks; nas outras, a ordem vem da regra.
function criar(dados) {
  const listaAtiva = estado.listas.find((l) => l.id === estado.listaAtiva) ?? estado.listas[0];
  const nova = {
    id: uid(),
    listaId: listaAtiva.id,
    titulo: dados.titulo,
    notas: dados.notas,
    prazo: dados.prazo,
    hora: dados.hora,
    repeticao: dados.repeticao,
    avisos: dados.avisos,
    estrela: dados.estrela,
    feita: false,
    criadaEm: Date.now(),
    feitaEm: null,
    subtarefas: [],
  };
  if (estado.ordemTarefas === 'manual') estado.tarefas.unshift(nova);
  else estado.tarefas.push(nova);
  salvar();
  redesenhar();
  // Tarefa com data pode avisar: é a hora de pedir a permissão, se ainda não foi pedida.
  if (nova.prazo) pedirPermissaoSeFaltar();
}

export function abrirNovaTarefa() {
  let dados = rascunho ?? vazia();
  rascunho = null;
  let salvou = false;

  const titulo = h('input', {
    class: 'tasks-nova-titulo',
    type: 'text',
    'aria-label': 'Título',
    placeholder: 'Nova tarefa',
    value: dados.titulo,
    maxLength: LIMITES.tituloTarefa,
    autocomplete: 'off',
    enterKeyHint: 'done',
  });
  const notas = h('textarea', {
    class: 'tasks-nova-detalhes',
    'aria-label': 'Detalhes',
    placeholder: 'Adicionar detalhes',
    rows: 1,
    value: dados.notas,
    maxLength: LIMITES.notasTarefa,
    hidden: !dados.notas,
  });
  const chips = h('div', { class: 'tasks-nova-chips' });
  const estrela = h('button', { type: 'button', class: 'botao-icone tasks-nova-estrela' });
  const botaoSalvar = h('button', { type: 'button', class: 'tasks-texto-botao' }, 'Salvar');

  const definirData = () =>
    escolherDataHora(dados, (novos) => {
      Object.assign(dados, novos);
      desenhar();
      titulo.focus();
    });

  function desenhar() {
    botaoSalvar.disabled = !titulo.value.trim();
    estrela.classList.toggle('ativa', dados.estrela);
    estrela.setAttribute('aria-pressed', String(dados.estrela));
    estrela.setAttribute('aria-label', 'Adicionar estrela');
    estrela.replaceChildren(icone('estrela', { cheio: dados.estrela }));
    chips.replaceChildren(
      ...(dados.prazo
        ? [
            h(
              'span',
              { class: 'tasks-chip' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'tasks-chip-texto',
                  'aria-label': 'Mudar data/hora',
                  onclick: definirData,
                },
                dados.repeticao ? iconeTarefas('repetir', { tam: 16 }) : null,
                rotuloDoChip(dados.prazo, dados.hora, hoje()),
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'tasks-chip-x',
                  'aria-label': 'Remover data/hora',
                  onclick: () => {
                    Object.assign(dados, semData());
                    desenhar();
                  },
                },
                icone('x', { tam: 16 }),
              ),
            ),
          ]
        : []),
    );
  }

  // Devolve se gravou: sem título não grava.
  const gravar = () => {
    const texto = titulo.value.trim();
    if (!texto) return false;
    criar({ ...dados, titulo: texto, notas: notas.value.trim() });
    return true;
  };

  titulo.addEventListener('input', desenhar);
  titulo.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!gravar()) return;
    // Pronta para a próxima, com o teclado aberto.
    dados = vazia();
    titulo.value = '';
    notas.value = '';
    notas.hidden = true;
    desenhar();
    titulo.focus();
  });
  estrela.addEventListener('click', () => {
    dados.estrela = !dados.estrela;
    desenhar();
  });
  botaoSalvar.addEventListener('click', () => {
    if (!gravar()) return;
    salvou = true;
    fechar();
  });

  const fechar = abrirFolhaTarefas({
    classe: 'tasks-nova',
    corpo: h(
      'div',
      { class: 'tasks-nova-corpo' },
      titulo,
      notas,
      chips,
      h(
        'div',
        { class: 'tasks-nova-barra' },
        h(
          'button',
          {
            type: 'button',
            class: 'botao-icone',
            'aria-label': 'Adicionar detalhes',
            onclick: () => {
              notas.hidden = false;
              notas.focus();
            },
          },
          iconeTarefas('detalhes'),
        ),
        h(
          'button',
          { type: 'button', class: 'botao-icone', 'aria-label': 'Definir data/hora', onclick: definirData },
          iconeTarefas('relogio'),
        ),
        estrela,
        h('span', { class: 'espaco' }),
        botaoSalvar,
      ),
    ),
    aoFechar: () => {
      // Fechou com texto e sem salvar: fica guardado para a próxima abertura.
      const sobrou = titulo.value.trim() || notas.value.trim();
      rascunho = !salvou && sobrou ? { ...dados, titulo: titulo.value, notas: notas.value } : null;
    },
  });
  desenhar();
  titulo.focus();
}
