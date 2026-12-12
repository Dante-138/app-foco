// Aba Tarefas, no desenho do Google Tasks: abas das listas com sublinhado e contador, o cartão da
// lista com Ordenar e Mais opções, as tarefas com as subtarefas recuadas embaixo, o chip da data e
// as concluídas recolhidas no fim. Segurar e arrastar muda a ordem (para a direita vira subtarefa,
// para a esquerda volta a tarefa); deslizar a linha para a direita conclui.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { hoje } from './nucleo/datas.js';
import { LIMITES, VISAO_ESTRELA as ESTRELA } from './nucleo/esquema.js';
import { agrupar, ordenar } from './nucleo/prazos.js';
import { devolver, retirar } from './nucleo/desfazer.js';
import { pendentesPorLista, recuoDoArraste, rotuloDoChip, soltarArraste } from './nucleo/tarefas-lista.js';
import { novaConta } from './conta.js';
import {
  h,
  icone,
  abrirFolha,
  avisar,
  avisarComDesfazer,
  aoSegurar,
  confirmar,
  campo,
  estadoVazio,
  redesenhar,
  reordenavel,
  vibrar,
} from './ui.js';
import { folhaDeOpcoes } from './tarefas-folhas.js';
import { iconeTarefas } from './tarefas-icones.js';
import { concluirSubtarefa, concluirTarefa, marcarConcluida, reabrir } from './tarefas-acoes.js';
import { abrirDetalhe } from './tarefa-detalhe.js';
import { abrirNovaTarefa } from './tarefa-nova.js';
import { ligarDeslizeDasLinhas } from './tarefas-deslize.js';

export { concluirTarefa };

// Usado pelo calendário do mês para abrir uma tarefa.
export function editarTarefa(tarefa) {
  abrirDetalhe(tarefa);
}

let concluidasAbertas = false;

// Tempo da resposta ao concluir: a marca aparece, a linha se recolhe e só então a lista é redesenhada.
const MOSTRAR_MARCA_MS = 380;
const RECOLHER_MS = 240;
let esperaRedesenho = null;

// ---------------------------------------------------------------- ações

// A linha fica um instante na tela, com a marca e o título riscado, e se recolhe. Um só
// redesenho, depois da última conclusão: tocar em várias seguidas não corta a animação.
function recolherLinha(check) {
  const linhaNaTela = check.closest('.tarefa');
  vibrar('concluido');
  check.replaceChildren(icone('check'));
  check.setAttribute('aria-checked', 'true');
  linhaNaTela.style.setProperty('height', `${linhaNaTela.offsetHeight}px`);
  linhaNaTela.classList.add('concluindo');
  setTimeout(() => linhaNaTela.classList.add('saindo'), MOSTRAR_MARCA_MS);
  clearTimeout(esperaRedesenho);
  esperaRedesenho = setTimeout(redesenhar, MOSTRAR_MARCA_MS + RECOLHER_MS);
}

function alternarFeita(tarefa, check) {
  if (tarefa.feita) {
    reabrir(tarefa);
    redesenhar(); // reabrir é imediato
    return;
  }
  marcarConcluida(tarefa);
  recolherLinha(check);
}

function alternarEstrela(tarefa) {
  tarefa.estrela = !tarefa.estrela;
  salvar();
  redesenhar();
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

// As ordens do menu "Ordenar por", na ordem do Google Tasks. A ordem por prazo do Tasks não
// entra: o Foco tem uma data só por tarefa (a "Data").
const ORDENS_DO_MENU = [
  ['manual', 'Minha ordem'],
  ['data', 'Data'],
  ['estrela', 'Marcadas com estrela recentemente'],
  ['titulo', 'Título'],
];

// A antiga "Mais recentes primeiro" (que o Tasks não tem) segue valendo para quem já a usava:
// aparece no fim, marcada, só enquanto é a escolhida. Trocada por outra, sai do menu.
const ORDEM_ANTIGA = ['criacao', 'Mais recentes primeiro'];

function escolherOrdem() {
  const ordens = estado.ordemTarefas === ORDEM_ANTIGA[0] ? [...ORDENS_DO_MENU, ORDEM_ANTIGA] : ORDENS_DO_MENU;
  folhaDeOpcoes({
    titulo: 'Ordenar por',
    comMarca: true,
    opcoes: ordens.map(([ordem, rotulo]) => ({
      rotulo,
      atual: estado.ordemTarefas === ordem,
      acao: () => {
        estado.ordemTarefas = ordem;
        salvar();
        redesenhar();
      },
    })),
  });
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

// A ordem das abas das listas é a ordem em que estão guardadas.
function moverLista(lista, passo) {
  const de = estado.listas.indexOf(lista);
  const para = de + passo;
  if (de < 0 || para < 0 || para >= estado.listas.length) return;
  estado.listas.splice(de, 1);
  estado.listas.splice(para, 0, lista);
  salvar();
  redesenhar();
}

// Mais opções da lista, como no Google Tasks; a lista padrão (a primeira) não pode ser excluída.
// Depois, o que é do Foco: a conta mensal e, segurando o nome da lista, mover a aba para os lados.
function menuLista(lista, { comMover = false } = {}) {
  const posicao = estado.listas.indexOf(lista);
  const padrao = posicao === 0;
  const mover = [
    { rotulo: 'Mover para a esquerda', desativado: padrao, acao: () => moverLista(lista, -1) },
    {
      rotulo: 'Mover para a direita',
      desativado: posicao === estado.listas.length - 1,
      acao: () => moverLista(lista, 1),
    },
  ];
  folhaDeOpcoes({
    // Segurando a aba, a lista pode não ser a aberta: o nome dela vai no alto.
    titulo: comMover ? lista.nome : null,
    opcoes: [
      { rotulo: 'Renomear lista', acao: () => editarLista(lista) },
      {
        rotulo: 'Excluir lista',
        desativado: padrao,
        dica: padrao ? 'Não é possível excluir a lista padrão' : null,
        acao: () => excluirLista(lista),
      },
      {
        rotulo: 'Excluir todas as tarefas concluídas',
        desativado: !estado.tarefas.some((t) => t.listaId === lista.id && t.feita),
        acao: () => excluirConcluidas(lista),
      },
      { rotulo: 'Nova conta mensal', acao: () => novaConta(lista.id) },
      ...(comMover ? mover : []),
    ],
  });
}

// --------------------------------------------------------------- desenho

// Chip da data na linha: "Hoje", "Amanhã", "sex., 20 de nov.", com o horário e o ícone da
// repetição. Vermelho quando a pendente está atrasada, como no Google Tasks.
function chipDaData(tarefa) {
  if (!tarefa.prazo) return null;
  const dia = hoje();
  const atrasada = !tarefa.feita && tarefa.prazo < dia;
  return h(
    'span',
    { class: `tarefa-data${atrasada ? ' atrasada' : ''}` },
    tarefa.repeticao ? iconeTarefas('repetir', { tam: 16 }) : null,
    rotuloDoChip(tarefa.prazo, tarefa.hora, dia),
  );
}

function botaoCheck(rotulo, feita, aoTocar) {
  return h(
    'button',
    {
      type: 'button',
      class: 'tarefa-check',
      role: 'checkbox',
      'aria-checked': String(feita),
      'aria-label': rotulo,
      onclick: (e) => aoTocar(e.currentTarget),
    },
    feita ? icone('check') : h('span', { class: 'circulo' }),
  );
}

// mostrarLista: na visão "com estrela", o nome da lista vai nos detalhes.
function linha(tarefa, { mostrarLista = false } = {}) {
  const nomeLista = mostrarLista ? estado.listas.find((l) => l.id === tarefa.listaId)?.nome : null;
  // Os detalhes aparecem numa linha só; o texto inteiro fica na tela da tarefa.
  const detalhes = [nomeLista, tarefa.notas.split('\n')[0]].filter(Boolean).join(' · ');
  return h(
    'li',
    { class: `tarefa${tarefa.feita ? ' feita' : ''}`, 'data-id': tarefa.id },
    botaoCheck(`${tarefa.feita ? 'Reabrir' : 'Concluir'}: ${tarefa.titulo}`, tarefa.feita, (check) =>
      alternarFeita(tarefa, check),
    ),
    h(
      'button',
      { type: 'button', class: 'tarefa-corpo', onclick: () => abrirDetalhe(tarefa) },
      h('span', { class: 'tarefa-titulo' }, tarefa.titulo),
      detalhes ? h('span', { class: 'tarefa-detalhes' }, detalhes) : null,
      chipDaData(tarefa),
    ),
    tarefa.feita
      ? null
      : h(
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

// Subtarefa por fazer, recuada sob a mãe. Tocar abre a tarefa mãe; o círculo conclui só ela.
function linhaDaSubtarefa(tarefa, sub) {
  return h(
    'li',
    { class: 'tarefa subtarefa', 'data-id': sub.id, 'data-mae': tarefa.id },
    botaoCheck(`Concluir: ${sub.titulo}`, false, (check) => {
      concluirSubtarefa(sub);
      recolherLinha(check);
    }),
    h(
      'button',
      { type: 'button', class: 'tarefa-corpo', onclick: () => abrirDetalhe(tarefa) },
      h('span', { class: 'tarefa-titulo' }, sub.titulo),
    ),
  );
}

const linhasDaTarefa = (tarefa, opcoes) => [
  linha(tarefa, opcoes),
  ...tarefa.subtarefas.filter((s) => !s.feita).map((s) => linhaDaSubtarefa(tarefa, s)),
];

// Pendentes na ordem escolhida. Por data: um bloco por grupo (Atrasadas, Hoje, Amanhã, cada
// data, Sem data), com o título dele. Nas outras ordens: um bloco só.
function blocosDasPendentes(pendentes, naEstrela) {
  const opcoes = { mostrarLista: naEstrela };
  if (estado.ordemTarefas === 'data') {
    return agrupar(pendentes, hoje()).map((g) =>
      h(
        'section',
        { class: `tasks-bloco${g.atrasado ? ' atrasado' : ''}` },
        h('h3', { class: 'grupo-titulo' }, g.rotulo),
        h(
          'ul',
          {},
          g.tarefas.flatMap((t) => linhasDaTarefa(t, opcoes)),
        ),
      ),
    );
  }
  if (!pendentes.length) return [];
  return [
    h(
      'section',
      { class: 'tasks-bloco' },
      h(
        'ul',
        {},
        ordenar(pendentes, estado.ordemTarefas).flatMap((t) => linhasDaTarefa(t, opcoes)),
      ),
    ),
  ];
}

// Abas das listas: a estrela, as listas na ordem guardada (com o número de pendentes numa
// bolinha, menos na aberta) e "Nova lista" no fim.
function abasDasListas(ativa, naEstrela) {
  const contagem = pendentesPorLista(estado.tarefas);
  const irPara = (id) => {
    estado.listaAtiva = id;
    salvar();
    redesenhar();
  };
  return h(
    'div',
    { class: 'faixa tasks-abas' },
    h(
      'button',
      {
        type: 'button',
        class: `tasks-aba estrela${naEstrela ? ' ativa' : ''}`,
        'aria-label': 'Com estrela',
        'aria-current': naEstrela ? 'true' : null,
        onclick: () => irPara(ESTRELA),
      },
      h('span', { class: 'tasks-aba-nome' }, icone('estrela', { cheio: true, tam: 22 })),
    ),
    estado.listas.map((l) => {
      const aberta = ativa?.id === l.id;
      const pendentes = contagem[l.id] ?? 0;
      const aba = h(
        'button',
        {
          type: 'button',
          class: `tasks-aba${aberta ? ' ativa' : ''}`,
          'aria-current': aberta ? 'true' : null,
          'aria-description': pendentes === 1 ? '1 tarefa ativa' : `${pendentes} tarefas ativas`,
          onclick: () => irPara(l.id),
        },
        h('span', { class: 'tasks-aba-nome' }, l.nome),
        !aberta && pendentes ? h('span', { class: 'tasks-bolinha', 'aria-hidden': 'true' }, pendentes) : null,
      );
      // Segurar o nome de uma lista abre o menu dela, com mover para os lados.
      aoSegurar(aba, () => menuLista(l, { comMover: true }));
      return aba;
    }),
    h(
      'button',
      { type: 'button', class: 'tasks-aba nova', onclick: () => editarLista(null) },
      h('span', { class: 'tasks-aba-nome' }, icone('mais', { tam: 20 }), 'Nova lista'),
    ),
  );
}

function cabecalhoDaLista(ativa, naEstrela) {
  return h(
    'section',
    { class: 'tasks-cabecalho' },
    h('h2', {}, naEstrela ? 'Com estrela' : ativa.nome),
    h(
      'button',
      {
        type: 'button',
        class: 'botao-icone',
        'aria-label': 'Mudar ordem de classificação',
        onclick: escolherOrdem,
      },
      iconeTarefas('ordenar'),
    ),
    naEstrela
      ? null
      : h(
          'button',
          {
            type: 'button',
            class: 'botao-icone',
            'aria-label': 'Mais opções',
            onclick: () => menuLista(ativa),
          },
          icone('pontos'),
        ),
  );
}

function blocoDasConcluidas(concluidas) {
  return h(
    'section',
    { class: 'tasks-concluidas' },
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
  );
}

function mensagemDeVazio(naEstrela, temConcluidas) {
  if (naEstrela) {
    return estadoVazio(
      'Nenhuma tarefa com estrela',
      'Toque na estrela de uma tarefa para ela aparecer aqui.',
    );
  }
  return estadoVazio(
    temConcluidas ? 'Tudo concluído' : 'Nenhuma tarefa aqui',
    'Toque em + para adicionar uma tarefa.',
    { compacto: temConcluidas },
  );
}

// ------------------------------------------------------- arrastar e deslizar

const MOTIVOS = {
  campos: 'Só vira subtarefa a tarefa sem data, detalhes, estrela e subtarefas.',
  cheia: 'Essa tarefa já tem o máximo de subtarefas.',
};

const mesmaLista = (a, b) => a.length === b.length && a.every((t, i) => t === b[i]);

// O aviso depois de soltar: o que mudou e, quando a tarefa não pôde virar subtarefa, o porquê.
// Trocar de nível e ligar a Minha ordem trazem o Desfazer; null quando não há o que desfazer.
function avisoDoArraste({ trocouDeNivel, eraSubtarefa, ligouMinhaOrdem, motivo }) {
  if (trocouDeNivel) return eraSubtarefa ? 'Subtarefa virou tarefa' : 'Tarefa virou subtarefa';
  if (ligouMinhaOrdem) return motivo ? `${MOTIVOS[motivo]} Lista em Minha ordem.` : 'Lista em Minha ordem';
  return null;
}

// Soltar uma linha arrastada: muda a ordem e, se o dedo foi para o lado, o nível (tarefa ou
// subtarefa; regras em nucleo/tarefas-lista.js). Mudar a ordem de uma tarefa liga a Minha ordem,
// como no Google Tasks. Trocar de nível ou ligar a Minha ordem traz o Desfazer no aviso, que
// devolve a lista e a regra de antes (a tarefa que virou subtarefa volta com o id e a data de
// criação dela).
function aoSoltarLinha(raiz) {
  return (ids, id, { dx, mudou }) => {
    const maeDe = new Map(
      [...raiz.querySelectorAll('li.tarefa[data-id]')].map((el) => [el.dataset.id, el.dataset.mae ?? null]),
    );
    const antes = { tarefas: estado.tarefas, ordem: estado.ordemTarefas };
    const { tarefas: novas, motivo } = soltarArraste(
      estado.tarefas,
      { ordem: ids.map((x) => ({ id: x, mae: maeDe.get(x) })), id, recuo: recuoDoArraste(dx) },
      { gerarId: uid, agora: Date.now() },
    );
    const eraSubtarefa = Boolean(maeDe.get(id));
    const trocouDeNivel = novas.length !== antes.tarefas.length;
    // Só a tarefa que mudou de lugar entre as tarefas liga a Minha ordem; a subtarefa que anda
    // entre as irmãs, ou a linha que só troca de nível, não mexe na regra da lista.
    const ligouMinhaOrdem = mudou && !eraSubtarefa && !trocouDeNivel && antes.ordem !== 'manual';
    if (mesmaLista(novas, antes.tarefas) && !ligouMinhaOrdem) {
      // Nada a gravar. A linha pode ter ficado onde o dedo soltou (a subtarefa solta sob uma
      // tarefa que já está cheia): o redesenho a devolve ao lugar dela.
      if (mudou) redesenhar();
      if (motivo) avisar(MOTIVOS[motivo]);
      return;
    }
    estado.tarefas = novas;
    if (ligouMinhaOrdem) estado.ordemTarefas = 'manual';
    salvar();
    redesenhar();
    const aviso = avisoDoArraste({ trocouDeNivel, eraSubtarefa, ligouMinhaOrdem, motivo });
    if (!aviso) {
      if (motivo) avisar(MOTIVOS[motivo]);
      return;
    }
    const depois = { tarefas: novas, quantas: novas.length, ordem: estado.ordemTarefas };
    avisarComDesfazer(aviso, () => {
      // Algo mudou a lista ou a regra nesse meio-tempo (uma tarefa nova, a ordem trocada pelo
      // menu): devolver a lista de antes apagaria isso, então fica como está.
      const intacta =
        estado.tarefas === depois.tarefas &&
        estado.tarefas.length === depois.quantas &&
        estado.ordemTarefas === depois.ordem;
      if (!intacta) return;
      estado.tarefas = antes.tarefas;
      estado.ordemTarefas = antes.ordem;
      salvar();
      redesenhar();
    });
  };
}

// Deslizar uma linha para a direita conclui a tarefa ou a subtarefa dela.
function aoDeslizar(id) {
  const tarefa = estado.tarefas.find((t) => t.id === id);
  if (tarefa) {
    concluirTarefa(tarefa);
    return;
  }
  for (const mae of estado.tarefas) {
    const sub = mae.subtarefas.find((s) => s.id === id);
    if (!sub) continue;
    concluirSubtarefa(sub);
    vibrar('concluido');
    redesenhar();
    return;
  }
}

// O arraste e o deslize ficam no #conteudo, que é o mesmo em todas as abas: ligam uma vez só.
// O data-id e o .tasks separam as linhas desta aba das do Painel, que usam as mesmas classes.
let gestosLigados = false;

function ligarGestos(raiz) {
  if (gestosLigados) return;
  gestosLigados = true;
  reordenavel(raiz, {
    linhas: '.tasks li.tarefa[data-id]:not(.feita)',
    pega: '.tarefa-corpo',
    lados: true,
    // A tarefa leva junto as subtarefas dela.
    junto: (levantada) =>
      [...raiz.querySelectorAll('.tasks li.subtarefa')].filter(
        (el) => el.dataset.mae === levantada.dataset.id,
      ),
    aoSoltar: aoSoltarLinha(raiz),
  });
  ligarDeslizeDasLinhas(raiz, { linhas: '.tasks li.tarefa[data-id]:not(.feita)', aoConcluir: aoDeslizar });
}

function render(raiz) {
  ligarGestos(raiz);
  const rolagemDasAbas = raiz.querySelector('.tasks-abas')?.scrollLeft ?? 0;

  const naEstrela = estado.listaAtiva === ESTRELA;
  let ativa = naEstrela ? null : estado.listas.find((l) => l.id === estado.listaAtiva);
  if (!naEstrela && !ativa) {
    ativa = estado.listas[0];
    estado.listaAtiva = ativa.id;
  }

  const daVisao = estado.tarefas.filter((t) => (naEstrela ? t.estrela : t.listaId === ativa.id));
  const pendentes = daVisao.filter((t) => !t.feita);
  const concluidas = naEstrela ? [] : daVisao.filter((t) => t.feita).sort((a, b) => b.feitaEm - a.feitaEm);

  const abas = abasDasListas(ativa, naEstrela);
  raiz.replaceChildren(
    h(
      'div',
      { class: 'tasks' },
      abas,
      cabecalhoDaLista(ativa, naEstrela),
      blocosDasPendentes(pendentes, naEstrela),
      pendentes.length ? null : mensagemDeVazio(naEstrela, concluidas.length > 0),
      concluidas.length ? blocoDasConcluidas(concluidas) : null,
    ),
  );
  abas.scrollLeft = rolagemDasAbas;
  // A lista aberta fica sempre à vista nas abas (ela pode ter mudado de lugar).
  abas.querySelector('.tasks-aba.ativa')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export const tarefas = {
  id: 'tarefas',
  titulo: 'Tarefas',
  rotuloAdicionar: 'Nova tarefa',
  render,
  aoAdicionar: abrirNovaTarefa,
};
