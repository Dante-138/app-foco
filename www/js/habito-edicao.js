// Criação e edição de hábito no jeito do Loop: o + pergunta o tipo (Sim ou não, Mensurável) e abre a
// tela de edição; o lápis abre a mesma tela com o hábito. O tipo não muda depois de criado.
// Campos que o formato dos dados guarda: nome, cor, meta e unidade (mensurável), os dias da semana
// em que o hábito vale (a frequência) e a hora do lembrete.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { DIAS_DA_SEMANA } from './nucleo/datas.js';
import { LIMITES } from './nucleo/esquema.js';
import { CORES, COR_PADRAO, corValida } from './nucleo/paleta.js';
import { formatar, lerNumero } from './nucleo/habito-calculo.js';
import { pedirPermissaoSeFaltar } from './lembretes.js';
import { h, abrirFolha, redesenhar } from './ui.js';
import { seletorDeDias } from './dias-da-semana.js';
import { abrirTelaCheia } from './tela-cheia.js';
import { iconeHabito } from './habito-icones.js';

export const corCss = (chave) => `var(--cor-${corValida(chave) ? chave : COR_PADRAO})`;

// Grade de cores do Loop (Mudar cor). aoEscolher(chave) roda depois de a folha fechar.
export function escolherCor(atual, aoEscolher) {
  const fechar = abrirFolha({
    titulo: 'Mudar cor',
    corpo: h(
      'div',
      { class: 'amostras grade-de-cores', role: 'radiogroup', 'aria-label': 'Cor' },
      CORES.map((c) =>
        h('button', {
          type: 'button',
          class: `amostra${c.chave === atual ? ' ativa' : ''}`,
          style: { '--cor': corCss(c.chave) },
          role: 'radio',
          'aria-checked': String(c.chave === atual),
          'aria-label': c.nome,
          onclick: () => {
            fechar();
            aoEscolher(c.chave);
          },
        }),
      ),
    ),
  });
}

// O + do Loop: primeiro o tipo do hábito, depois a tela de edição.
export function novoHabito() {
  const opcao = (tipo, rotulo, exemplo) =>
    h(
      'button',
      {
        type: 'button',
        class: 'tipo-habito',
        'aria-label': rotulo,
        onclick: () => {
          fechar();
          editarHabito(null, { tipo });
        },
      },
      h('span', { class: 'tipo-habito-nome' }, rotulo),
      h('span', { class: 'tipo-habito-exemplo' }, exemplo),
    );
  const fechar = abrirFolha({
    titulo: 'Novo hábito',
    corpo: h(
      'div',
      { class: 'tipos-habito' },
      opcao('simnao', 'Sim ou não', 'ex.: Você acordou cedo hoje? Você se exercitou? Você leu?'),
      opcao('numero', 'Mensurável', 'ex.: Quantos quilômetros você correu hoje? Quantas páginas você leu?'),
    ),
  });
}

// Caixa de campo com o rótulo em cima, como os campos da edição do Loop.
const caixa = (rotulo, ...filhos) =>
  h('label', { class: 'caixa-campo' }, h('span', { class: 'caixa-rotulo' }, rotulo), ...filhos);

function campoDeTexto(valor, extra) {
  return h('input', {
    class: 'caixa-entrada',
    type: 'text',
    value: valor ?? '',
    autocomplete: 'off',
    ...extra,
  });
}

// Lê o formulário e devolve os dados do hábito, ou null se o nome estiver vazio.
function lerDados({ nome, cor, tipo, unidade, meta, dias, lembrete }) {
  const nomeFinal = nome.value.trim();
  if (!nomeFinal) {
    nome.value = '';
    nome.reportValidity();
    return null;
  }
  const numerico = tipo === 'numero';
  return {
    nome: nomeFinal,
    cor,
    tipo,
    unidade: numerico ? unidade.value.trim() || null : null,
    meta: numerico ? lerNumero(meta.value) || 1 : null,
    diasDaSemana: dias.ler(),
    lembrete: lembrete.value || null,
  };
}

// habito: o que editar, ou null para criar um novo do "tipo" pedido. aoSalvar(habito): depois de
// gravar (a tela do hábito se redesenha).
export function editarHabito(habito, { tipo = habito?.tipo ?? 'simnao', aoSalvar } = {}) {
  let cor = habito?.cor ?? CORES[0].chave;
  const numerico = tipo === 'numero';

  const nome = campoDeTexto(habito?.nome, {
    placeholder: 'ex.: Leitura',
    maxLength: LIMITES.nomeHabito,
    required: true,
  });
  const unidade = campoDeTexto(habito?.unidade, { placeholder: 'ex.: copos', maxLength: LIMITES.unidade });
  const meta = campoDeTexto(habito?.meta != null ? formatar(habito.meta) : '', {
    inputMode: 'decimal',
    placeholder: '1',
  });
  const lembrete = h('input', { class: 'caixa-entrada', type: 'time', value: habito?.lembrete ?? '' });
  const dias = seletorDeDias(habito?.diasDaSemana ?? DIAS_DA_SEMANA, { minimo: 1 });

  const bolinha = h('span', { class: 'campo-cor-bolinha' });
  const botaoCor = h(
    'button',
    {
      type: 'button',
      class: 'caixa-campo campo-cor',
      'aria-label': 'Cor',
      onclick: () =>
        escolherCor(cor, (chave) => {
          cor = chave;
          bolinha.style.setProperty('--cor', corCss(cor));
        }),
    },
    h('span', { class: 'caixa-rotulo' }, 'Cor'),
    bolinha,
  );
  bolinha.style.setProperty('--cor', corCss(cor));

  const aoGravar = (e) => {
    e.preventDefault();
    const dados = lerDados({ nome, cor, tipo, unidade, meta, dias, lembrete });
    if (!dados) return;
    let gravado = habito;
    if (habito) Object.assign(habito, dados);
    else {
      gravado = { id: uid(), ...dados, arquivado: false };
      estado.habitos.push(gravado);
    }
    salvar();
    fechar();
    aoSalvar?.(gravado);
    redesenhar();
    // Hábito com lembrete avisa: é a hora de pedir a permissão, se ainda não foi pedida.
    if (dados.lembrete) pedirPermissaoSeFaltar();
  };

  const formulario = h(
    'form',
    { class: 'edicao-habito', onsubmit: aoGravar },
    h('div', { class: 'linha-campos' }, caixa('Nome', nome), botaoCor),
    numerico ? h('div', { class: 'linha-campos' }, caixa('Meta', meta), caixa('Unidade', unidade)) : null,
    h(
      'div',
      { class: 'caixa-campo' },
      h('span', { class: 'caixa-rotulo' }, 'Frequência'),
      dias.grupo,
      h('span', { class: 'dica' }, 'Fora destes dias, o dia vira folga sozinho.'),
    ),
    caixa('Lembrete', lembrete),
  );

  const titulo = habito ? 'Editar hábito' : 'Criar hábito';
  const barra = h(
    'header',
    { class: 'tela-topo' },
    h(
      'button',
      { type: 'button', class: 'botao-icone', 'aria-label': 'Cancelar', onclick: () => fechar() },
      iconeHabito('voltar'),
    ),
    h('h1', { class: 'tela-titulo' }, titulo),
    h(
      'button',
      {
        type: 'button',
        class: 'tela-acao-texto',
        'aria-label': 'Salvar',
        onclick: () => formulario.requestSubmit(),
      },
      'Salvar',
    ),
  );

  const { fechar } = abrirTelaCheia({
    rotulo: titulo,
    classe: 'tela-edicao',
    conteudo: [barra, h('div', { class: 'tela-corpo' }, formulario)],
  });
  if (!habito) nome.focus();
}
