// Aba Hábitos, igual à lista do Loop: barra do topo com +, filtro e ⋮; uma linha por hábito, uma
// coluna por dia, o dia mais recente à esquerda. Toque no nome abre a tela do hábito; segurar o nome
// seleciona (barra de ação no topo) e, sem soltar, arrasta para mudar a ordem.

import { estado, gravarPreferencia, lerPreferencia, salvar } from './store.js';
import { hoje, dataValida, deIso, somaDias } from './nucleo/datas.js';
import { LIMITES } from './nucleo/esquema.js';
import { devolver, retirar } from './nucleo/desfazer.js';
import {
  formatar,
  lerNumero,
  metaDe,
  cumprido,
  pontuacao,
  proximaMarca,
  resolvido,
  valeNoDia,
  valorDoDia,
  visiveis,
} from './nucleo/habito-calculo.js';
import { escolherOrdem, opcaoDaOrdem, ordemValida, ordenarHabitos } from './nucleo/habito-ordem.js';
import {
  h,
  svg,
  icone,
  abrirFolha,
  abrirJanela,
  aoSegurar,
  avisar,
  avisarComDesfazer,
  confirmar,
  campo,
  estadoVazio,
  guardarVoltar,
  redesenhar,
  reordenavel,
  vibrar,
} from './ui.js';
import { reordenar } from './nucleo/reordenar.js';
import { abrirAjustes } from './ajustes.js';
import { porHabitoNaRotina } from './fluxo-acoes.js';
import { abrirMenuSuspenso } from './menu-suspenso.js';
import { iconeHabito } from './habito-icones.js';
import { corCss, editarHabito, escolherCor, novoHabito } from './habito-edicao.js';
import { abrirTelaDoHabito } from './habito-tela.js';

const DIAS_SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const DIAS_DO_CABECALHO = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'];

// A célula que acabou de ser marcada, para o próximo desenho animar só ela:
// { habitoId, dia, concluiu }. O desenho consome e zera.
let recemMarcada = null;

// Com "ocultar concluídos" ligado, o hábito recém-resolvido fica na tela este tempo,
// para a resposta ao toque aparecer, e só então sai da grade.
const SUMIR_MS = 700;
let esperaSumir = null;

const acabouDeConcluir = (habito) => recemMarcada?.habitoId === habito.id && recemMarcada.concluiu;

// Classe de animação para a célula que acabou de ser marcada; vazio para as outras.
function respostaAoToque(habito, dia) {
  if (recemMarcada?.habitoId !== habito.id || recemMarcada.dia !== dia) return '';
  return recemMarcada.concluiu ? ' concluiu' : ' marcou';
}

// A pontuação percorre o histórico inteiro do hábito. Fica guardada por hábito e só é
// refeita quando o registro dele muda, quando o hábito é editado ou quando o dia vira.
// Mudar as pausas (férias e feriados) também refaz: a lista delas é trocada a cada mudança.
// Editar a meta ou os dias da semana também refaz (a edição troca a lista dos dias).
const pontuacoes = new Map(); // id -> { dia, registro, pausas, deHoje, meta, dias, valor }

function pontuacaoDe(habito, dia) {
  const registro = estado.registros[habito.id] ?? null;
  const guardada = pontuacoes.get(habito.id);
  // O valor de hoje entra na conferência porque a aba Rotinas também o altera (item ligado a hábito).
  const deHoje = registro?.[dia];
  const { pausas } = estado;
  const { meta, diasDaSemana: dias } = habito;
  const mesmaConta = guardada?.dia === dia && guardada.registro === registro && guardada.pausas === pausas;
  const mesmoHabito = guardada?.meta === meta && guardada.dias === dias;
  if (mesmaConta && mesmoHabito && guardada.deHoje === deHoje) return guardada.valor;
  const valor = registro ? pontuacao(habito, registro, dia, pausas) : 0;
  pontuacoes.set(habito.id, { dia, registro, pausas, deHoje, meta, dias, valor });
  return valor;
}

// Anel de progresso: a pontuação do hábito, como no Loop (trilho cinza, arco na cor do hábito).
function anel(habito, diaHoje) {
  const raio = 8.25;
  const volta = 2 * Math.PI * raio;
  const fracao = pontuacaoDe(habito, diaHoje);
  const circulo = { cx: 10, cy: 10, r: raio, fill: 'none', 'stroke-width': 3.5 };
  return h(
    'span',
    { class: `anel${acabouDeConcluir(habito) ? ' pulsa' : ''}` },
    svg(
      'svg',
      { viewBox: '0 0 20 20', width: 15, height: 15, 'aria-hidden': 'true' },
      svg('circle', { ...circulo, stroke: 'var(--apagado)' }),
      svg('circle', {
        ...circulo,
        stroke: 'currentColor',
        'stroke-dasharray': `${(fracao * volta).toFixed(2)} ${volta.toFixed(2)}`,
        transform: 'rotate(-90 10 10)',
      }),
    ),
  );
}

// ---------------------------------------------------------------- ações

function gravar(habito, dia, valor) {
  const registro = (estado.registros[habito.id] ??= {});
  if (valor == null) delete registro[dia];
  else registro[dia] = valor;
  pontuacoes.delete(habito.id);
  salvar();

  // Resposta ao toque: a marca nova dá um pulo; cumprir o hábito ganha destaque e vibração própria.
  const concluiu = cumprido(habito, valor);
  recemMarcada = { habitoId: habito.id, dia, concluiu };
  if (concluiu) vibrar('concluido');
  else vibrar(valor == null ? 'desmarcar' : 'marcar');
  redesenhar();
}

function alternar(habito, dia) {
  gravar(habito, dia, proximaMarca(estado.registros[habito.id]?.[dia]));
}

function rotuloDia(dia, diaHoje) {
  if (dia === diaHoje) return 'hoje';
  const data = deIso(dia);
  return `${DIAS_SEMANA[data.getDay()]}., dia ${data.getDate()}`;
}

// aoGravar: depois de gravar (a tela do hábito se redesenha).
function pedirValor(habito, dia, aoGravar) {
  const atual = estado.registros[habito.id]?.[dia];
  const entrada = h('input', {
    class: 'entrada',
    type: 'text',
    inputMode: 'decimal',
    value: typeof atual === 'number' ? formatar(atual) : '',
    placeholder: '0',
    autocomplete: 'off',
  });

  const aoSalvar = (e) => {
    e.preventDefault();
    const texto = entrada.value.trim();
    const valor = texto ? lerNumero(texto) : null;
    if (texto && valor == null) {
      entrada.select();
      return;
    }
    fechar();
    gravar(habito, dia, valor);
    aoGravar?.();
  };

  const unidade = habito.unidade ? ` ${habito.unidade}` : '';
  const fechar = abrirFolha({
    titulo: `${habito.nome} (${rotuloDia(dia, hoje())})`,
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      campo(
        `Quantidade${unidade ? ` em${unidade}` : ''}, meta ${formatar(metaDe(habito))}${unidade}`,
        entrada,
      ),
      h(
        'div',
        { class: 'linha-botoes' },
        h(
          'button',
          {
            type: 'button',
            class: 'botao',
            onclick: () => {
              fechar();
              gravar(habito, dia, 'pulado');
              aoGravar?.();
            },
          },
          'Pular o dia',
        ),
        h('span', { class: 'espaco' }),
        h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Cancelar'),
        h('button', { type: 'submit', class: 'botao cheio' }, 'Salvar'),
      ),
    ),
  });
  entrada.focus();
  entrada.select();
}

// Guarda ou apaga a nota de um dia de um hábito, sem salvar nem redesenhar.
function aplicarNota(habito, dia, nota) {
  const notas = (estado.notasHabito[habito.id] ??= {});
  if (nota) notas[dia] = nota;
  else delete notas[dia];
  if (!Object.keys(notas).length) delete estado.notasHabito[habito.id];
}

// Janela do dia, igual ao popup da marca do Loop: o toque numa célula abre, no centro da tela, a
// nota do dia em cima e uma linha de botões embaixo. No sim/não, os botões são Feito e Folga (na
// cor do hábito) e Não feito: tocar num deles grava o estado e a nota e fecha. No numérico, a
// linha tem o valor (já com o teclado), Salvar e Folga. Tocar fora ou voltar grava só a nota, se
// ela mudou; apagar o texto apaga a nota. Sem título nem botão de excluir, como no Loop.
// No sim/não a janela abre sem pôr o foco na nota: no celular o teclado subiria sem ser pedido.
// O estado só é regravado se mudou; mudar por aqui não mexe nas marcas das rotinas, como o toque.
function editarDia(habito, dia) {
  const notaAtual = estado.notasHabito[habito.id]?.[dia] ?? '';
  const valorAtual = estado.registros[habito.id]?.[dia] ?? null;
  const numerico = habito.tipo === 'numero';
  let encerrada = false;

  const nota = h('textarea', {
    class: 'janela-nota',
    rows: 3,
    value: notaAtual,
    placeholder: 'Nota',
    'aria-label': 'Nota do dia',
    maxLength: LIMITES.notaHabito,
  });

  // Grava e fecha. valor: o estado escolhido; undefined deixa o estado como estava.
  const concluir = (valor) => {
    if (encerrada) return;
    encerrada = true;
    const texto = nota.value.trim();
    const notaMudou = texto !== notaAtual;
    if (notaMudou) aplicarNota(habito, dia, texto);
    fechar();
    // "gravar" salva, vibra e anima a célula, como o toque na grade.
    if (valor !== undefined && valor !== valorAtual) gravar(habito, dia, valor);
    else if (notaMudou) {
      salvar();
      redesenhar();
    }
  };

  const botao = (rotulo, conteudo, aoTocar, classe = '') =>
    h(
      'button',
      { type: 'button', class: `janela-botao${classe}`, 'aria-label': rotulo, onclick: aoTocar },
      conteudo,
    );

  let linha;
  if (numerico) {
    const valor = h('input', {
      class: 'janela-valor',
      type: 'text',
      inputMode: 'decimal',
      enterKeyHint: 'done',
      value: typeof valorAtual === 'number' ? formatar(valorAtual) : '',
      placeholder: habito.unidade || '0',
      autocomplete: 'off',
      'aria-label': habito.unidade ? `Quantidade (${habito.unidade})` : 'Quantidade',
    });
    // Valor vazio limpa o dia; valor que não é número fica na janela para corrigir.
    const salvarValor = (e) => {
      e?.preventDefault();
      const texto = valor.value.trim();
      const numero = texto ? lerNumero(texto) : null;
      if (texto && numero == null) {
        valor.focus();
        valor.select();
        return;
      }
      concluir(numero);
    };
    valor.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') salvarValor(e);
    });
    linha = [
      valor,
      botao('Salvar', 'Salvar', salvarValor, ' texto na-cor'),
      botao('Folga', 'Folga', () => concluir('pulado'), ' texto'),
    ];
    requestAnimationFrame(() => {
      valor.focus();
      valor.select();
    });
  } else {
    linha = [
      botao('Feito', icone('check', { tam: 20 }), () => concluir('feito'), ' na-cor'),
      botao('Folga', icone('menos', { tam: 20 }), () => concluir('pulado'), ' na-cor'),
      botao('Não feito', icone('x', { tam: 18 }), () => concluir(null), ' apagado'),
    ];
  }

  const fechar = abrirJanela({
    rotulo: `${habito.nome} (${rotuloDia(dia, hoje())})`,
    // autofocus no corpo: sem ele o diálogo põe o foco na nota e o teclado sobe sozinho.
    corpo: h(
      'div',
      { class: 'janela-dia', tabIndex: -1, autofocus: true, style: { '--cor': corCss(habito.cor) } },
      nota,
      h('div', { class: 'janela-linha' }, linha),
    ),
    aoFechar: () => concluir(undefined),
  });
}

// --------------------------------------------------------------- desenho

// A célula guarda a marca do dia. Como no Loop: o toque abre a janela do dia (estado e nota) e
// segurar marca (no numérico, segurar também abre a janela). Com toqueMarca (o Painel), é o
// contrário: o toque marca e segurar abre a janela. Com nota, aparece um ponto no canto.
function celula(habito, dia, diaHoje, { toqueMarca = false } = {}) {
  const numerico = habito.tipo === 'numero';
  const marcar = () => (numerico ? editarDia(habito, dia) : alternar(habito, dia));
  const abrir = () => editarDia(habito, dia);
  const botao = celulaSemNota(habito, dia, diaHoje, toqueMarca ? marcar : abrir);
  // Segurar para marcar vibra só com o efeito da marca (gravar vibra), não com o do segurar.
  const seguraMarca = !toqueMarca && !numerico;
  aoSegurar(botao, toqueMarca ? abrir : marcar, { vibra: !seguraMarca });
  if (estado.notasHabito[habito.id]?.[dia]) {
    botao.classList.add('com-nota');
    botao.setAttribute('aria-label', `${botao.getAttribute('aria-label')}, com nota`);
  }
  return botao;
}

// Rótulo de cada estado para o leitor de tela. A folga automática (dia fora da frequência,
// sem nada gravado) aparece como a folga marcada, só que mais apagada.
const ROTULO_FOLGA = 'folga';

function celulaSemNota(habito, dia, diaHoje, aoTocar) {
  const gravado = estado.registros[habito.id]?.[dia];
  const valor = valorDoDia(habito, estado.registros[habito.id], dia, estado.pausas);
  // A folga automática e a resposta ao toque entram juntas no fim das classes da célula.
  const folgaAutomatica = gravado === undefined && !valeNoDia(habito, dia, estado.pausas);
  const extra = `${folgaAutomatica ? ' folga-auto' : ''}${respostaAoToque(habito, dia)}`;
  const rotulo = (estadoTexto) => `${habito.nome}, ${rotuloDia(dia, diaHoje)}: ${estadoTexto}`;
  return habito.tipo === 'numero'
    ? celulaNumerica(habito, { valor, extra, rotulo, aoTocar })
    : celulaSimNao({ valor, extra, rotulo, aoTocar });
}

function celulaNumerica(habito, { valor, extra, rotulo, aoTocar }) {
  const pulado = valor === 'pulado';
  const numero = typeof valor === 'number' ? valor : null;
  const estadoTexto = pulado ? ROTULO_FOLGA : `${formatar(numero ?? 0)} ${habito.unidade ?? ''}`.trim();
  return h(
    'button',
    {
      type: 'button',
      class: `cel num${numero == null && !pulado ? ' vazio' : ''}${numero != null && !cumprido(habito, numero) ? ' parcial' : ''}${extra}`,
      'aria-label': rotulo(estadoTexto),
      onclick: aoTocar,
    },
    pulado
      ? icone('menos', { tam: 20 })
      : [h('b', {}, formatar(numero ?? 0)), habito.unidade ? h('small', {}, habito.unidade) : null],
  );
}

function celulaSimNao({ valor, extra, rotulo, aoTocar }) {
  const marca = valor === 'feito' ? 'check' : valor === 'pulado' ? 'menos' : 'x';
  const estadoTexto = valor === 'feito' ? 'feito' : valor === 'pulado' ? ROTULO_FOLGA : 'não feito';
  return h(
    'button',
    {
      type: 'button',
      class: `cel${marca === 'x' ? ' vazio' : ''}${extra}`,
      'aria-label': rotulo(estadoTexto),
      onclick: aoTocar,
    },
    icone(marca, { tam: marca === 'x' ? 14 : 20 }),
  );
}

// ------------------------------------------------------------- ordem

// Ordem da lista (menu Ordenar do Loop). É preferência do aparelho, como o tema: fica fora dos dados.
let ordem = ordemValida(lerPreferencia('habitos-ordem'));

function mudarOrdem(escolha) {
  ordem = escolherOrdem(ordem, escolha);
  gravarPreferencia('habitos-ordem', ordem);
  redesenhar();
}

function naOrdem(lista, dia) {
  if (ordem.primaria === 'manual') return lista;
  return ordenarHabitos(lista, ordem, (habito) => {
    const valor = valorDoDia(habito, estado.registros[habito.id], dia, estado.pausas);
    return { pontuacao: pontuacaoDe(habito, dia), cumprido: cumprido(habito, valor), valor };
  });
}

// ---------------------------------------------------- ações em hábitos

function alternarFiltro(chave) {
  estado[chave] = !estado[chave];
  salvar();
  redesenhar();
}

// Arquivar guarda o hábito e todo o histórico dele; só tira da lista.
function arquivarHabitos(lista, arquivado) {
  for (const habito of lista) habito.arquivado = arquivado;
  salvar();
  redesenhar();
  if (arquivado && estado.ocultarArquivados) {
    avisar(lista.length === 1 ? 'Hábito arquivado' : `${lista.length} hábitos arquivados`);
  }
}

// Excluir pergunta antes; "antes" roda depois do sim (fechar a tela, sair da seleção). Desfazer
// devolve os hábitos, o histórico, as notas e as ligações dos itens de rotina que ainda existem.
async function excluirHabitos(lista, antes = () => {}) {
  const pergunta =
    lista.length === 1
      ? `Excluir o hábito "${lista[0].nome}" e todo o histórico dele?`
      : `Excluir ${lista.length} hábitos e todo o histórico deles?`;
  if (!(await confirmar(pergunta))) return;
  antes();
  const ids = new Set(lista.map((x) => x.id));
  const { restantes, removidos } = retirar(estado.habitos, (x) => ids.has(x.id));
  const guardados = [...ids].map((id) => ({
    id,
    registros: estado.registros[id],
    notas: estado.notasHabito[id],
  }));
  const ligados = estado.rotinas
    .flatMap((r) => r.itens.filter((item) => ids.has(item.habitoId)))
    .map((item) => [item, item.habitoId]);
  estado.habitos = restantes;
  for (const id of ids) {
    delete estado.registros[id];
    delete estado.notasHabito[id];
  }
  for (const [item] of ligados) item.habitoId = null; // itens de rotina ficam sem ligação
  salvar();
  redesenhar();
  avisarComDesfazer(lista.length === 1 ? 'Hábito excluído' : `${lista.length} hábitos excluídos`, () => {
    estado.habitos = devolver(estado.habitos, removidos);
    for (const { id, registros, notas } of guardados) {
      if (registros) estado.registros[id] = registros;
      if (notas) estado.notasHabito[id] = notas;
    }
    for (const [item, id] of ligados) if (item.habitoId === null) item.habitoId = id;
    salvar();
    redesenhar();
  });
}

// O que a tela do hábito pede à lista.
const ACOES_DA_TELA = {
  alternar,
  pedirValor,
  editar: (habito, aoSalvar) => editarHabito(habito, { aoSalvar }),
  // Arquivar volta para a lista, onde o aviso aparece e o hábito sai (ou volta) da grade.
  arquivar: (habito, fecharTela) => {
    fecharTela();
    arquivarHabitos([habito], !habito.arquivado);
  },
  excluir: (habito, fecharTela) => excluirHabitos([habito], fecharTela),
  porNaRotina: porHabitoNaRotina,
};

const abrirTela = (habito) => abrirTelaDoHabito(habito, ACOES_DA_TELA);

// ------------------------------------------------------ modo de seleção

// Segurar o nome seleciona, como no Loop; com seleção, o toque no nome soma ou tira da seleção e a
// barra do topo vira a barra de ação. A seleção muda a tela no lugar, sem redesenhar: segurar
// também levanta a linha para arrastar, e a linha precisa continuar a mesma.
const selecionados = new Set();
let tirarGuardaDaSelecao = null;
let topo = null; // { normais: [+, filtro, ⋮], barra, contagem, editar }

const habitosSelecionados = () => estado.habitos.filter((x) => selecionados.has(x.id));

function atualizarSelecao() {
  const ativa = selecionados.size > 0;
  if (topo) {
    for (const botao of topo.normais) botao.hidden = ativa;
    topo.barra.hidden = !ativa;
    topo.contagem.textContent = String(selecionados.size);
    topo.editar.hidden = selecionados.size !== 1;
  }
  for (const linha of document.querySelectorAll('#conteudo .habito[data-id]')) {
    const marcada = selecionados.has(linha.dataset.id);
    linha.classList.toggle('selecionado', marcada);
    const nome = linha.querySelector('.habito-nome');
    if (ativa) nome.setAttribute('aria-pressed', String(marcada));
    else nome.removeAttribute('aria-pressed');
  }
}

function sairDaSelecao() {
  selecionados.clear();
  tirarGuardaDaSelecao?.();
  tirarGuardaDaSelecao = null;
  atualizarSelecao();
}

function alternarSelecao(id) {
  if (selecionados.has(id)) selecionados.delete(id);
  else selecionados.add(id);
  if (!selecionados.size) {
    sairDaSelecao();
    return;
  }
  // O voltar do Android sai da seleção, como o "Concluído".
  tirarGuardaDaSelecao ??= guardarVoltar(sairDaSelecao);
  atualizarSelecao();
}

function menuDaSelecao(botao) {
  const lista = habitosSelecionados();
  const terminar = (acao) => () => {
    sairDaSelecao();
    acao();
  };
  abrirMenuSuspenso(
    botao,
    [
      lista.some((x) => !x.arquivado)
        ? { rotulo: 'Arquivar', acao: terminar(() => arquivarHabitos(lista, true)) }
        : null,
      lista.some((x) => x.arquivado)
        ? { rotulo: 'Desarquivar', acao: terminar(() => arquivarHabitos(lista, false)) }
        : null,
      { rotulo: 'Excluir', acao: () => excluirHabitos(lista, sairDaSelecao) },
    ].filter(Boolean),
    { rotulo: 'Mais opções' },
  );
}

function mudarCorDaSelecao() {
  const lista = habitosSelecionados();
  escolherCor(lista.length === 1 ? lista[0].cor : null, (cor) => {
    for (const habito of lista) habito.cor = cor;
    sairDaSelecao();
    salvar();
    redesenhar();
  });
}

function editarSelecionado() {
  const [habito] = habitosSelecionados();
  sairDaSelecao();
  editarHabito(habito);
}

// ------------------------------------------------------- barra do topo

const botaoDoTopo = (rotulo, conteudo, acao) => {
  const botao = h(
    'button',
    { type: 'button', class: 'botao-icone', 'aria-label': rotulo, onclick: () => acao(botao) },
    conteudo,
  );
  return botao;
};

// Os botões do topo são criados uma vez: a seleção os troca no lugar (ver atualizarSelecao).
function botoesDoTopo() {
  if (!topo) {
    const contagem = h('span', { class: 'barra-selecao-contagem' });
    const editar = botaoDoTopo('Editar', icone('lapis'), editarSelecionado);
    const barra = h(
      'div',
      { class: 'barra-selecao', hidden: true },
      botaoDoTopo('Concluído', iconeHabito('voltar'), sairDaSelecao),
      contagem,
      h('span', { class: 'espaco' }),
      editar,
      botaoDoTopo('Mudar cor', iconeHabito('paleta'), mudarCorDaSelecao),
      botaoDoTopo('Mais opções', icone('pontos'), menuDaSelecao),
    );
    const normais = [
      botaoDoTopo('Novo hábito', icone('mais'), () => novoHabito()),
      botaoDoTopo('Filtro', icone('filtro'), abrirFiltro),
      botaoDoTopo('Mais opções', icone('pontos'), (botao) =>
        abrirMenuSuspenso(botao, [{ rotulo: 'Ajustes', acao: abrirAjustes }], { rotulo: 'Mais opções' }),
      ),
    ];
    topo = { normais, barra, contagem, editar };
  }
  return [...topo.normais, topo.barra];
}

// Filtro do Loop: ocultar arquivados e marcados (resolvidos hoje), e a ordem da lista.
function abrirFiltro(botao) {
  const ordens = [
    ['manual', 'Manualmente'],
    ['nome', 'Por nome'],
    ['cor', 'Por cor'],
    ['pontuacao', 'Por pontuação'],
    ['status', 'Por status'],
  ];
  abrirMenuSuspenso(
    botao,
    [
      {
        rotulo: 'Ocultar arquivado',
        marcado: estado.ocultarArquivados,
        acao: () => alternarFiltro('ocultarArquivados'),
      },
      {
        rotulo: 'Ocultar marcado',
        marcado: estado.ocultarConcluidos,
        acao: () => alternarFiltro('ocultarConcluidos'),
      },
      {
        rotulo: 'Ordenar',
        submenu: () =>
          ordens.map(([chave, rotulo]) => ({
            rotulo,
            atual: opcaoDaOrdem(ordem.primaria) === chave,
            acao: () => mudarOrdem(chave),
          })),
      },
    ],
    { rotulo: 'Filtro' },
  );
}

// ---------------------------------------------------------------- lista

// Segurar o nome de um hábito e arrastar muda a ordem dele entre os que estão na lista; os que o
// filtro esconde não saem do lugar. Arrastar passa a lista para a ordem manual, na ordem que ficou
// na tela, e termina a seleção, como no Loop.
function aoArrastarHabitos(ids) {
  estado.habitos = reordenar(estado.habitos, ids);
  if (ordem.primaria !== 'manual') mudarOrdem('manual');
  sairDaSelecao();
  salvar();
  redesenhar();
}

// Quantas colunas de dia cabem: célula de 48 px (igual à --cel do habitos.css) e pelo menos 200 px
// para o nome. Em 501 px de largura (Galaxy A36) dá 6, como no Loop.
const CELULA = 48;
const colunasQueCabem = (largura) => Math.max(3, Math.min(14, Math.floor((largura - 6 - 200) / CELULA)));

function cabecalhoDosDias(dias) {
  return h(
    'div',
    { class: 'grade-cab' },
    h('span', {}),
    dias.map((dia) => {
      const data = deIso(dia);
      return h(
        'div',
        { class: 'dia' },
        h('span', {}, `${DIAS_DO_CABECALHO[data.getDay()]}.`),
        h('span', {}, data.getDate()),
      );
    }),
  );
}

function linhaDoHabito(habito, dias, diaHoje) {
  const nome = h(
    'button',
    {
      type: 'button',
      class: 'habito-nome',
      onclick: () => (selecionados.size ? alternarSelecao(habito.id) : abrirTela(habito)),
    },
    anel(habito, diaHoje),
    h('span', {}, habito.nome),
  );
  aoSegurar(nome, () => alternarSelecao(habito.id));
  return h(
    'div',
    {
      class: `habito${habito.arquivado ? ' arquivado' : ''}`,
      'data-id': habito.id,
      style: { '--cor': corCss(habito.cor) },
    },
    nome,
    dias.map((dia) => celula(habito, dia, diaHoje)),
  );
}

// O arraste fica no #conteudo, que é o mesmo em todas as abas: liga uma vez só.
let arrasteLigado = false;

function render(raiz) {
  if (!arrasteLigado) {
    reordenavel(raiz, { linhas: '.habito[data-id]', pega: '.habito-nome', aoSoltar: aoArrastarHabitos });
    arrasteLigado = true;
  }
  // Hábito selecionado que não existe mais (excluído em outra aba do navegador) sai da seleção.
  for (const id of selecionados) if (!estado.habitos.some((x) => x.id === id)) selecionados.delete(id);
  if (!selecionados.size && tirarGuardaDaSelecao) sairDaSelecao();

  if (!estado.habitos.length) {
    raiz.replaceChildren(estadoVazio('Nenhum hábito'));
    return;
  }

  const n = colunasQueCabem(raiz.clientWidth || window.innerWidth);
  const diaHoje = hoje(); // uma leitura do relógio por desenho: cabeçalho e células usam o mesmo dia
  const dias = Array.from({ length: n }, (_, i) => somaDias(diaHoje, -i));

  // O hábito recém-marcado continua na lista neste desenho, mesmo que o filtro o esconda.
  const manter = recemMarcada?.habitoId ?? null;
  const naLista = naOrdem(
    visiveis(estado.habitos, estado.registros, diaHoje, {
      ocultarConcluidos: estado.ocultarConcluidos,
      ocultarArquivados: estado.ocultarArquivados,
      manter,
      pausas: estado.pausas,
    }),
    diaHoje,
  );
  const vaiSumir =
    estado.ocultarConcluidos &&
    naLista.some(
      (x) => x.id === manter && resolvido(x, valorDoDia(x, estado.registros[x.id], diaHoje, estado.pausas)),
    );

  raiz.replaceChildren(
    h(
      'div',
      { class: 'grade', style: { '--n': String(n) } },
      cabecalhoDosDias(dias),
      naLista.map((habito) => linhaDoHabito(habito, dias, diaHoje)),
      naLista.length
        ? null
        : estadoVazio(estado.ocultarConcluidos ? 'Tudo feito hoje' : 'Nenhum hábito ativo'),
    ),
  );
  recemMarcada = null; // a animação é só do desenho logo depois do toque
  atualizarSelecao();

  clearTimeout(esperaSumir);
  if (vaiSumir) esperaSumir = setTimeout(redesenhar, SUMIR_MS);
}

// Botão "Feito" da notificação de um hábito: marca o dia do aviso, se o hábito ainda existe,
// é de sim ou não e o dia continua em branco (quem já marcou ou pulou não é sobrescrito).
export function marcarHabitoNoDia(habitoId, dia) {
  const habito = estado.habitos.find((x) => x.id === habitoId);
  if (!habito || habito.tipo === 'numero' || !dataValida(dia) || dia > hoje()) return;
  if (estado.registros[habito.id]?.[dia] !== undefined) return;
  gravar(habito, dia, 'feito');
}

// O Painel desenha a mesma célula da grade, só a de hoje, para marcar rápido: o toque marca (o
// numérico abre a janela do dia) e segurar abre a janela do dia. O nome abre a tela do hábito.
export const celulaDoHabito = (habito, dia, diaHoje) => celula(habito, dia, diaHoje, { toqueMarca: true });
export const abrirHabito = abrirTela;

// O hábito que acabou de ser marcado fica na lista do Painel por um instante, para a resposta ao
// toque aparecer (como na grade, com "ocultar marcado"). O Painel lê e esquece depois de desenhar.
export const habitoRecemMarcado = () => recemMarcada?.habitoId ?? null;
export const esquecerHabitoRecemMarcado = () => {
  recemMarcada = null;
};

// Sem o + flutuante e sem o botão de Ajustes: o +, o filtro e o ⋮ ficam na barra do topo, como no
// Loop. Sair da aba termina a seleção.
export const habitos = {
  id: 'habitos',
  titulo: 'Hábitos',
  rotuloAdicionar: 'Novo hábito',
  semBotaoAdicionar: true,
  acoesDoTopo: botoesDoTopo,
  aoSair: () => {
    if (selecionados.size) sairDaSelecao();
  },
  render,
  aoAdicionar: () => novoHabito(),
};
