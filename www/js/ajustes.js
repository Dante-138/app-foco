// Ajustes do app: uma lista de seções (aparência, notificações, pausas, agenda e clima, sincronia, dados
// e sobre) e uma página para cada uma. O resumo de cada linha vem de nucleo/ajustes.js.

import { estado, gravarPreferencia, lerPreferencia, salvar, substituirEstado } from './store.js';
import { agoraLocal, hoje } from './nucleo/datas.js';
import { uid } from './nucleo/ids.js';
import { MOTIVO, gerarBackup, lerBackup, resumir } from './nucleo/backup.js';
import { h, abrirFolha, confirmar, campo, avisar, redesenhar, guardarVoltar } from './ui.js';
import { abrirTelaCheia } from './tela-cheia.js';
import { iconeHabito } from './habito-icones.js';
import { iconeDaSecao, setaDaLinha } from './ajustes-icones.js';
import { listarSecoes, resumoDosAlarmes } from './nucleo/ajustes.js';
import { contarAtivos } from './nucleo/alarmes.js';
import { descreverBuild } from './nucleo/build.js';
import { BUILD } from './build-info.js';
import { temaEscolhido, definirTema } from './tema.js';
import {
  agendarSincronia,
  lembretesDisponiveis,
  pedirPermissaoDeLembretes,
  permissaoDeLembretes,
} from './lembretes.js';
import { LIMITES_DA_REDE, MAXIMO_DE_CALENDARIOS, RECUSA } from './nucleo/rede.js';
import {
  adicionarCalendario,
  calendarios,
  climaLigado,
  definirClima,
  redeDisponivel,
  removerCalendario,
} from './agenda.js';
import { paginaDePausas } from './pausas.js';
import { abrirAlarmes } from './alarmes.js';
import { paginaDeSincronia } from './ajustes-sincronia.js';
import { aoMudarSituacao, sincroDisponivel, situacaoDaSincronia } from './sincronia-firebase.js';

const RECUSAS = {
  [MOTIVO.VAZIO]: 'Cole o texto do backup no campo acima.',
  [MOTIVO.ILEGIVEL]: 'Não consegui ler este texto. Confira se ele foi copiado inteiro.',
  [MOTIVO.NAO_E_BACKUP]: 'Este texto não tem dados do Foco (rotinas, hábitos ou tarefas).',
  [MOTIVO.VERSAO_MAIS_NOVA]:
    'Este backup foi feito em uma versão mais nova do app. Atualize o app antes de restaurar.',
};

// Dia da última cópia dos dados: preferência do aparelho, fora dos dados e do backup.
const PREFERENCIA_DA_COPIA = 'ultima-copia';

const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function descrever(resumo) {
  return [
    contar(resumo.rotinas, 'rotina', 'rotinas'),
    contar(resumo.habitos, 'hábito', 'hábitos'),
    contar(resumo.tarefas, 'tarefa', 'tarefas'),
  ].join(', ');
}

// ---------------------------------------------------------------- backup

// Quando o app não consegue copiar sozinho, mostra o texto para a pessoa copiar.
function mostrarParaCopiar(texto) {
  const caixa = h('textarea', { class: 'entrada editor', readOnly: true, value: texto, spellcheck: false });
  const fechar = abrirFolha({
    titulo: 'Copie o texto abaixo',
    corpo: h(
      'div',
      { class: 'folha-form' },
      h('p', { class: 'dica' }, 'Não foi possível copiar automaticamente. Selecione tudo e copie.'),
      caixa,
      h(
        'div',
        { class: 'linha-botoes' },
        h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Fechar'),
      ),
    ),
  });
  caixa.focus();
  caixa.select();
}

async function copiarDados() {
  const texto = gerarBackup(estado);
  try {
    await navigator.clipboard.writeText(texto);
    gravarPreferencia(PREFERENCIA_DA_COPIA, hoje());
    avisar(`Dados copiados: ${descrever(resumir(estado))}.`);
  } catch {
    mostrarParaCopiar(texto);
  }
}

function abrirRestauracao() {
  const texto = h('textarea', {
    class: 'entrada editor',
    placeholder: 'Cole aqui o texto do backup',
    spellcheck: false,
    autocapitalize: 'off',
  });
  const recusa = h('p', { class: 'dica erro', role: 'alert', hidden: true });

  const aoConferir = async (e) => {
    e.preventDefault();
    const leitura = lerBackup(texto.value, { dia: hoje(), gerarId: uid });
    if (!leitura.ok) {
      recusa.textContent = RECUSAS[leitura.motivo];
      recusa.hidden = false;
      return;
    }
    recusa.hidden = true;

    const pergunta = `Substituir os dados deste aparelho por ${descrever(leitura.resumo)}?`;
    if (!(await confirmar(pergunta, 'Substituir'))) return;

    if (!substituirEstado(leitura.estado)) return;
    fechar();
    redesenhar();
    avisar(
      leitura.correcoes
        ? `Dados restaurados. ${contar(leitura.correcoes, 'item inválido foi corrigido', 'itens inválidos foram corrigidos')}.`
        : 'Dados restaurados.',
    );
  };

  const fechar = abrirFolha({
    titulo: 'Restaurar dados',
    fecharNoFundo: false,
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoConferir },
      campo('Texto do backup', texto),
      recusa,
      h(
        'p',
        { class: 'dica' },
        'Os dados atuais deste aparelho serão substituídos. Antes de trocar, o app mostra o que vai entrar e pede confirmação.',
      ),
      h(
        'div',
        { class: 'linha-botoes' },
        h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Cancelar'),
        h('button', { type: 'submit', class: 'botao cheio' }, 'Conferir'),
      ),
    ),
  });
}

// ------------------------------------------------------------ componentes

// Linha com interruptor. O efeito é imediato: não há botão de salvar.
function linhaDeChave({ rotulo, sub, ligado, aoAlternar }) {
  return h(
    'button',
    {
      type: 'button',
      class: 'ajuste-chave',
      role: 'switch',
      'aria-checked': String(ligado),
      onclick: aoAlternar,
    },
    h(
      'span',
      { class: 'ajuste-texto' },
      h('span', { class: 'ajuste-nome' }, rotulo),
      sub === undefined ? null : h('span', { class: 'ajuste-sub' }, sub),
    ),
    h('span', { class: 'chave', 'aria-hidden': 'true' }),
  );
}

// ------------------------------------------------------------- aparência

const TEMAS = [
  ['escuro', 'Escuro'],
  ['claro', 'Claro'],
  ['sistema', 'Sistema'],
];

function paginaDeAparencia() {
  const segmentos = h('div', { class: 'segmentos', role: 'radiogroup', 'aria-label': 'Aparência' });
  const desenhar = () => {
    segmentos.replaceChildren(
      ...TEMAS.map(([valor, rotulo]) =>
        h(
          'button',
          {
            type: 'button',
            class: `segmento${temaEscolhido() === valor ? ' ativo' : ''}`,
            role: 'radio',
            'aria-checked': String(temaEscolhido() === valor),
            onclick: () => {
              definirTema(valor);
              desenhar();
            },
          },
          rotulo,
        ),
      ),
    );
  };
  desenhar();
  return h('div', { class: 'ajuste-pagina' }, segmentos);
}

// ---------------------------------------------------------- notificações

// Avisos do dia (estado.avisosDoDia), na ordem em que aparecem nos Ajustes.
const AVISOS_DO_DIA = [
  ['manha', 'Resumo da manhã', 'Às 7h'],
  ['noite', 'Revisão da noite', 'Às 22h'],
  ['rotina', 'Rotina no relógio', 'Item com horário avisa na hora'],
  ['habitos', 'Lembrete dos hábitos', 'Na hora de cada um'],
];

const SITUACAO_DOS_LEMBRETES = {
  granted: 'Tarefa com horário avisa na hora; só com data, às 9h.',
  denied: 'As notificações do Foco estão bloqueadas nas configurações do Android.',
};

// A linha que abre a tela "Alarmes", com quantos estão ligados, como as linhas da lista de seções
// (fora do recuo da página, de ponta a ponta). Se a tela já está aberta por baixo destes Ajustes
// (veio do Painel e abriu os Ajustes pelo aviso), a linha fecha os Ajustes e a pessoa volta a ela:
// nunca ficam duas telas "Alarmes" nem dois Ajustes abertos. fecharAjustes: fecha estes Ajustes.
function linhaDosAlarmes(fecharAjustes) {
  const resumo = h('span', { class: 'ajuste-resumo' });
  const desenhar = () => {
    resumo.textContent = resumoDosAlarmes(contarAtivos(estado, agoraLocal()));
  };
  desenhar();
  return h(
    'button',
    {
      type: 'button',
      class: 'ajuste-linha ajuste-alarmes',
      onclick: () =>
        document.querySelector('.tela-alarmes') ? fecharAjustes() : abrirAlarmes({ aoFechar: desenhar }),
    },
    h('span', { class: 'ajuste-texto' }, h('span', { class: 'ajuste-nome' }, 'Alarmes'), resumo),
    h('span', { class: 'ajuste-seta' }, setaDaLinha()),
  );
}

function paginaDeNotificacoes(fecharAjustes) {
  if (!lembretesDisponiveis()) {
    return h(
      'div',
      {},
      h(
        'div',
        { class: 'ajuste-pagina' },
        h('p', { class: 'dica' }, 'Os lembretes das tarefas funcionam no app Android.'),
      ),
      linhaDosAlarmes(fecharAjustes),
    );
  }

  const interruptor = linhaDeChave({
    rotulo: '',
    sub: '', // o que vale para os lembretes agora; muda com a permissão
    ligado: false,
    aoAlternar: () => {
      estado.lembretes = !estado.lembretes;
      salvar(); // quem salva avisa os lembretes, que agendam ou cancelam tudo
      desenhar();
      redesenhar(); // o Painel, por baixo, mostra ou tira "Notificações desligadas" na hora
    },
  });
  const permitir = h(
    'button',
    { type: 'button', class: 'botao contorno', hidden: true },
    'Permitir notificações',
  );

  // Um interruptor por aviso do dia; somem com os lembretes desligados.
  const avisosDoDia = h(
    'div',
    { class: 'ajuste-chaves' },
    ...AVISOS_DO_DIA.map(([chave, rotulo, sub]) =>
      linhaDeChave({
        rotulo,
        sub,
        ligado: false,
        aoAlternar: () => {
          estado.avisosDoDia[chave] = !estado.avisosDoDia[chave];
          salvar(); // quem salva avisa os lembretes, que agendam ou cancelam o que mudou
          desenharAvisos();
        },
      }),
    ),
  );
  const desenharAvisos = () => {
    avisosDoDia.hidden = !estado.lembretes;
    for (const [i, [chave]] of AVISOS_DO_DIA.entries()) {
      avisosDoDia.children[i].setAttribute('aria-checked', String(estado.avisosDoDia[chave]));
    }
  };

  const desenhar = async () => {
    const ligados = estado.lembretes;
    desenharAvisos();
    interruptor.setAttribute('aria-checked', String(ligados));
    interruptor.querySelector('.ajuste-nome').textContent = ligados
      ? 'Lembretes ligados'
      : 'Lembretes desligados';
    const permissao = ligados ? await permissaoDeLembretes() : null;
    permitir.hidden = !ligados || permissao === 'granted' || permissao === 'denied';
    interruptor.querySelector('.ajuste-sub').textContent = ligados
      ? (SITUACAO_DOS_LEMBRETES[permissao] ?? 'Falta permitir as notificações.')
      : 'Nenhuma tarefa avisa.';
  };

  permitir.addEventListener('click', async () => {
    await pedirPermissaoDeLembretes();
    agendarSincronia();
    desenhar();
  });
  desenhar();

  return h(
    'div',
    {},
    h('div', { class: 'ajuste-pagina' }, interruptor, permitir, avisosDoDia),
    linhaDosAlarmes(fecharAjustes),
  );
}

// -------------------------------------------------------- agenda e clima

const RECUSAS_DE_CALENDARIO = {
  [RECUSA.SEM_NOME]: 'Dê um nome ao calendário.',
  [RECUSA.LINK_RECUSADO]:
    'Link recusado. Vale só link https do Google Calendar (calendar.google.com) ou do Blackboard (endereço terminado em .blackboard.com).',
  [RECUSA.REPETIDO]: 'Este link já está na lista.',
  [RECUSA.LIMITE]: `O limite é de ${MAXIMO_DE_CALENDARIOS} calendários. Remova um para pôr outro.`,
};

function paginaDeAgenda() {
  if (!redeDisponivel()) {
    return h(
      'div',
      { class: 'ajuste-pagina' },
      h('p', { class: 'dica' }, 'A agenda e o clima funcionam no app Android.'),
    );
  }

  const interruptor = linhaDeChave({
    rotulo: '',
    sub: 'Clima de São Paulo, pelo Open-Meteo, no alto do Painel.',
    ligado: false,
    aoAlternar: () => {
      definirClima(!climaLigado());
      desenhar();
    },
  });
  const lista = h('ul', { 'aria-label': 'Calendários' });
  const nome = h('input', {
    class: 'entrada',
    maxLength: LIMITES_DA_REDE.nomeCalendario,
    autocomplete: 'off',
  });
  // O link é um segredo: depois de aceito, o campo é limpo e a lista mostra só o host.
  const link = h('input', {
    class: 'entrada',
    inputMode: 'url',
    autocapitalize: 'off',
    autocomplete: 'off',
    spellcheck: false,
  });
  const recusa = h('p', { class: 'dica erro', role: 'alert', hidden: true });

  const desenhar = () => {
    interruptor.setAttribute('aria-checked', String(climaLigado()));
    interruptor.querySelector('.ajuste-nome').textContent = climaLigado()
      ? 'Clima ligado'
      : 'Clima desligado';
    const itens = calendarios().map((calendario) =>
      h(
        'li',
        { class: 'linha-botoes' },
        h('span', { class: 'espaco' }, `${calendario.nome} (${calendario.host})`),
        h(
          'button',
          {
            type: 'button',
            class: 'botao contorno',
            'aria-label': `Remover ${calendario.nome}`,
            onclick: () => {
              removerCalendario(calendario.id);
              desenhar();
            },
          },
          'Remover',
        ),
      ),
    );
    lista.hidden = !itens.length;
    lista.replaceChildren(...itens);
  };

  const aoAdicionar = (e) => {
    e.preventDefault();
    const motivo = adicionarCalendario(nome.value, link.value);
    recusa.hidden = !motivo;
    recusa.textContent = motivo ? RECUSAS_DE_CALENDARIO[motivo] : '';
    if (motivo) return;
    nome.value = '';
    link.value = '';
    desenhar();
  };
  desenhar();

  return h(
    'div',
    { class: 'ajuste-pagina' },
    interruptor,
    lista,
    h(
      'form',
      { class: 'folha-form', onsubmit: aoAdicionar },
      campo('Nome do calendário', nome),
      campo('Link iCal', link),
      recusa,
      h(
        'div',
        { class: 'linha-botoes inicio' },
        h('button', { type: 'submit', class: 'botao contorno' }, 'Adicionar calendário'),
      ),
    ),
    h('p', { class: 'dica' }, 'Link secreto em formato iCal: fica só neste aparelho e fora do backup.'),
  );
}

// ----------------------------------------------------------------- dados

function paginaDeDados(fecharAjustes) {
  return h(
    'div',
    { class: 'ajuste-pagina' },
    h(
      'div',
      { class: 'linha-botoes inicio' },
      h('button', { type: 'button', class: 'botao contorno', onclick: copiarDados }, 'Copiar dados'),
      h(
        'button',
        {
          type: 'button',
          class: 'botao contorno',
          onclick: () => {
            fecharAjustes();
            abrirRestauracao();
          },
        },
        'Colar para restaurar',
      ),
    ),
    h('p', { class: 'dica' }, 'O texto copiado é o seu backup. Guarde em um lugar seguro.'),
  );
}

// ----------------------------------------------------------------- sobre

// Versão, commit e data do build: é o que identifica o app instalado ao relatar um defeito.
const paginaDeSobre = () =>
  h('div', { class: 'ajuste-pagina' }, h('p', { class: 'dica carimbo' }, descreverBuild(BUILD)));

// ----------------------------------------------------------------- lista

// A página de cada seção de nucleo/ajustes.js, pelo id.
const PAGINAS = {
  aparencia: paginaDeAparencia,
  notificacoes: paginaDeNotificacoes,
  pausas: paginaDePausas,
  agenda: paginaDeAgenda,
  sincronia: paginaDeSincronia,
  dados: paginaDeDados,
  sobre: paginaDeSobre,
};

// O que cada resumo precisa saber do app, no formato de nucleo/ajustes.js.
function contextoDosAjustes() {
  return {
    tema: temaEscolhido(),
    notificacoes: {
      disponivel: lembretesDisponiveis(),
      lembretes: estado.lembretes,
      avisos: estado.avisosDoDia,
    },
    pausas: estado.pausas,
    dia: hoje(),
    agenda: { disponivel: redeDisponivel(), calendarios: calendarios().length },
    sincronia: { disponivel: sincroDisponivel(), ...situacaoDaSincronia() },
    agora: Date.now(),
    ultimaCopia: lerPreferencia(PREFERENCIA_DA_COPIA),
    versao: BUILD.versao,
  };
}

// secao: abre direto numa seção (o id de nucleo/ajustes.js); aoFechar: depois de fechar os Ajustes.
// Quem usa o botão do topo como ouvinte de clique passa o evento aqui, que não tem nenhum dos dois.
export function abrirAjustes({ secao: idInicial = null, aoFechar = null } = {}) {
  const titulo = h('h2', { class: 'tela-titulo' }, 'Ajustes');
  const corpo = h('div', { class: 'tela-corpo ajustes-corpo' });
  let aberta = null; // id da seção na tela; null = a lista
  let tirarGuarda = null;
  let fecharTela = () => {};

  // Voltar da seção para a lista. Também é o que o botão voltar do Android chama.
  const mostrarLista = () => {
    tirarGuarda?.();
    tirarGuarda = null;
    aberta = null;
    titulo.textContent = 'Ajustes';
    corpo.replaceChildren(
      h(
        'ul',
        { class: 'ajuste-lista' },
        ...listarSecoes(contextoDosAjustes()).map((secao) =>
          h(
            'li',
            { 'data-secao': secao.id },
            h(
              'button',
              { type: 'button', class: 'ajuste-linha', onclick: () => abrirSecao(secao) },
              iconeDaSecao(secao.id),
              h(
                'span',
                { class: 'ajuste-texto' },
                h('span', { class: 'ajuste-nome' }, secao.nome),
                h('span', { class: 'ajuste-resumo' }, secao.resumo),
              ),
              h('span', { class: 'ajuste-seta' }, setaDaLinha()),
            ),
          ),
        ),
      ),
    );
  };

  const abrirSecao = ({ id, nome }) => {
    aberta = id;
    titulo.textContent = nome;
    corpo.replaceChildren(PAGINAS[id](fecharTela));
    corpo.scrollTop = 0;
    tirarGuarda = guardarVoltar(mostrarLista);
  };

  const barra = h(
    'header',
    { class: 'tela-topo' },
    h(
      'button',
      {
        type: 'button',
        class: 'botao-icone',
        'aria-label': 'Voltar',
        onclick: () => (aberta === null ? fecharTela() : mostrarLista()),
      },
      iconeHabito('voltar'),
    ),
    titulo,
  );

  const { fechar } = abrirTelaCheia({
    rotulo: 'Ajustes',
    classe: 'tela-ajustes',
    conteudo: [barra, corpo],
    aoFechar: () => {
      tirarGuarda?.();
      parar();
      aoFechar?.();
    },
  });
  fecharTela = fechar;

  // O resumo da sincronia muda sozinho (a rodada termina, a rede cai): a lista acompanha.
  const parar = aoMudarSituacao(() => {
    if (aberta === null) mostrarLista();
  });
  mostrarLista();
  const inicial = listarSecoes(contextoDosAjustes()).find((item) => item.id === idInicial);
  if (inicial) abrirSecao(inicial);
}
