// Aba Painel: o dia inteiro numa tela. De cima para baixo: a data (abre o calendário do mês) e o
// clima, as três barras do dia, a rotina de agora, os hábitos que faltam, as tarefas, a agenda e
// o próximo alarme e o próximo aviso. Quem escolhe o que aparece é nucleo/painel.js; aqui só se
// desenha o modelo.
// Marcar ali muda o mesmo dado da aba de origem; bloco sem nada para mostrar não é desenhado (menos
// o do alarme, que sem alarme diz "Nenhum alarme ligado" e é a porta para a tela Alarmes).
// Não guarda nada próprio: lê os dados das abas e, de js/agenda.js, a agenda e o clima do cache.

import { estado, marcasDeHoje, salvar } from './store.js';
import { agoraLocal, deIso, hoje } from './nucleo/datas.js';
import { resumoDoDia } from './nucleo/painel.js';
import { ideiasDoPainel } from './nucleo/fluxo.js';
import { emQuanto } from './nucleo/rotina-horario.js';
import { h, icone, abrirFolha, aoSegurar, redesenhar } from './ui.js';
import { alternarItemDaRotina, desfazerMarcaDoPainel } from './rotinas.js';
import { abrirHabito, celulaDoHabito, esquecerHabitoRecemMarcado, habitoRecemMarcado } from './habitos.js';
import { corCss } from './habito-edicao.js';
import { concluirTarefa, editarTarefa } from './tarefas.js';
import { abrirNovaTarefa } from './tarefa-nova.js';
import { agendaEClimaDoDia } from './agenda.js';
import { avisosPlanejados } from './lembretes.js';
import { proximoAlarme } from './nucleo/alarmes.js';
import { abrirAlarmes } from './alarmes.js';
import { abrirCalendario } from './calendario.js';

const fmtSemana = new Intl.DateTimeFormat('pt-BR', { weekday: 'long' });
const fmtDiaDoMes = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long' });

// O hábito recém-marcado fica na lista este tempo (o mesmo da grade de hábitos) e então sai.
const SUMIR_MS = 700;
let esperaSumir = null;

const irPara = (aba) => document.dispatchEvent(new CustomEvent('foco:ir-para-aba', { detail: aba }));

// Segurar o bloco faz o mesmo que tocar no título. Os controles que já respondem ao toque (a
// célula do hábito, o círculo da tarefa, o item da rotina) ficam de fora: neles, segurar não leva
// a lugar nenhum.
const CONTROLES = '.cel, .tarefa-check, .rotina-item';

// O cartão de um bloco: o título é um botão que abre o assunto (aba ou calendário), com um dado
// pequeno ao lado (contador). Sem "abrir", o bloco não tem título nem destino.
function bloco(chave, { titulo, meta = null, abrir = null }, ...filhos) {
  const cartao = h(
    'section',
    { class: 'cartao painel-bloco', 'data-bloco': chave },
    abrir
      ? h(
          'button',
          { type: 'button', class: 'painel-titulo', onclick: abrir },
          h('span', {}, titulo),
          meta ? h('small', {}, meta) : null,
        )
      : null,
    ...filhos,
  );
  if (abrir) aoSegurar(cartao, abrir, { aceitar: (e) => !e.target.closest(CONTROLES) });
  return cartao;
}

// ------------------------------------------------------------------ topo

function topo(dia, clima) {
  const data = deIso(dia);
  return h(
    'div',
    { class: 'painel-cab' },
    h(
      'button',
      {
        type: 'button',
        class: 'painel-data cal-abrir',
        'aria-haspopup': 'dialog',
        'aria-label': `${fmtSemana.format(data)}, ${fmtDiaDoMes.format(data)}`,
        onclick: abrirCalendario,
      },
      h('small', {}, fmtSemana.format(data)),
      h('b', {}, fmtDiaDoMes.format(data), icone('baixo', { tam: 18 })),
    ),
    clima ? h('p', { class: 'painel-clima' }, clima) : null,
  );
}

// ---------------------------------------------------------------- barras

function abrirOrigem(barra) {
  abrirFolha({
    titulo: barra.nome,
    corpo: h(
      'ul',
      { class: 'painel-parcelas' },
      barra.parcelas.map(({ rotulo, valor }) => h('li', {}, h('span', {}, rotulo), h('b', {}, valor))),
    ),
  });
}

function blocoDasBarras(barras) {
  if (!barras) return null;
  return h(
    'section',
    { class: 'cartao painel-bloco painel-barras', 'data-bloco': 'barras' },
    barras.map((barra) => {
      const fracao = barra.total ? barra.feitos / barra.total : 0;
      return h(
        'button',
        {
          type: 'button',
          class: 'painel-barra',
          'aria-label': `${barra.nome}: ${barra.feitos} de ${barra.total}. Ver de onde vem`,
          onclick: () => abrirOrigem(barra),
        },
        h('span', { class: 'painel-barra-nome' }, barra.nome),
        h('b', {}, barra.total ? `${barra.feitos}/${barra.total}` : '-'),
        h('span', { class: 'painel-trilha' }, h('i', { style: { '--p': String(Math.round(fracao * 100)) } })),
      );
    }),
  );
}

// ---------------------------------------------------------------- rotina

function linhaDaRotina(rotina, item, { destaque = false, feito = false, depois = null }) {
  return h(
    'button',
    {
      type: 'button',
      class: `rotina-item${destaque ? ' painel-agora' : ''}${feito ? ' feito' : ''}`,
      role: 'checkbox',
      'aria-checked': String(feito),
      onclick: () => alternarItemDaRotina(rotina, item),
    },
    h('span', { class: 'caixa' }, icone('check', { tam: 16 })),
    item.hora ? h('span', { class: 'hora' }, item.hora) : null,
    h('span', { class: 'rotina-texto' }, item.texto),
    // Quanto falta para o próximo item com horário.
    depois ? h('small', { class: 'painel-falta' }, emQuanto(depois.faltam)) : null,
  );
}

function blocoDaRotina(rotina, resumo) {
  if (!resumo) return null;
  const meta = [
    `${resumo.feitos} de ${resumo.total}`,
    resumo.atrasados ? `${resumo.atrasados} ${resumo.atrasados === 1 ? 'atrasado' : 'atrasados'}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const abrir = () => irPara('rotinas');
  if (resumo.feita) return bloco('rotina', { titulo: 'Rotina feita', meta, abrir });
  const { destaque } = resumo;
  return bloco(
    'rotina',
    { titulo: 'Agora', meta, abrir },
    linhaDaRotina(rotina, destaque.item, {
      destaque: true,
      feito: destaque.feito,
      depois: resumo.depois?.id === destaque.item.id ? resumo.depois : null,
    }),
    resumo.proximos.length
      ? h(
          'ul',
          { class: 'painel-proximos' },
          resumo.proximos.map((item) =>
            h(
              'li',
              {},
              linhaDaRotina(rotina, item, { depois: resumo.depois?.id === item.id ? resumo.depois : null }),
            ),
          ),
        )
      : null,
  );
}

// --------------------------------------------------------------- hábitos

function blocoDosHabitos(resumo, dia) {
  if (!resumo) return null;
  return bloco(
    'habitos',
    { titulo: 'Hábitos', meta: `${resumo.feitos} de ${resumo.total}`, abrir: () => irPara('habitos') },
    h(
      'ul',
      { class: 'painel-habitos' },
      resumo.pendentes.map(({ habito, emRisco }) =>
        h(
          'li',
          { class: 'painel-habito', style: { '--cor': corCss(habito.cor) } },
          h(
            'button',
            { type: 'button', class: 'painel-habito-nome', onclick: () => abrirHabito(habito) },
            h('span', {}, habito.nome),
            // Sequência que acaba hoje se o hábito ficar em branco.
            emRisco ? h('small', { class: 'painel-risco' }, `${emRisco} dias seguidos`) : null,
          ),
          celulaDoHabito(habito, dia, dia),
        ),
      ),
    ),
  );
}

// --------------------------------------------------------------- tarefas

function blocoDasTarefas(resumo) {
  if (!resumo) return null;
  const abrir = () => irPara('tarefas');
  return bloco(
    'tarefas',
    { titulo: 'Tarefas', meta: resumo.total ? String(resumo.total) : null, abrir },
    resumo.linhas.length
      ? h(
          'ul',
          {},
          resumo.linhas.map(({ tarefa, atrasada, sub }) =>
            h(
              'li',
              { class: 'tarefa' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'tarefa-check',
                  role: 'checkbox',
                  'aria-checked': 'false',
                  'aria-label': `Concluir: ${tarefa.titulo}`,
                  onclick: () => concluirTarefa(tarefa),
                },
                h('span', { class: 'circulo' }),
              ),
              h(
                'button',
                { type: 'button', class: 'tarefa-corpo', onclick: () => editarTarefa(tarefa) },
                h('span', { class: 'tarefa-titulo' }, tarefa.titulo),
                sub ? h('span', { class: `tarefa-sub${atrasada ? ' atrasada' : ''}` }, sub) : null,
              ),
            ),
          ),
        )
      : null,
    resumo.restantes
      ? h('button', { type: 'button', class: 'painel-mais', onclick: abrir }, `Mais ${resumo.restantes}`)
      : null,
    resumo.amanha ? h('p', { class: 'painel-amanha' }, `Amanhã: ${resumo.amanha}`) : null,
  );
}

// ---------------------------------------------------------------- ideias

// Ideias e problemas em aberto (tarefas das listas reservadas): as mais recentes, com o total no
// título. O título abre a lista na aba Tarefas; a linha abre a tarefa. Sem nenhuma, não aparece.
function blocoDasIdeias(resumo) {
  if (!resumo) return null;
  const abrir = () => {
    estado.listaAtiva = resumo.lista;
    salvar();
    irPara('tarefas');
  };
  return bloco(
    'ideias',
    { titulo: 'Ideias', meta: String(resumo.total), abrir },
    h(
      'ul',
      {},
      resumo.linhas.map(({ tarefa, rotulo }) =>
        h(
          'li',
          { class: 'tarefa' },
          h(
            'button',
            { type: 'button', class: 'tarefa-corpo painel-ideia', onclick: () => editarTarefa(tarefa) },
            rotulo ? h('small', { class: 'painel-ideia-rotulo' }, rotulo) : null,
            h('span', { class: 'tarefa-titulo' }, tarefa.titulo),
          ),
        ),
      ),
    ),
  );
}

// ---------------------------------------------------------------- agenda

function blocoDaAgenda(dias) {
  if (!dias.length) return null;
  return bloco(
    'agenda',
    { titulo: 'Agenda', abrir: abrirCalendario },
    dias.map((grupo) => [
      h('h3', { class: 'painel-dia' }, grupo.rotulo),
      h(
        'ul',
        {},
        grupo.eventos.map((evento) =>
          h(
            'li',
            { class: 'painel-evento' },
            h('span', { class: 'hora' }, evento.hora ?? 'dia inteiro'),
            h('div', {}, evento.titulo, h('span', { class: 'tarefa-sub' }, evento.calendario)),
          ),
        ),
      ),
    ]),
  );
}

// ----------------------------------------------------------------- aviso

// O próximo alarme: o bloco inteiro é um botão que abre a tela Alarmes. Sem alarme ligado, diz
// isso.
// O alarme não entra no bloco do aviso (ver nucleo/painel.js).
function blocoDoAlarme(alarme) {
  const linha = alarme
    ? h(
        'span',
        { class: 'painel-alarme-linha' },
        h('b', {}, alarme.rotuloDoDia ? `${alarme.rotuloDoDia}, ${alarme.hora}` : alarme.hora),
        alarme.rotulo ? h('span', {}, alarme.rotulo) : null,
        alarme.grupo ? h('small', {}, alarme.grupo) : null,
      )
    : h('span', { class: 'painel-alarme-linha' }, 'Nenhum alarme ligado');
  return h(
    'section',
    { class: 'cartao painel-bloco painel-alarme', 'data-bloco': 'alarme' },
    h(
      'button',
      { type: 'button', class: 'painel-alarme-botao', onclick: () => abrirAlarmes() },
      h('span', { class: 'painel-aviso-rotulo' }, 'Próximo alarme'),
      linha,
      alarme?.depois.length
        ? h('span', { class: 'painel-alarme-depois' }, `depois ${alarme.depois.join(' · ')}`)
        : null,
      alarme?.semAviso ? h('span', { class: 'painel-alarme-sem-aviso' }, 'Notificações desligadas') : null,
    ),
  );
}

// O próximo lembrete que o app vai disparar: hora, título e origem. O alarme tem bloco próprio.
function blocoDoAviso(aviso) {
  if (!aviso) return null;
  return h(
    'section',
    { class: 'cartao painel-bloco painel-aviso', 'data-bloco': 'aviso' },
    h('p', { class: 'painel-aviso-rotulo' }, 'Próximo aviso'),
    h(
      'p',
      { class: 'painel-aviso-linha' },
      h('b', {}, aviso.rotuloDoDia ? `${aviso.rotuloDoDia}, ${aviso.hora}` : aviso.hora),
      h('span', {}, aviso.titulo),
      h('small', {}, aviso.rotuloDaOrigem),
    ),
  );
}

// ------------------------------------------------------------------ tela

function render(raiz) {
  const dia = hoje();
  const hora = agoraLocal().slice(11);
  const rotina = estado.rotinas.find((r) => r.id === estado.rotinaAtiva) ?? estado.rotinas[0] ?? null;
  const { clima, eventos, calendarios } = agendaEClimaDoDia();
  const manter = habitoRecemMarcado();

  const resumo = resumoDoDia({
    rotina,
    marcadas: new Set(rotina ? (marcasDeHoje()[rotina.id] ?? []) : []),
    habitos: estado.habitos,
    registros: estado.registros,
    tarefas: estado.tarefas,
    dia,
    hora,
    pausas: estado.pausas,
    eventos,
    calendarios,
    avisos: avisosPlanejados(),
    alarme: proximoAlarme(estado, agoraLocal()),
    lembretes: estado.lembretes,
    manter,
  });

  // Os blocos sem nada devolvem null, e o replaceChildren do navegador escreveria a palavra
  // "null" na tela: só entra o que é elemento.
  const blocos = [
    topo(dia, clima),
    blocoDasBarras(resumo.barras),
    blocoDaRotina(rotina, resumo.rotina),
    blocoDosHabitos(resumo.habitos, dia),
    blocoDasTarefas(resumo.tarefas),
    blocoDasIdeias(ideiasDoPainel(estado.tarefas)),
    blocoDaAgenda(resumo.agenda),
    blocoDoAlarme(resumo.alarme),
    blocoDoAviso(resumo.aviso),
  ];
  raiz.replaceChildren(...blocos.filter(Boolean));

  // A resposta ao toque do hábito foi desenhada: esquece, e o próximo desenho já o tira da lista.
  clearTimeout(esperaSumir);
  if (manter) {
    esquecerHabitoRecemMarcado();
    esperaSumir = setTimeout(redesenhar, SUMIR_MS);
  }
}

export const painel = {
  id: 'painel',
  titulo: 'Painel',
  rotuloAdicionar: 'Nova tarefa',
  render,
  aoAdicionar: () => abrirNovaTarefa({ noPainel: true }),
  // Desfazer a última marca da rotina: o painel também marca itens.
  flutuante: desfazerMarcaDoPainel,
};
