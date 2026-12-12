// Tarefa aberta, como no Google Tasks: tela cheia, com voltar, estrela e opções no topo, a lista
// (toque para mover a tarefa de lista), o título grande e as linhas de detalhes, data/hora e
// subtarefas. O que muda vale na hora, sem botão de salvar; o texto digitado é gravado ao sair
// do campo e ao fechar a tela.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { hoje } from './nucleo/datas.js';
import { LIMITES } from './nucleo/esquema.js';
import { descrever } from './nucleo/repeticao.js';
import { LIMITE_DE_SUBTAREFAS } from './nucleo/subtarefas.js';
import { rotuloDoChip } from './nucleo/tarefas-lista.js';
import { RESERVADAS } from './nucleo/fluxo.js';
import { pedirPermissaoSeFaltar } from './lembretes.js';
import { h, icone, redesenhar } from './ui.js';
import { abrirFolhaTarefas, folhaDeOpcoes } from './tarefas-folhas.js';
import { iconeTarefas } from './tarefas-icones.js';
import { escolherDataHora, semData } from './tarefa-data.js';
import { concluirTarefa, excluirTarefa, reabrir } from './tarefas-acoes.js';
import { virarHabitoDaTarefa, virarTarefaDaIdeia } from './fluxo-acoes.js';

// "Avisa 1 e 3 dias antes" para a linha da data; nada quando a tarefa não tem aviso antecipado.
function textoDosAvisos(avisos) {
  if (!avisos.length) return '';
  const numeros = avisos.map(String);
  const ultimo = numeros.pop();
  const lista = numeros.length ? `${numeros.join(', ')} e ${ultimo}` : ultimo;
  return `Avisa ${lista} ${avisos.at(-1) === 1 ? 'dia' : 'dias'} antes`;
}

// Campo de texto que cresce com o conteúdo, como os do Tasks.
const areaDeTexto = (props) => h('textarea', { rows: 1, autocomplete: 'off', ...props });

// Linha com ícone à esquerda e o conteúdo dela.
const linhaComIcone = (nomeDoIcone, ...conteudo) =>
  h('div', { class: 'tarefa-tela-linha' }, iconeTarefas(nomeDoIcone), h('div', {}, conteudo));

// Linha da data/hora: o chip com a data (toque muda, o X tira) ou o convite para definir.
function linhaDaData(tarefa) {
  const caixa = h('div');
  const escolher = () =>
    escolherDataHora(tarefa, (novos) => {
      Object.assign(tarefa, novos);
      salvar();
      desenhar();
      if (tarefa.prazo) pedirPermissaoSeFaltar();
    });
  const desenhar = () => {
    if (!tarefa.prazo) {
      caixa.replaceChildren(
        h(
          'button',
          { type: 'button', class: 'tarefa-tela-convite', onclick: escolher },
          'Adicionar data/hora',
        ),
      );
      return;
    }
    const atrasada = !tarefa.feita && tarefa.prazo < hoje();
    const detalhes = [
      tarefa.repeticao ? `Repete ${descrever(tarefa.repeticao)}` : '',
      textoDosAvisos(tarefa.avisos),
    ];
    caixa.replaceChildren(
      h(
        'span',
        { class: `tasks-chip${atrasada ? ' atrasada' : ''}` },
        h(
          'button',
          { type: 'button', class: 'tasks-chip-texto', 'aria-label': 'Mudar data/hora', onclick: escolher },
          tarefa.repeticao ? iconeTarefas('repetir', { tam: 16 }) : null,
          rotuloDoChip(tarefa.prazo, tarefa.hora, hoje()),
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'tasks-chip-x',
            'aria-label': 'Remover data/hora',
            onclick: () => {
              Object.assign(tarefa, semData());
              salvar();
              desenhar();
            },
          },
          icone('x', { tam: 16 }),
        ),
      ),
      ...detalhes.filter(Boolean).map((texto) => h('p', { class: 'tarefa-tela-dica' }, texto)),
    );
  };
  desenhar();
  return linhaComIcone('relogio', caixa);
}

// Subtarefas: cada uma com o círculo, o texto editável e o X; embaixo, "Adicionar subtarefas".
// Trabalha direto na tarefa; texto em branco tira a subtarefa ao gravar.
function linhaDasSubtarefas(tarefa) {
  const lista = h('ul', { class: 'tarefa-tela-subs' });
  const nova = h('input', {
    class: 'tarefa-tela-sub-texto',
    type: 'text',
    'aria-label': 'Nova subtarefa',
    placeholder: 'Nova subtarefa',
    maxLength: LIMITES.tituloTarefa,
    autocomplete: 'off',
    enterKeyHint: 'next',
    hidden: true,
  });
  const adicionar = h(
    'button',
    {
      type: 'button',
      class: 'tarefa-tela-convite',
      onclick: () => {
        nova.hidden = false;
        nova.focus();
      },
    },
    'Adicionar subtarefas',
  );

  // Apara os textos e tira as em branco, sem trocar os objetos: as linhas na tela seguem valendo.
  const gravar = () => {
    for (const sub of tarefa.subtarefas) sub.titulo = sub.titulo.trim();
    tarefa.subtarefas = tarefa.subtarefas.filter((sub) => sub.titulo);
    salvar();
  };
  const acrescentar = () => {
    const titulo = nova.value.trim();
    if (!titulo || tarefa.subtarefas.length >= LIMITE_DE_SUBTAREFAS) return;
    tarefa.subtarefas.push({ id: uid(), titulo, feita: false });
    nova.value = '';
    gravar();
    desenhar();
  };
  nova.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    acrescentar();
  });
  nova.addEventListener('change', acrescentar);

  const desenhar = () => {
    lista.replaceChildren(
      ...tarefa.subtarefas.map((sub) =>
        h(
          'li',
          { class: `tarefa-tela-sub${sub.feita ? ' feita' : ''}` },
          h(
            'button',
            {
              type: 'button',
              class: 'tarefa-check',
              role: 'checkbox',
              'aria-checked': String(sub.feita),
              'aria-label': `Subtarefa feita: ${sub.titulo}`,
              onclick: () => {
                sub.feita = !sub.feita;
                gravar();
                desenhar();
              },
            },
            sub.feita ? icone('check') : h('span', { class: 'circulo' }),
          ),
          h('input', {
            class: 'tarefa-tela-sub-texto',
            type: 'text',
            'aria-label': 'Subtarefa',
            value: sub.titulo,
            maxLength: LIMITES.tituloTarefa,
            autocomplete: 'off',
            // Sem redesenhar: o toque que tirou o foco (no X de outra linha, por exemplo) segue
            // valendo. Só o texto apagado tira a linha.
            onchange: (e) => {
              sub.titulo = e.target.value;
              gravar();
              if (!sub.titulo) {
                desenhar();
                return;
              }
              const [check, , remover] = e.target.parentElement.children;
              check.setAttribute('aria-label', `Subtarefa feita: ${sub.titulo}`);
              remover.setAttribute('aria-label', `Remover a subtarefa ${sub.titulo}`);
            },
          }),
          h(
            'button',
            {
              type: 'button',
              class: 'botao-icone',
              'aria-label': `Remover a subtarefa ${sub.titulo}`,
              onclick: () => {
                tarefa.subtarefas = tarefa.subtarefas.filter((outra) => outra !== sub);
                gravar();
                desenhar();
              },
            },
            icone('x', { tam: 20 }),
          ),
        ),
      ),
    );
    const cheia = tarefa.subtarefas.length >= LIMITE_DE_SUBTAREFAS;
    adicionar.hidden = cheia;
    if (cheia) nova.hidden = true;
  };
  desenhar();

  return {
    elemento: linhaComIcone('subtarefa', lista, nova, adicionar),
    // Ao fechar: o texto ainda no campo de nova subtarefa entra também.
    gravar: () => {
      acrescentar();
      gravar();
    },
  };
}

function seletorDaLista(tarefa, aoMudar) {
  const nome = () => estado.listas.find((l) => l.id === tarefa.listaId)?.nome ?? estado.listas[0].nome;
  const botao = h('button', {
    type: 'button',
    class: 'tarefa-tela-lista',
    'aria-haspopup': 'true',
    onclick: () =>
      folhaDeOpcoes({
        titulo: 'Mover para',
        comMarca: true,
        opcoes: estado.listas.map((l) => ({
          rotulo: l.nome,
          atual: l.id === tarefa.listaId,
          acao: () => {
            tarefa.listaId = l.id;
            salvar();
            desenhar();
            aoMudar();
          },
        })),
      }),
  });
  const desenhar = () => {
    botao.setAttribute('aria-label', `Lista: ${nome()}`);
    botao.replaceChildren(h('span', {}, nome()), iconeTarefas('triangulo'));
  };
  desenhar();
  return botao;
}

export function abrirDetalhe(tarefa) {
  let excluida = false;
  const titulo = areaDeTexto({
    class: 'tarefa-tela-titulo',
    'aria-label': 'Título',
    value: tarefa.titulo,
    maxLength: LIMITES.tituloTarefa,
    enterKeyHint: 'done',
  });
  const notas = areaDeTexto({
    class: 'tarefa-tela-notas',
    'aria-label': 'Detalhes',
    placeholder: 'Adicionar detalhes',
    value: tarefa.notas,
    maxLength: LIMITES.notasTarefa,
  });
  // O título é uma linha só: Enter termina a edição.
  titulo.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    titulo.blur();
  });
  const gravarTextos = () => {
    const novo = titulo.value.trim();
    if (novo) tarefa.titulo = novo;
    else titulo.value = tarefa.titulo; // título em branco não vale: volta o de antes
    tarefa.notas = notas.value.trim();
  };
  for (const campo of [titulo, notas]) {
    campo.addEventListener('change', () => {
      gravarTextos();
      salvar();
    });
  }

  const estrela = h('button', {
    type: 'button',
    class: 'botao-icone tarefa-tela-estrela',
    onclick: () => {
      tarefa.estrela = !tarefa.estrela;
      salvar();
      desenharEstrela();
    },
  });
  const desenharEstrela = () => {
    estrela.classList.toggle('ativa', tarefa.estrela);
    estrela.setAttribute('aria-pressed', String(tarefa.estrela));
    estrela.setAttribute('aria-label', tarefa.estrela ? 'Remover estrela' : 'Adicionar estrela');
    estrela.replaceChildren(icone('estrela', { cheio: tarefa.estrela }));
  };
  desenharEstrela();

  const subtarefas = linhaDasSubtarefas(tarefa);
  const gravarTudo = () => {
    gravarTextos();
    subtarefas.gravar();
  };

  const concluir = h(
    'button',
    {
      type: 'button',
      class: 'tarefa-tela-concluir',
      onclick: () => {
        gravarTudo();
        fechar();
        if (tarefa.feita) {
          reabrir(tarefa);
          redesenhar();
        } else {
          concluirTarefa(tarefa);
        }
      },
    },
    tarefa.feita ? 'Marcar como não concluída' : 'Marcar como concluída',
  );

  // Só a ideia e o problema (tarefa de lista reservada) viram tarefa; o botão acompanha a lista.
  const virar = h(
    'button',
    {
      type: 'button',
      class: 'tarefa-tela-virar',
      onclick: () => {
        gravarTudo();
        fechar();
        virarTarefaDaIdeia(tarefa);
      },
    },
    'Virar tarefa',
  );
  const mostrarVirar = () => {
    virar.hidden = !RESERVADAS.includes(tarefa.listaId);
  };
  mostrarVirar();

  const opcoes = () =>
    folhaDeOpcoes({
      opcoes: [
        {
          rotulo: 'Virar hábito',
          acao: () => {
            gravarTudo();
            fechar();
            virarHabitoDaTarefa(tarefa);
          },
        },
        {
          rotulo: 'Excluir',
          acao: () => {
            excluida = true;
            fechar();
            excluirTarefa(tarefa);
          },
        },
      ],
    });

  const corpo = h(
    'div',
    { class: 'tarefa-tela-dentro' },
    h(
      'div',
      { class: 'tarefa-tela-cartao' },
      h(
        'div',
        { class: 'tarefa-tela-barra' },
        h(
          'button',
          { type: 'button', class: 'botao-icone', 'aria-label': 'Voltar', onclick: () => fechar() },
          iconeTarefas('voltar'),
        ),
        h('span', { class: 'espaco' }),
        estrela,
        h(
          'button',
          { type: 'button', class: 'botao-icone', 'aria-label': 'Mais opções', onclick: opcoes },
          icone('pontos'),
        ),
      ),
      seletorDaLista(tarefa, mostrarVirar),
      titulo,
      linhaComIcone('detalhes', notas),
      linhaDaData(tarefa),
      subtarefas.elemento,
    ),
    h('div', { class: 'tarefa-tela-rodape' }, virar, concluir),
  );

  const fechar = abrirFolhaTarefas({
    classe: 'tarefa-tela',
    corpo,
    fecharNoFundo: false,
    aoFechar: () => {
      if (!excluida) {
        gravarTudo();
        salvar();
      }
      redesenhar();
    },
  });
  // A tela abre sem teclado; o cursor só vai para um campo quando a pessoa toca nele.
  corpo.closest('dialog').setAttribute('aria-label', 'Tarefa');
  return fechar;
}
