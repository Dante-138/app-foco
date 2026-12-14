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
const FOLGA_DO_MINUTO_MS = 50; // o relógio redesenha logo depois da virada, nunca um pouco antes
const AVISO_SEM_NOTIFICACAO = 'Notificações desligadas: os alarmes não avisam';
const AVISO_SEM_PLUGIN = 'Sem notificações neste aparelho: os alarmes não avisam';
const NOTA_DO_AVISO = 'Por enquanto o alarme chega como notificação e pode atrasar alguns minutos.';

const contar = (n) => (n === 0 ? 'Nenhum alarme' : n === 1 ? '1 alarme' : `${n} alarmes`);

// A chave de uma linha: o botão inteiro é o interruptor. O nome é só o nome; o estado está no
// aria-checked, como nas chaves dos Ajustes.
function chave(nome, ligado, chaveDoFoco, aoAlternar) {
  return h(
    'button',
    {
      type: 'button',
      class: 'alarmes-chave',
      role: 'switch',
      'aria-checked': String(ligado),
      'aria-label': nome,
      'data-chave': chaveDoFoco,
      onclick: aoAlternar,
    },
    h('span', { class: 'chave', 'aria-hidden': 'true' }),
  );
}

// O que fazer com o aviso de notificações, pela situação: ligar a chave geral, pedir a permissão
// ou abrir Ajustes > Notificações (permissão negada: só lá se explica como liberar). Se a tela foi
// aberta por esses mesmos Ajustes, que continuam por baixo, "Abrir Ajustes" fecha a tela e a pessoa
// cai neles: nunca ficam dois Ajustes abertos.
async function aviso(aoMudar, fecharTela) {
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
      acao: [
        'Abrir Ajustes',
        () =>
          document.querySelector('.tela-ajustes')
            ? fecharTela()
            : abrirAjustes({ secao: 'notificacoes', aoFechar: aoMudar }),
      ],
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

  // O topo é montado uma vez: o texto do próximo alarme muda, mas a caixa do aviso e os botões
  // ficam, para a lista não pular e o foco não se perder a cada redesenho.
  const proximo = h('p', { class: 'alarmes-proximo' });
  const caixaDoAviso = h('div', { class: 'alarmes-aviso', role: 'status', hidden: true });
  const topo = h(
    'div',
    { class: 'alarmes-topo' },
    proximo,
    caixaDoAviso,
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
  const lista = h('div', { class: 'alarmes-lista' });
  const corpo = h(
    'div',
    { class: 'tela-corpo alarmes-corpo' },
    topo,
    lista,
    h('p', { class: 'dica alarmes-nota' }, NOTA_DO_AVISO),
  );
  let ligada = true;

  // Põe o foco no elemento de data-chave dado; diz se ele existia.
  const focar = (chaveDoFoco) => {
    const alvo = chaveDoFoco ? corpo.querySelector(`[data-chave="${CSS.escape(chaveDoFoco)}"]`) : null;
    alvo?.focus();
    return alvo !== null;
  };

  // Folha aberta a partir de um ponto da tela: ao fechar, o foco volta para ele. Se ele não existe
  // mais (o alarme ou o grupo foi excluído), vai para "reserva", e o foco nunca fica solto.
  const comRetorno = (chaveDoFoco, reserva) => () => {
    desenhar();
    if (!focar(chaveDoFoco)) focar(reserva);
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
          onclick: () => abrirFolhaDoAlarme({ alarme, aoFechar: comRetorno(chaveDoFoco, 'novo-alarme') }),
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
            onclick: () => abrirFolhaDoGrupo({ grupo, aoFechar: comRetorno(chaveDoFoco, 'novo-grupo') }),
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

  // Só refaz a caixa quando a situação muda (o texto ou o botão); se o foco estava nela, vai para
  // o botão novo ou, sem botão, para "Novo alarme".
  let situacaoDesenhada = null;
  let desenhos = 0; // quantos desenhos já pediram a situação do aviso
  function desenharAviso(situacao) {
    if (!ligada) return;
    const assinatura = situacao ? `${situacao.texto}|${situacao.acao?.[0] ?? ''}` : null;
    if (assinatura === situacaoDesenhada) return;
    situacaoDesenhada = assinatura;
    const tinhaFoco = caixaDoAviso.contains(document.activeElement);
    caixaDoAviso.hidden = !situacao;
    caixaDoAviso.replaceChildren(
      ...(situacao
        ? [
            h('span', {}, situacao.texto),
            situacao.acao
              ? h(
                  'button',
                  {
                    type: 'button',
                    class: 'botao contorno',
                    'data-chave': 'aviso-acao',
                    onclick: situacao.acao[1],
                  },
                  situacao.acao[0],
                )
              : null,
          ].filter(Boolean)
        : []),
    );
    if (tinhaFoco) focar(situacao?.acao ? 'aviso-acao' : 'novo-alarme');
  }

  function desenhar() {
    if (!ligada) return;
    const agora = agoraLocal();
    const dia = agora.slice(0, 10);
    const { grupos, semGrupo } = listarAlarmes(estado);
    const chaveAntes = corpo.contains(document.activeElement)
      ? document.activeElement.closest('[data-chave]')?.dataset.chave
      : null;

    proximo.textContent = textoDoProximo(proximoAlarme(estado, agora), dia);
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
    // A situação das notificações chega depois: só a resposta do desenho mais novo vale.
    const este = ++desenhos;
    aviso(desenhar, () => fechar()).then((situacao) => {
      if (este === desenhos) desenharAviso(situacao);
    });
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
  // a tela acompanha. A cada virada de minuto também, para o "próximo" e o "uma vez" vencido
  // seguirem a hora (só com a tela por cima de todas: com folha aberta, a folha desenha ao fechar;
  // com a tela aberta pelos Ajustes, eles ficam por baixo e ela continua a de cima).
  const aoRedesenhar = () => desenhar();
  let relogio = null;
  const aoVirarOMinuto = () => {
    if ([...document.querySelectorAll('dialog[open]')].at(-1) === dialogo) desenhar();
    agendarOMinuto();
  };
  const agendarOMinuto = () => {
    relogio = setTimeout(aoVirarOMinuto, MINUTO_MS - (Date.now() % MINUTO_MS) + FOLGA_DO_MINUTO_MS);
  };

  const { dialogo, fechar } = abrirTelaCheia({
    rotulo: 'Alarmes',
    classe: 'tela-alarmes',
    conteudo: [barra, corpo],
    aoFechar: () => {
      ligada = false;
      clearTimeout(relogio);
      document.removeEventListener('foco:redesenhar', aoRedesenhar);
      aoFechar?.();
      redesenhar(); // o bloco do Painel, por baixo, acompanha o que mudou com a tela aberta
    },
  });
  document.addEventListener('foco:redesenhar', aoRedesenhar);
  agendarOMinuto();
  desenhar();
  corpo.querySelector('[data-chave="novo-alarme"]')?.focus();
}
