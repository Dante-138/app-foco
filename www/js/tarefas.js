// Aba Tarefas: listas com prazo, no estilo do Google Tasks.
// As tarefas aparecem agrupadas por data; as sem data ficam no fim.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { diasEntre, hoje, somaDias } from './nucleo/datas.js';
import { LIMITES, ORDENS_TAREFAS, VISAO_ESTRELA as ESTRELA } from './nucleo/esquema.js';
import { agrupar, ordenar, quantoFalta, rotuloData } from './nucleo/prazos.js';
import { MAXIMO_DE_INTERVALOS, descrever, proximaData } from './nucleo/repeticao.js';
import { devolver, retirar } from './nucleo/desfazer.js';
import { pedirPermissaoSeFaltar } from './lembretes.js';
import { paraProximaOcorrencia, textoDoProgresso } from './nucleo/subtarefas.js';
import { campoDeSubtarefas } from './subtarefas.js';
import { campoDeAvisos, novaConta } from './conta.js';
import {
  h,
  icone,
  abrirFolha,
  abrirMenu,
  avisarComDesfazer,
  aoSegurar,
  confirmar,
  campo,
  estadoVazio,
  linhaCampo,
  redesenhar,
  reordenavel,
  vibrar,
} from './ui.js';
import { reordenar } from './nucleo/reordenar.js';

let concluidasAbertas = false;

// Tempo da resposta ao concluir: a marca aparece, a linha se recolhe e só então a lista é redesenhada.
const MOSTRAR_MARCA_MS = 380;
const RECOLHER_MS = 240;
let esperaRedesenho = null;

// ---------------------------------------------------------------- ações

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
// ocorrência que a conclusão criou.
function marcarConcluida(tarefa) {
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

// Concluir sem a animação da lista: usado pelo painel. Tarefa que se repete gera a próxima.
export function concluirTarefa(tarefa) {
  if (tarefa.feita) return;
  marcarConcluida(tarefa);
  vibrar('concluido');
  redesenhar();
}

function alternarFeita(tarefa, check) {
  if (tarefa.feita) {
    tarefa.feita = false;
    tarefa.feitaEm = null;
    salvar();
  } else {
    marcarConcluida(tarefa);
  }

  const linhaNaTela = check.closest('.tarefa');
  if (!tarefa.feita) {
    redesenhar(); // reabrir é imediato
    return;
  }

  // Concluir: a tarefa já está salva como feita. A linha fica um instante na tela,
  // com a marca e o título riscado, e se recolhe; antes ela simplesmente sumia.
  vibrar('concluido');
  check.replaceChildren(icone('check'));
  check.setAttribute('aria-checked', 'true');
  linhaNaTela.style.setProperty('height', `${linhaNaTela.offsetHeight}px`);
  linhaNaTela.classList.add('concluindo');
  setTimeout(() => linhaNaTela.classList.add('saindo'), MOSTRAR_MARCA_MS);

  // Um só redesenho, depois da última conclusão: tocar em várias seguidas não corta a animação.
  clearTimeout(esperaRedesenho);
  esperaRedesenho = setTimeout(redesenhar, MOSTRAR_MARCA_MS + RECOLHER_MS);
}

function alternarEstrela(tarefa) {
  tarefa.estrela = !tarefa.estrela;
  salvar();
  redesenhar();
}

// Campos de repetição do formulário da tarefa: a unidade ("Não repete", dias, semanas...)
// e de quantas em quantas. O segundo só aparece quando a tarefa repete.
function camposDeRepeticao(tarefa) {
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
  unidade.value = tarefa?.repeticao?.unidade ?? '';
  const cada = h('input', {
    class: 'entrada',
    type: 'number',
    inputMode: 'numeric',
    min: 1,
    max: MAXIMO_DE_INTERVALOS,
    value: String(tarefa?.repeticao?.cada ?? 1),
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
    limpar() {
      unidade.value = '';
      mostrarCada();
    },
    // Devolve { cada, unidade } ou null. Número fora da faixa é trazido para dentro dela.
    ler() {
      if (!unidade.value) return null;
      const n = Number.parseInt(cada.value, 10);
      const vezes = Math.min(Math.max(Number.isInteger(n) ? n : 1, 1), MAXIMO_DE_INTERVALOS);
      return { cada: vezes, unidade: unidade.value };
    },
  };
}

export function editarTarefa(tarefa) {
  const naEstrela = estado.listaAtiva === ESTRELA;
  const listaPadrao = tarefa?.listaId ?? (naEstrela ? estado.listas[0].id : estado.listaAtiva);

  const titulo = h('input', {
    class: 'campo-grande',
    'aria-label': 'Título',
    type: 'text',
    value: tarefa?.titulo ?? '',
    placeholder: 'Nova tarefa',
    maxLength: LIMITES.tituloTarefa,
    required: true,
    autocomplete: 'off',
  });
  const notas = h('textarea', {
    class: 'campo-nota',
    'aria-label': 'Detalhes',
    rows: 2,
    value: tarefa?.notas ?? '',
    placeholder: 'Detalhes (opcional)',
    maxLength: LIMITES.notasTarefa,
  });
  const subtarefas = campoDeSubtarefas(tarefa);
  const prazo = h('input', { class: 'entrada', type: 'date', value: tarefa?.prazo ?? '' });
  const hora = h('input', { class: 'entrada', type: 'time', value: tarefa?.hora ?? '' });

  const repetir = camposDeRepeticao(tarefa);
  const avisar = campoDeAvisos(tarefa?.avisos ?? []);
  const lista = h(
    'select',
    { class: 'entrada' },
    estado.listas.map((l) => h('option', { value: l.id }, l.nome)),
  );
  lista.value = listaPadrao; // depois de criar as opções

  const atalho = (rotulo, valor) =>
    h(
      'button',
      {
        type: 'button',
        class: 'chip',
        onclick: () => {
          prazo.value = valor;
          if (!valor) {
            // sem data não há horário, repetição nem aviso antecipado
            hora.value = '';
            repetir.limpar();
            avisar.limpar();
          }
        },
      },
      rotulo,
    );

  const aoSalvar = (e) => {
    e.preventDefault();
    const tituloFinal = titulo.value.trim();
    if (!tituloFinal) {
      titulo.value = '';
      titulo.reportValidity();
      return;
    }

    const repeticao = repetir.ler();
    const avisos = avisar.ler();
    const dados = {
      titulo: tituloFinal,
      notas: notas.value.trim(),
      // Horário, repetição ou aviso sem data valem a partir de hoje, como no Google Tasks.
      prazo: prazo.value || (hora.value || repeticao || avisos.length ? hoje() : null),
      hora: hora.value || null,
      repeticao,
      avisos,
      // Sem opção selecionada (lista da tarefa não existe mais), cai na primeira lista.
      listaId: lista.value || estado.listas[0].id,
      subtarefas: subtarefas.ler(),
    };
    if (tarefa) {
      Object.assign(tarefa, dados);
    } else {
      const nova = {
        id: uid(),
        ...dados,
        estrela: naEstrela,
        feita: false,
        criadaEm: Date.now(),
        feitaEm: null,
      };
      // Em Minha ordem a tarefa nova entra no alto, como no Google Tasks; nas outras, a ordem
      // vem da regra escolhida.
      if (estado.ordemTarefas === 'manual') estado.tarefas.unshift(nova);
      else estado.tarefas.push(nova);
    }
    salvar();
    fechar();
    redesenhar();
    // Tarefa com data pode avisar: é a hora de pedir a permissão, se ainda não foi pedida.
    if (dados.prazo) pedirPermissaoSeFaltar();
  };

  const excluir = async () => {
    if (!(await confirmar(`Excluir a tarefa "${tarefa.titulo}"?`))) return;
    const { restantes, removidos } = retirar(estado.tarefas, (t) => t.id === tarefa.id);
    estado.tarefas = restantes;
    salvar();
    fechar();
    redesenhar();
    avisarComDesfazer('Tarefa excluída', () => {
      estado.tarefas = devolver(estado.tarefas, removidos);
      salvar();
      redesenhar();
    });
  };

  // Folha no jeito do iPhone: Cancelar e Salvar na barra do topo, título grande e detalhes
  // sem moldura, e o resto em grupos de linhas. Abre na metade da tela; sobe ao focar um campo.
  const formulario = h(
    'form',
    { class: 'folha-form', onsubmit: aoSalvar },
    h('div', { class: 'grupo-campos livre' }, titulo, notas),
    subtarefas.elemento,
    h('div', { class: 'grupo-campos' }, linhaCampo('Prazo', prazo), linhaCampo('Horário', hora)),
    h(
      'div',
      { class: 'atalhos' },
      atalho('Hoje', hoje()),
      atalho('Amanhã', somaDias(hoje(), 1)),
      atalho('Sem data', ''),
      // Só ao criar: troca esta folha pela da conta mensal, levando o título já digitado.
      tarefa
        ? null
        : h(
            'button',
            {
              type: 'button',
              class: 'chip fantasma',
              onclick: () => {
                fechar();
                novaConta(lista.value || listaPadrao, titulo.value.trim());
              },
            },
            'Conta mensal',
          ),
    ),
    h(
      'div',
      { class: 'grupo-campos' },
      repetir.campoUnidade,
      repetir.campoCada,
      estado.listas.length > 1 ? linhaCampo('Lista', lista) : null,
    ),
    avisar.elemento,
    tarefa
      ? h(
          'div',
          { class: 'grupo-campos' },
          h('button', { type: 'button', class: 'linha-acao perigo', onclick: excluir }, 'Excluir'),
        )
      : null,
  );
  // Enter no título salva, como o botão "Ir" do teclado.
  titulo.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      formulario.requestSubmit();
    }
  });

  const fechar = abrirFolha({
    alturas: true,
    cabecalho: h(
      'div',
      { class: 'folha-barra' },
      h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Cancelar'),
      h('h2', { class: 'folha-titulo' }, tarefa ? 'Editar tarefa' : 'Nova tarefa'),
      h(
        'button',
        { type: 'button', class: 'botao forte', onclick: () => formulario.requestSubmit() },
        'Salvar',
      ),
    ),
    corpo: formulario,
  });

  if (!tarefa) titulo.focus();
}

function editarLista(lista) {
  const nome = h('input', {
    class: 'entrada',
    type: 'text',
    value: lista?.nome ?? '',
    placeholder: 'Ex.: Faculdade',
    maxLength: LIMITES.nomeLista,
    required: true,
  });

  const aoSalvar = (e) => {
    e.preventDefault();
    const nomeFinal = nome.value.trim();
    if (!nomeFinal) {
      nome.value = '';
      nome.reportValidity();
      return;
    }
    if (lista) {
      lista.nome = nomeFinal;
    } else {
      const nova = { id: uid(), nome: nomeFinal };
      estado.listas.push(nova);
      estado.listaAtiva = nova.id;
    }
    salvar();
    fechar();
    redesenhar();
  };

  const fechar = abrirFolha({
    titulo: lista ? 'Renomear lista' : 'Nova lista',
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      campo('Nome', nome),
      h(
        'div',
        { class: 'linha-botoes' },
        h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Cancelar'),
        h('button', { type: 'submit', class: 'botao cheio' }, 'Salvar'),
      ),
    ),
  });
  nome.focus();
  nome.select();
}

async function excluirLista(lista) {
  const quantas = estado.tarefas.filter((t) => t.listaId === lista.id).length;
  const complemento =
    quantas === 0 ? '' : quantas === 1 ? ' e a tarefa dela' : ` e as ${quantas} tarefas dela`;
  if (!(await confirmar(`Excluir a lista "${lista.nome}"${complemento}?`))) return;

  const listas = retirar(estado.listas, (l) => l.id === lista.id);
  const tarefasDaLista = retirar(estado.tarefas, (t) => t.listaId === lista.id);
  const ativa = estado.listaAtiva;
  estado.listas = listas.restantes;
  estado.tarefas = tarefasDaLista.restantes;
  estado.listaAtiva = estado.listas[0].id;
  salvar();
  redesenhar();
  avisarComDesfazer('Lista excluída', () => {
    estado.listas = devolver(estado.listas, listas.removidos);
    estado.tarefas = devolver(estado.tarefas, tarefasDaLista.removidos);
    estado.listaAtiva = ativa;
    salvar();
    redesenhar();
  });
}

// Ordem das tarefas pendentes. Vale para todas as listas e para a visão "com estrela".
const ROTULO_DA_ORDEM = {
  data: 'Data',
  estrela: 'Com estrela primeiro',
  titulo: 'Título',
  criacao: 'Mais recentes primeiro',
  manual: 'Minha ordem',
};

function escolherOrdem() {
  abrirMenu(
    'Ordenar por',
    ORDENS_TAREFAS.map((ordem) => ({
      rotulo: ROTULO_DA_ORDEM[ordem],
      atual: estado.ordemTarefas === ordem,
      acao: () => {
        estado.ordemTarefas = ordem;
        salvar();
        redesenhar();
      },
    })),
  );
}

async function excluirConcluidas(lista) {
  const daLista = (t) => t.listaId === lista.id && t.feita;
  const quantas = estado.tarefas.filter(daLista).length;
  const quais = quantas === 1 ? 'a tarefa concluída' : `as ${quantas} tarefas concluídas`;
  if (!(await confirmar(`Excluir ${quais} da lista "${lista.nome}"?`))) return;

  const { restantes, removidos } = retirar(estado.tarefas, daLista);
  estado.tarefas = restantes;
  salvar();
  redesenhar();
  avisarComDesfazer(quantas === 1 ? '1 tarefa excluída' : `${quantas} tarefas excluídas`, () => {
    estado.tarefas = devolver(estado.tarefas, removidos);
    salvar();
    redesenhar();
  });
}

// A ordem das listas na faixa do topo é a ordem em que estão guardadas.
function moverLista(lista, passo) {
  const de = estado.listas.indexOf(lista);
  const para = de + passo;
  if (de < 0 || para < 0 || para >= estado.listas.length) return;
  estado.listas.splice(de, 1);
  estado.listas.splice(para, 0, lista);
  salvar();
  redesenhar();
}

function menuLista(lista) {
  const posicao = estado.listas.indexOf(lista);
  abrirMenu(lista.nome, [
    { rotulo: `Ordenar por: ${ROTULO_DA_ORDEM[estado.ordemTarefas]}`, acao: escolherOrdem },
    { rotulo: 'Nova conta mensal', acao: () => novaConta(lista.id) },
    { rotulo: 'Renomear lista', acao: () => editarLista(lista) },
    { rotulo: 'Mover para a esquerda', desativado: posicao === 0, acao: () => moverLista(lista, -1) },
    {
      rotulo: 'Mover para a direita',
      desativado: posicao === estado.listas.length - 1,
      acao: () => moverLista(lista, 1),
    },
    {
      rotulo: 'Excluir concluídas',
      perigo: true,
      desativado: !estado.tarefas.some((t) => t.listaId === lista.id && t.feita),
      acao: () => excluirConcluidas(lista),
    },
    {
      rotulo: 'Excluir lista',
      perigo: true,
      desativado: estado.listas.length === 1, // sempre sobra uma lista
      acao: () => excluirLista(lista),
    },
  ]);
}

// --------------------------------------------------------------- desenho

// "2 de 5 subtarefas" na linha da tarefa; nada quando ela não tem subtarefas.
function linhaDasSubtarefas(tarefa) {
  const texto = textoDoProgresso(tarefa.subtarefas);
  return texto ? [h('span', { class: 'tarefa-sub' }, texto)] : [];
}

// Data, horário, contagem e repetição em uma linha só: "sex., 20 de nov., 14:30, em 6 dias,
// repete todo mês". A data só aparece quando o grupo não diz o dia (atrasada, concluída ou
// ordem que não é por data). A contagem regressiva vale para toda pendente com prazo, menos
// nos grupos Hoje e Amanhã, em que o título do grupo já diz; na atrasada, é há quanto venceu.
function textoDoPrazo(tarefa, { atrasada, comPrazo }) {
  if (!tarefa.prazo) return '';
  const dia = hoje();
  const mostrarData = atrasada || tarefa.feita || comPrazo;
  const mostrarFalta = !tarefa.feita && (atrasada || comPrazo || diasEntre(dia, tarefa.prazo) > 1);
  return [
    mostrarData ? rotuloData(tarefa.prazo, dia) : null,
    tarefa.hora,
    mostrarFalta ? quantoFalta(tarefa.prazo, dia) : null,
    tarefa.repeticao ? `repete ${descrever(tarefa.repeticao)}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

// comPrazo: mostra a data na linha. Na ordem por data não precisa, porque o grupo já diz o dia.
function linha(tarefa, { atrasada = false, mostrarLista = false, comPrazo = false } = {}) {
  const detalhes = [];
  const quando = textoDoPrazo(tarefa, { atrasada, comPrazo });
  if (quando) detalhes.push(h('span', { class: `tarefa-sub${atrasada ? ' atrasada' : ''}` }, quando));
  detalhes.push(...linhaDasSubtarefas(tarefa));
  if (mostrarLista) {
    const nomeLista = estado.listas.find((l) => l.id === tarefa.listaId)?.nome;
    if (nomeLista) detalhes.push(h('span', { class: 'tarefa-sub' }, nomeLista));
  }
  // Na lista, a nota aparece resumida em até duas linhas; o texto inteiro fica na edição.
  if (tarefa.notas) detalhes.push(h('span', { class: 'tarefa-sub nota' }, tarefa.notas.split('\n')[0]));

  return h(
    'li',
    { class: `tarefa${tarefa.feita ? ' feita' : ''}`, 'data-id': tarefa.id },
    h(
      'button',
      {
        type: 'button',
        class: 'tarefa-check',
        role: 'checkbox',
        'aria-checked': String(tarefa.feita),
        'aria-label': `${tarefa.feita ? 'Reabrir' : 'Concluir'}: ${tarefa.titulo}`,
        onclick: (e) => alternarFeita(tarefa, e.currentTarget),
      },
      tarefa.feita ? icone('check') : h('span', { class: 'circulo' }),
    ),
    h(
      'button',
      { type: 'button', class: 'tarefa-corpo', onclick: () => editarTarefa(tarefa) },
      h('span', { class: 'tarefa-titulo' }, tarefa.titulo),
      detalhes,
    ),
    h(
      'button',
      {
        type: 'button',
        class: `tarefa-estrela${tarefa.estrela ? ' ativa' : ''}`,
        'aria-pressed': String(tarefa.estrela),
        'aria-label': `Estrela: ${tarefa.titulo}`,
        onclick: () => alternarEstrela(tarefa),
      },
      icone('estrela', { cheio: tarefa.estrela, tam: 22 }),
    ),
  );
}

// Pendentes na ordem escolhida. Por data: um cartão por grupo (Atrasadas, Hoje, Amanhã,
// cada data, Sem data). Nas outras ordens: um cartão só, com a data em cada linha.
function cartoesDasPendentes(pendentes, naEstrela) {
  const diaHoje = hoje();
  if (estado.ordemTarefas === 'data') {
    return agrupar(pendentes, diaHoje).map((g) =>
      h(
        'section',
        { class: `cartao grupo${g.atrasado ? ' atrasado' : ''}${g.chave === 'hoje' ? ' hoje' : ''}` },
        h('h3', { class: 'grupo-titulo' }, g.rotulo),
        h(
          'ul',
          {},
          g.tarefas.map((t) => linha(t, { atrasada: g.atrasado, mostrarLista: naEstrela })),
        ),
      ),
    );
  }
  if (!pendentes.length) return [];
  return [
    h(
      'section',
      { class: 'cartao' },
      h(
        'ul',
        {},
        ordenar(pendentes, estado.ordemTarefas).map((t) =>
          linha(t, {
            atrasada: Boolean(t.prazo) && t.prazo < diaHoje,
            mostrarLista: naEstrela,
            comPrazo: true,
          }),
        ),
      ),
    ),
  ];
}

// Segurar uma tarefa pendente e arrastar muda a ordem dela entre as que estão na tela. Em
// qualquer outra ordem, a ordem da tela vira a Minha ordem, como no Google Tasks; nesse caso o
// aviso traz o Desfazer, que devolve a ordem e a regra de antes (sem desfazer outras mudanças).
function aoArrastarTarefas(ids) {
  const antes = { ids: estado.tarefas.map((t) => t.id), ordem: estado.ordemTarefas };
  estado.tarefas = reordenar(estado.tarefas, ids);
  estado.ordemTarefas = 'manual';
  salvar();
  redesenhar();
  if (antes.ordem === 'manual') return;
  avisarComDesfazer('Lista em Minha ordem', () => {
    if (estado.ordemTarefas !== 'manual') return; // trocou a ordem pelo menu nesse meio-tempo
    estado.tarefas = reordenar(estado.tarefas, antes.ids);
    estado.ordemTarefas = antes.ordem;
    salvar();
    redesenhar();
  });
}

// O arraste fica no #conteudo, que é o mesmo em todas as abas: liga uma vez só. O data-id
// separa as linhas desta aba das do Painel, que usam as mesmas classes.
let arrasteLigado = false;

function render(raiz) {
  if (!arrasteLigado) {
    reordenavel(raiz, {
      linhas: 'li.tarefa[data-id]:not(.feita)',
      pega: '.tarefa-corpo',
      aoSoltar: aoArrastarTarefas,
    });
    arrasteLigado = true;
  }
  const rolagemFaixa = raiz.querySelector('.faixa')?.scrollLeft ?? 0;

  const naEstrela = estado.listaAtiva === ESTRELA;
  let ativa = naEstrela ? null : estado.listas.find((l) => l.id === estado.listaAtiva);
  if (!naEstrela && !ativa) {
    ativa = estado.listas[0];
    estado.listaAtiva = ativa.id;
  }

  const daVisao = estado.tarefas.filter((t) => (naEstrela ? t.estrela : t.listaId === ativa.id));
  const pendentes = daVisao.filter((t) => !t.feita);
  const concluidas = naEstrela ? [] : daVisao.filter((t) => t.feita).sort((a, b) => b.feitaEm - a.feitaEm);

  const irPara = (id) => {
    estado.listaAtiva = id;
    salvar();
    redesenhar();
  };

  const faixa = h(
    'div',
    { class: 'faixa' },
    h(
      'button',
      {
        type: 'button',
        class: `chip${naEstrela ? ' ativo' : ''}`,
        'aria-label': 'Com estrela',
        onclick: () => irPara(ESTRELA),
      },
      icone('estrela', { cheio: true, tam: 18 }),
    ),
    estado.listas.map((l) => {
      const chip = h(
        'button',
        { type: 'button', class: `chip${ativa?.id === l.id ? ' ativo' : ''}`, onclick: () => irPara(l.id) },
        l.nome,
      );
      // Segurar o nome da lista abre o menu dela (renomear, mover na faixa, excluir), sem
      // precisar abrir a lista antes. O mesmo menu continua no botão de opções do cabeçalho.
      aoSegurar(chip, () => menuLista(l));
      return chip;
    }),
    h(
      'button',
      { type: 'button', class: 'chip fantasma', onclick: () => editarLista(null) },
      icone('mais', { tam: 18 }),
      'Nova lista',
    ),
  );

  const blocos = cartoesDasPendentes(pendentes, naEstrela);

  if (!pendentes.length) {
    blocos.push(
      naEstrela
        ? estadoVazio('Nenhuma tarefa com estrela', 'Toque na estrela de uma tarefa para ela aparecer aqui.')
        : estadoVazio(
            concluidas.length ? 'Tudo concluído' : 'Nenhuma tarefa aqui',
            'Toque em + para adicionar uma tarefa.',
            { compacto: concluidas.length > 0 },
          ),
    );
  }

  if (concluidas.length) {
    blocos.push(
      h(
        'section',
        { class: 'cartao' },
        h(
          'button',
          {
            type: 'button',
            class: 'concluidas-topo',
            'aria-expanded': String(concluidasAbertas),
            onclick: () => {
              concluidasAbertas = !concluidasAbertas;
              redesenhar();
            },
          },
          `Concluídas (${concluidas.length})`,
          icone(concluidasAbertas ? 'cima' : 'baixo'),
        ),
        concluidasAbertas
          ? h(
              'ul',
              {},
              concluidas.map((t) => linha(t)),
            )
          : null,
      ),
    );
  }

  raiz.replaceChildren(
    faixa,
    h(
      'div',
      { class: 'cabecalho' },
      h(
        'div',
        {},
        h('h2', {}, naEstrela ? 'Com estrela' : ativa.nome),
        h('p', { class: 'sub' }, pendentes.length === 1 ? '1 pendente' : `${pendentes.length} pendentes`),
      ),
      h(
        'button',
        {
          type: 'button',
          class: 'botao-icone',
          'aria-label': naEstrela ? 'Ordenar por' : 'Opções da lista',
          onclick: () => (naEstrela ? escolherOrdem() : menuLista(ativa)),
        },
        icone('pontos'),
      ),
    ),
    ...blocos,
  );
  faixa.scrollLeft = rolagemFaixa;
  // A lista ativa fica sempre à vista na faixa (ela pode ter mudado de lugar).
  faixa.querySelector('.chip.ativo')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export const tarefas = {
  id: 'tarefas',
  titulo: 'Tarefas',
  rotuloAdicionar: 'Nova tarefa',
  render,
  aoAdicionar: () => editarTarefa(null),
};
