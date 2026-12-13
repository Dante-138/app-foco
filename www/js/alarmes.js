// Tela "Alarmes": o próximo alarme, os grupos com os alarmes deles e as chaves de cada um. Tela
// cheia, aberta pelo bloco do Painel e por Ajustes > Notificações. As regras estão em
// nucleo/alarmes.js; aqui só se desenha e se chama o núcleo. Por enquanto o alarme avisa como
// notificação (js/lembretes.js); a tela cheia com soneca vem com a parte nativa.

import { estado, salvar } from './store.js';
import { agoraLocal } from './nucleo/datas.js';
import {
  chaveDoAlarme,
  ligarAlarme,
  ligarGrupo,
  listarAlarmes,
  proximoAlarme,
  resumoDeRepeticao,
  textoDoProximo,
} from './nucleo/alarmes.js';
import { h, redesenhar } from './ui.js';
import { abrirTelaCheia } from './tela-cheia.js';
import { iconeHabito } from './habito-icones.js';
import { abrirAjustes } from './ajustes.js';
import {
  agendarSincronia,
  lembretesDisponiveis,
  pedirPermissaoDeLembretes,
  pedirPermissaoSeFaltar,
  permissaoDeLembretes,
} from './lembretes.js';
import { aplicarResultado, abrirFolhaDoAlarme, abrirFolhaDoGrupo } from './alarmes-folhas.js';

const MINUTO_MS = 60_000;
const AVISO_SEM_NOTIFICACAO = 'Notificações desligadas: os alarmes não avisam';
const AVISO_SEM_PLUGIN = 'Sem notificações neste aparelho: os alarmes não avisam';
const NOTA_DO_AVISO = 'Por enquanto o alarme chega como notificação e pode atrasar alguns minutos.';

const contar = (n) => (n === 0 ? 'Nenhum alarme' : n === 1 ? '1 alarme' : `${n} alarmes`);

// A chave de uma linha: o botão inteiro é o interruptor, e o nome diz o estado.
function chave(nome, ligado, chaveDoFoco, aoAlternar) {
  return h(
    'button',
    {
      type: 'button',
      class: 'alarmes-chave',
      role: 'switch',
      'aria-checked': String(ligado),
      'aria-label': `${nome} ${ligado ? 'ligado' : 'desligado'}`,
      'data-chave': chaveDoFoco,
      onclick: aoAlternar,
    },
    h('span', { class: 'chave', 'aria-hidden': 'true' }),
  );
}

// O que fazer com o aviso de notificações, pela situação: ligar a chave geral, pedir a permissão
// ou abrir Ajustes > Notificações (permissão negada: só lá se explica como liberar).
async function aviso(aoMudar) {
  if (!lembretesDisponiveis()) return { texto: AVISO_SEM_PLUGIN, acao: null };
  if (!estado.lembretes) {
    return {
      texto: AVISO_SEM_NOTIFICACAO,
      acao: [
        'Ligar',
        async () => {
          estado.lembretes = true;
          salvar(); // quem salva avisa os lembretes, que agendam o plano
          await pedirPermissaoSeFaltar();
          redesenhar();
        },
      ],
    };
  }
  const permissao = await permissaoDeLembretes();
  if (permissao === 'granted') return null;
  if (permissao === 'denied') {
    return {
      texto: AVISO_SEM_NOTIFICACAO,
      acao: ['Abrir Ajustes', () => abrirAjustes({ secao: 'notificacoes', aoFechar: aoMudar })],
    };
  }
  return {
    texto: AVISO_SEM_NOTIFICACAO,
    acao: [
      'Permitir',
      async () => {
        await pedirPermissaoDeLembretes();
        agendarSincronia();
        aoMudar();
      },
    ],
  };
}

// aoFechar: depois de fechar a tela (Ajustes atualiza o resumo da linha).
export function abrirAlarmes({ aoFechar } = {}) {
  if (document.querySelector('.tela-alarmes')) return;

  const topo = h('div', { class: 'alarmes-topo' });
  const lista = h('div', { class: 'alarmes-lista' });
  const corpo = h(
    'div',
    { class: 'tela-corpo alarmes-corpo' },
    topo,
    lista,
    h('p', { class: 'dica alarmes-nota' }, NOTA_DO_AVISO),
  );
  let ligada = true;

  const focar = (chaveDoFoco) => {
    if (!chaveDoFoco) return;
    corpo.querySelector(`[data-chave="${CSS.escape(chaveDoFoco)}"]`)?.focus();
  };

  // Folha aberta a partir de um ponto da tela: ao fechar, o foco volta para ele.
  const comRetorno = (chaveDoFoco) => () => {
    desenhar();
    focar(chaveDoFoco);
  };
  const aoAlternar = (resultado) => () => aplicarResultado(resultado());

  function linhaDoAlarme(alarme, agora) {
    const nome = `Alarme ${alarme.hora}${alarme.rotulo ? ` ${alarme.rotulo}` : ''}`;
    const chaveDoFoco = `alarme:${alarme.id}`;
    const ligado = chaveDoAlarme(alarme, agora);
    return h(
      'li',
      { class: 'alarmes-linha' },
      h(
        'button',
        {
          type: 'button',
          class: 'alarmes-linha-abrir',
          'data-chave': chaveDoFoco,
          onclick: () => abrirFolhaDoAlarme({ alarme, aoFechar: comRetorno(chaveDoFoco) }),
        },
        h('b', { class: 'alarmes-hora' }, alarme.hora),
        h(
          'span',
          { class: 'alarmes-texto' },
          alarme.rotulo ? h('span', { class: 'alarmes-rotulo' }, alarme.rotulo) : null,
          h('small', {}, resumoDeRepeticao(alarme, agora)),
        ),
      ),
      chave(
        nome,
        ligado,
        `chave-alarme:${alarme.id}`,
        aoAlternar(() => ligarAlarme(estado, alarme.id, !ligado, agora)),
      ),
    );
  }

  const listaDe = (alarmes, agora, apagada) =>
    h(
      'ul',
      { class: `alarmes-linhas${apagada ? ' apagada' : ''}` },
      alarmes.map((a) => linhaDoAlarme(a, agora)),
    );

  function cartaoDoGrupo(grupo, agora) {
    const chaveDoFoco = `grupo:${grupo.id}`;
    return h(
      'section',
      { class: 'cartao alarmes-grupo', 'data-grupo': grupo.id },
      h(
        'div',
        { class: 'alarmes-grupo-topo' },
        h(
          'button',
          {
            type: 'button',
            class: 'alarmes-grupo-abrir',
            'data-chave': chaveDoFoco,
            onclick: () => abrirFolhaDoGrupo({ grupo, aoFechar: comRetorno(chaveDoFoco) }),
          },
          h('span', { class: 'alarmes-grupo-nome' }, grupo.nome),
          h('small', {}, contar(grupo.alarmes.length)),
        ),
        chave(
          `Grupo ${grupo.nome}`,
          grupo.ligado,
          `chave-grupo:${grupo.id}`,
          aoAlternar(() => ligarGrupo(estado, grupo.id, !grupo.ligado)),
        ),
      ),
      listaDe(grupo.alarmes, agora, !grupo.ligado),
    );
  }

  function desenharAviso(situacao) {
    const caixa = topo.querySelector('.alarmes-aviso');
    if (!caixa || !situacao || !ligada) return;
    caixa.hidden = false;
    caixa.replaceChildren(
      h('span', {}, situacao.texto),
      situacao.acao
        ? h(
            'button',
            { type: 'button', class: 'botao contorno', onclick: situacao.acao[1] },
            situacao.acao[0],
          )
        : null,
    );
  }

  function desenhar() {
    if (!ligada) return;
    const agora = agoraLocal();
    const dia = agora.slice(0, 10);
    const { grupos, semGrupo } = listarAlarmes(estado);
    const chaveAntes = corpo.contains(document.activeElement)
      ? document.activeElement.closest('[data-chave]')?.dataset.chave
      : null;

    topo.replaceChildren(
      h('p', { class: 'alarmes-proximo' }, textoDoProximo(proximoAlarme(estado, agora), dia)),
      h('div', { class: 'alarmes-aviso', role: 'status', hidden: true }),
      h(
        'div',
        { class: 'linha-botoes inicio' },
        h(
          'button',
          {
            type: 'button',
            class: 'botao cheio',
            'data-chave': 'novo-alarme',
            onclick: () => abrirFolhaDoAlarme({ aoFechar: comRetorno('novo-alarme') }),
          },
          'Novo alarme',
        ),
        h(
          'button',
          {
            type: 'button',
            class: 'botao contorno',
            'data-chave': 'novo-grupo',
            onclick: () => abrirFolhaDoGrupo({ aoFechar: comRetorno('novo-grupo') }),
          },
          'Novo grupo',
        ),
      ),
    );
    lista.replaceChildren(
      ...grupos.map((grupo) => cartaoDoGrupo(grupo, agora)),
      semGrupo.length
        ? h(
            'section',
            { class: 'cartao alarmes-grupo', 'data-grupo': 'sem-grupo' },
            h(
              'div',
              { class: 'alarmes-grupo-topo' },
              h('span', { class: 'alarmes-grupo-nome' }, 'Sem grupo'),
            ),
            listaDe(semGrupo, agora, false),
          )
        : null,
    );
    focar(chaveAntes);
    aviso(desenhar).then(desenharAviso);
  }

  const barra = h(
    'header',
    { class: 'tela-topo' },
    h(
      'button',
      { type: 'button', class: 'botao-icone', 'aria-label': 'Voltar', onclick: () => fechar() },
      iconeHabito('voltar'),
    ),
    h('h1', { class: 'tela-titulo' }, 'Alarmes'),
  );

  // O que muda os dados em qualquer lugar (a folha, o desfazer, o Painel) pede o redesenho do app:
  // a tela acompanha. A cada minuto também, para o "próximo" e o "uma vez" vencido seguirem a hora
  // (só com a tela sozinha na frente: com folha aberta, a folha desenha ao fechar).
  const aoRedesenhar = () => desenhar();
  const relogio = setInterval(() => {
    if (document.querySelectorAll('dialog[open]').length === 1) desenhar();
  }, MINUTO_MS);

  const { fechar } = abrirTelaCheia({
    rotulo: 'Alarmes',
    classe: 'tela-alarmes',
    conteudo: [barra, corpo],
    aoFechar: () => {
      ligada = false;
      clearInterval(relogio);
      document.removeEventListener('foco:redesenhar', aoRedesenhar);
      aoFechar?.();
      redesenhar(); // o bloco do Painel, por baixo, acompanha o que mudou com a tela aberta
    },
  });
  document.addEventListener('foco:redesenhar', aoRedesenhar);
  desenhar();
  corpo.querySelector('[data-chave="novo-alarme"]')?.focus();
}
