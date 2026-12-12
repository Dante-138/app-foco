// Tela do hábito, como a do Loop: tela cheia com a seta de voltar, o nome na barra, o lápis e o ⋮
// (Arquivar, Excluir). Seções, com o título na cor do hábito: frequência e lembrete, Visão geral,
// Estabilidade, Histórico, Calendário (com EDITAR), Correntes mais longas e Frequência.
// As contas estão em nucleo/habito-calculo.js e nucleo/habito-graficos.js; aqui só o desenho.

import { estado, gravarPreferencia, lerPreferencia } from './store.js';
import { hoje as diaDeHoje, deIso } from './nucleo/datas.js';
import {
  correntes,
  formatar,
  maioresCorrentes,
  serieDePontuacao,
  visaoGeral,
} from './nucleo/habito-calculo.js';
import {
  DIAS_CURTOS,
  MESES_CURTOS,
  PERIODOS,
  escalaDaFrequencia,
  frequencia,
  historico,
  mesesEntre,
  periodosDoHistorico,
  porPeriodo,
  porcentagem,
  primeiroDia,
  quadradoDoDia,
  rotuloDaFrequencia,
  rotuloDoMesNaFrequencia,
  rotuloDoPeriodo,
  semanasDesde,
  semanasDoCalendario,
} from './nucleo/habito-graficos.js';
import { h, svg, icone } from './ui.js';
import { abrirTelaCheia } from './tela-cheia.js';
import { abrirMenuSuspenso } from './menu-suspenso.js';
import { iconeHabito } from './habito-icones.js';
import { corCss } from './habito-edicao.js';

const COLUNA = 26; // px de cada período nos gráficos de linha e de barras (e mês na frequência)
const MAXIMO_DE_COLUNAS = 400; // gráficos rolam para o lado; mais que isso não ajuda ninguém
const ALTURA_DO_GRAFICO = 200;
const BASE = 34; // px reservados embaixo para os rótulos de duas linhas

const datasLongas = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const dataLonga = (dia) => datasLongas.format(deIso(dia));

// Período escolhido em cada gráfico: preferência do aparelho, como no Loop.
const periodos = { estabilidade: 'semana', historico: 'semana', ...lerPreferencia('habitos-graficos') };

const secao = (titulo, ...filhos) =>
  h('section', { class: 'tela-secao' }, h('h2', { class: 'tela-secao-titulo' }, titulo), ...filhos);

// ----------------------------------------------------------- cabeçalho

function cabecalho(habito) {
  return h(
    'div',
    { class: 'tela-cabecalho' },
    h(
      'span',
      { class: 'tela-info' },
      iconeHabito('calendario', { tam: 16 }),
      rotuloDaFrequencia(habito.diasDaSemana),
    ),
    habito.lembrete
      ? h('span', { class: 'tela-info' }, iconeHabito('sino', { tam: 16 }), habito.lembrete)
      : null,
  );
}

// ---------------------------------------------------------- visão geral

function anelGrande(fracao) {
  const raio = 8.25;
  const volta = 2 * Math.PI * raio;
  const circulo = { cx: 10, cy: 10, r: raio, fill: 'none', 'stroke-width': 3.5 };
  return svg(
    'svg',
    { class: 'anel-grande', viewBox: '0 0 20 20', width: 30, height: 30, 'aria-hidden': 'true' },
    svg('circle', { ...circulo, stroke: 'var(--apagado)' }),
    svg('circle', {
      ...circulo,
      stroke: 'currentColor',
      'stroke-dasharray': `${(fracao * volta).toFixed(2)} ${volta.toFixed(2)}`,
      transform: 'rotate(-90 10 10)',
    }),
  );
}

function numero(valor, rotulo, { apagado = false } = {}) {
  return h(
    'div',
    { class: `visao-numero${apagado ? ' apagado' : ''}` },
    h('b', {}, valor),
    h('span', {}, rotulo),
  );
}

function visao(habito, registro, dia) {
  const { pontuacao, mes, ano, total } = visaoGeral(habito, registro, dia, estado.pausas);
  return secao(
    'Visão geral',
    h(
      'div',
      { class: 'visao' },
      anelGrande(pontuacao),
      numero(porcentagem(pontuacao), 'Estabilidade'),
      numero(porcentagem(mes, { sinal: true }), 'Mês', { apagado: Math.round(mes * 100) < 0 }),
      numero(porcentagem(ano, { sinal: true }), 'Ano', { apagado: Math.round(ano * 100) < 0 }),
      numero(String(total), 'Total'),
    ),
  );
}

// ------------------------------------------------------------- gráficos

// Seletor do período (Dia, Semana...), como o do Loop: o nome e um triângulo; abre um menu.
function seletor(chave, opcoes, aoMudar) {
  const atual = opcoes.find((p) => p.chave === periodos[chave]) ?? opcoes[0];
  const botao = h(
    'button',
    {
      type: 'button',
      class: 'seletor-periodo',
      'aria-label': `Período: ${atual.rotulo}`,
      onclick: () =>
        abrirMenuSuspenso(
          botao,
          opcoes.map((p) => ({
            rotulo: p.rotulo,
            atual: p.chave === atual.chave,
            acao: () => {
              periodos[chave] = p.chave;
              gravarPreferencia('habitos-graficos', periodos);
              aoMudar();
            },
          })),
          { rotulo: 'Período' },
        ),
    },
    h('span', {}, atual.rotulo),
    iconeHabito('triangulo', { tam: 20 }),
  );
  return { botao, periodo: atual.chave };
}

const secaoComSeletor = (titulo, botao, ...filhos) =>
  h(
    'section',
    { class: 'tela-secao' },
    h('div', { class: 'tela-secao-topo' }, h('h2', { class: 'tela-secao-titulo' }, titulo), botao),
    ...filhos,
  );

// Rótulos do eixo de baixo, em duas linhas, no meio de cada coluna.
function rotulosDoEixo(colunas, periodo) {
  return colunas
    .flatMap(({ inicio }, i) => {
      const [cima, baixo] = rotuloDoPeriodo(inicio, periodo, { primeiro: i === 0 });
      const x = i * COLUNA + COLUNA / 2;
      const texto = (y, conteudo) =>
        svg('text', { x, y, class: 'eixo-texto', 'text-anchor': 'middle' }, conteudo);
      return [
        texto(ALTURA_DO_GRAFICO - BASE + 16, cima),
        baixo ? texto(ALTURA_DO_GRAFICO - BASE + 30, baixo) : null,
      ];
    })
    .filter(Boolean);
}

// Área que rola para o lado, começando no fim (o mais recente). A posição sobrevive ao redesenho; nos
// gráficos a chave leva o período, então trocar o período volta para o mais recente, como no Loop.
const rolaX = (chave, ...filhos) => h('div', { class: 'rola-x', 'data-chave': chave }, ...filhos);

function linhasDeGrade(largura, alturaUtil, quantas) {
  return Array.from({ length: quantas + 1 }, (_, i) => {
    const y = 8 + (alturaUtil * i) / quantas;
    return svg('line', { x1: 0, x2: largura, y1: y, y2: y, class: 'grade-linha' });
  });
}

function estabilidade(habito, registro, dia, redesenhar) {
  const { botao, periodo } = seletor('estabilidade', PERIODOS, redesenhar);
  const serie = serieDePontuacao(habito, registro, {
    de: primeiroDia(registro, dia),
    ate: dia,
    pausas: estado.pausas,
  });
  const colunas = porPeriodo(serie, periodo, 'media').slice(-MAXIMO_DE_COLUNAS);
  const largura = colunas.length * COLUNA;
  const alturaUtil = ALTURA_DO_GRAFICO - BASE - 16;
  const pontos = colunas.map(({ valor }, i) => [i * COLUNA + COLUNA / 2, 8 + (1 - valor) * alturaUtil]);
  const grafico = svg(
    'svg',
    { class: 'grafico', width: largura, height: ALTURA_DO_GRAFICO, 'aria-hidden': 'true' },
    ...linhasDeGrade(largura, alturaUtil, 5),
    svg('polyline', { points: pontos.map((p) => p.join(',')).join(' '), class: 'grafico-linha' }),
    ...pontos.map(([cx, cy]) => svg('circle', { cx, cy, r: 3.6, class: 'grafico-ponto' })),
    ...rotulosDoEixo(colunas, periodo),
  );
  const escala = h(
    'div',
    { class: 'escala-y', 'aria-hidden': 'true' },
    [100, 80, 60, 40, 20].map((p) =>
      h('span', { style: { top: `${8 + ((100 - p) / 100) * alturaUtil}px` } }, `${p}%`),
    ),
  );
  return secaoComSeletor(
    'Estabilidade',
    botao,
    h('div', { class: 'grafico-caixa' }, rolaX(`estabilidade:${periodo}`, grafico), escala),
  );
}

function barras(habito, registro, dia, redesenhar) {
  const { botao, periodo } = seletor('historico', periodosDoHistorico(habito), redesenhar);
  const colunas = historico(habito, registro, dia, periodo).slice(-MAXIMO_DE_COLUNAS);
  const largura = colunas.length * COLUNA;
  const alturaUtil = ALTURA_DO_GRAFICO - BASE - 16;
  const maior = Math.max(1, ...colunas.map((c) => c.valor));
  const grafico = svg(
    'svg',
    { class: 'grafico', width: largura, height: ALTURA_DO_GRAFICO, 'aria-hidden': 'true' },
    ...linhasDeGrade(largura, alturaUtil, 4),
    ...colunas.flatMap(({ valor }, i) => {
      if (!valor) return [];
      const altura = (valor / maior) * alturaUtil * 0.8;
      const x = i * COLUNA + COLUNA / 2;
      const base = 8 + alturaUtil;
      return [
        svg('rect', { x: x - 6, y: base - altura, width: 12, height: altura, class: 'grafico-barra' }),
        svg(
          'text',
          { x, y: base - altura - 5, class: 'barra-texto', 'text-anchor': 'middle' },
          formatar(Math.round(valor * 100) / 100),
        ),
      ];
    }),
    ...rotulosDoEixo(colunas, periodo),
  );
  return secaoComSeletor(
    'Histórico',
    botao,
    h('div', { class: 'grafico-caixa' }, rolaX(`historico:${periodo}`, grafico)),
  );
}

// ------------------------------------------------------------ calendário

const ROTULO_DO_QUADRADO = { feito: 'feito', parcial: 'abaixo da meta', pulado: 'folga', nao: 'não feito' };

function quadrado(habito, registro, dia, contexto) {
  const tipo = quadradoDoDia(habito, registro, dia, contexto);
  if (tipo === 'futuro') return h('span', { class: 'quadrado futuro' });
  const comNota = Boolean(estado.notasHabito[habito.id]?.[dia]);
  const classe = `quadrado ${tipo}${comNota ? ' com-nota' : ''}`;
  const numeroDoDia = String(deIso(dia).getDate());
  if (!contexto.editando) return h('span', { class: classe }, numeroDoDia);
  const data = deIso(dia);
  return h(
    'button',
    {
      type: 'button',
      class: classe,
      'aria-label': `${data.getDate()} de ${MESES_CURTOS[data.getMonth()]}: ${ROTULO_DO_QUADRADO[tipo]}`,
      onclick: () => contexto.aoTocar(dia),
    },
    numeroDoDia,
  );
}

function calendario(habito, registro, dia, { editando, aoTocar, alternarEdicao }) {
  const contexto = { hoje: dia, pausas: estado.pausas, editando, aoTocar };
  const colunas = semanasDoCalendario(dia, semanasDesde(registro, dia, { minimo: 24, maximo: 260 }));
  const grade = h(
    'div',
    { class: 'calendario', style: { '--colunas': String(colunas.length) } },
    colunas.map(({ dias, rotulo }) =>
      h(
        'div',
        { class: 'calendario-coluna' },
        h('span', { class: 'calendario-mes' }, rotulo),
        dias.map((d) => quadrado(habito, registro, d, contexto)),
      ),
    ),
  );
  const nomes = h(
    'div',
    { class: 'calendario-dias', 'aria-hidden': 'true' },
    h('span', {}),
    DIAS_CURTOS.map((nome) => h('span', {}, nome)),
  );
  return secao(
    'Calendário',
    h('div', { class: 'calendario-caixa' }, rolaX('calendario', grade), nomes),
    editando ? h('p', { class: 'dica calendario-dica' }, 'Toque nos dias para mudar a marca.') : null,
    h(
      'button',
      {
        type: 'button',
        class: 'botao-editar-calendario',
        'aria-label': 'Editar calendário',
        'aria-pressed': String(editando),
        onclick: alternarEdicao,
      },
      'Editar',
    ),
  );
}

// ------------------------------------------------- correntes e frequência

function nivelDaCorrente(fracao) {
  if (fracao >= 1) return 3;
  if (fracao >= 0.8) return 2;
  return fracao >= 0.5 ? 1 : 0;
}

function maioresCorrentesDe(habito, registro, dia) {
  const lista = maioresCorrentes(correntes(habito, registro, dia, estado.pausas));
  const maior = Math.max(0, ...lista.map((c) => c.tamanho));
  return secao(
    'Correntes mais longas',
    h(
      'div',
      { class: 'correntes' },
      lista.map(({ inicio, fim, tamanho }) => {
        const fracao = tamanho / maior;
        return h(
          'div',
          { class: 'corrente' },
          h('span', { class: 'corrente-data inicio' }, dataLonga(inicio)),
          h(
            'span',
            {
              class: `corrente-barra nivel-${nivelDaCorrente(fracao)}`,
              style: { '--fracao': String(fracao) },
            },
            String(tamanho),
          ),
          h('span', { class: 'corrente-data fim' }, dataLonga(fim)),
        );
      }),
    ),
  );
}

function frequenciaDe(habito, registro, dia) {
  const porMes = frequencia(habito, registro, dia);
  const inicio = primeiroDia(registro, dia);
  let meses = mesesEntre(inicio, dia);
  // Pelo menos 17 meses, para a grade encher a largura, como no Loop.
  while (meses.length < 17) {
    const [ano, mes] = meses[0].split('-').map(Number);
    meses = [mes === 1 ? `${ano - 1}-12` : `${ano}-${String(mes - 1).padStart(2, '0')}`, ...meses];
  }
  const maior = Math.max(0, ...Object.values(porMes).flat());
  const grade = h(
    'div',
    { class: 'frequencia', style: { '--colunas': String(meses.length) } },
    meses.map((mes) => {
      const valores = porMes[mes] ?? [0, 0, 0, 0, 0, 0, 0];
      const [nomeDoMes, ano] = rotuloDoMesNaFrequencia(mes);
      return h(
        'div',
        { class: 'frequencia-coluna' },
        valores.map((valor, posicao) => {
          const escala = escalaDaFrequencia(habito, valor, { mes, posicao, maior });
          return h(
            'span',
            { class: 'frequencia-celula' },
            escala > 0
              ? h('span', {
                  class: `frequencia-ponto nivel-${Math.min(3, Math.round(3 * escala))}`,
                  style: { '--escala': String(escala) },
                })
              : null,
          );
        }),
        h('span', { class: 'frequencia-mes' }, nomeDoMes, ano ? h('small', {}, ano) : null),
      );
    }),
  );
  const nomes = h(
    'div',
    { class: 'frequencia-dias', 'aria-hidden': 'true' },
    DIAS_CURTOS.map((nome) => h('span', {}, nome)),
  );
  return secao('Frequência', h('div', { class: 'frequencia-caixa' }, rolaX('frequencia', grade), nomes));
}

// --------------------------------------------------------------- a tela

// acoes: { alternar(habito, dia), pedirValor(habito, dia, aoGravar), editar(habito, aoSalvar),
//          arquivar(habito, fecharTela), excluir(habito, fecharTela),
//          porNaRotina(habito, fecharTela) }
export function abrirTelaDoHabito(habito, acoes) {
  const titulo = h('h1', { class: 'tela-titulo' }, habito.nome);
  const corpo = h('div', { class: 'tela-corpo' });
  let editando = false;

  const desenhar = () => {
    // A tela pode ter ficado aberta enquanto o hábito foi excluído (por outra aba do navegador).
    if (!estado.habitos.includes(habito)) {
      fechar();
      return;
    }
    const rolagem = corpo.scrollTop;
    const lados = new Map(
      [...corpo.querySelectorAll('.rola-x')].map((el) => [el.dataset.chave, el.scrollLeft]),
    );
    const registro = estado.registros[habito.id] ?? {};
    const dia = diaDeHoje();
    titulo.textContent = habito.nome;
    dialogo.style.setProperty('--cor', corCss(habito.cor));
    corpo.replaceChildren(
      cabecalho(habito),
      visao(habito, registro, dia),
      estabilidade(habito, registro, dia, desenhar),
      barras(habito, registro, dia, desenhar),
      calendario(habito, registro, dia, {
        editando,
        aoTocar: (d) => {
          if (habito.tipo === 'numero') acoes.pedirValor(habito, d, desenhar);
          else {
            acoes.alternar(habito, d);
            desenhar();
          }
        },
        alternarEdicao: () => {
          editando = !editando;
          desenhar();
        },
      }),
      maioresCorrentesDe(habito, registro, dia),
      frequenciaDe(habito, registro, dia),
    );
    corpo.scrollTop = rolagem;
    for (const el of corpo.querySelectorAll('.rola-x')) {
      el.scrollLeft = lados.get(el.dataset.chave) ?? el.scrollWidth;
    }
  };

  const mais = h(
    'button',
    {
      type: 'button',
      class: 'botao-icone',
      'aria-label': 'Mais opções',
      onclick: () =>
        abrirMenuSuspenso(
          mais,
          [
            {
              rotulo: habito.arquivado ? 'Desarquivar' : 'Arquivar',
              acao: () => acoes.arquivar(habito, fechar),
            },
            // Sem rotina não há onde pôr: a opção nem aparece.
            ...(estado.rotinas.length
              ? [{ rotulo: 'Pôr na rotina', acao: () => acoes.porNaRotina(habito, fechar) }]
              : []),
            { rotulo: 'Excluir', acao: () => acoes.excluir(habito, fechar) },
          ],
          { rotulo: 'Mais opções' },
        ),
    },
    icone('pontos'),
  );
  const barra = h(
    'header',
    { class: 'tela-topo' },
    h(
      'button',
      { type: 'button', class: 'botao-icone', 'aria-label': 'Voltar', onclick: () => fechar() },
      iconeHabito('voltar'),
    ),
    titulo,
    h(
      'button',
      {
        type: 'button',
        class: 'botao-icone',
        'aria-label': 'Editar',
        onclick: () => acoes.editar(habito, desenhar),
      },
      icone('lapis'),
    ),
    mais,
  );

  const { dialogo, fechar } = abrirTelaCheia({
    rotulo: habito.nome,
    classe: 'tela-habito',
    conteudo: [barra, corpo],
  });
  desenhar();
  return fechar;
}
