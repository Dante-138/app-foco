// Aba Painel: o dia numa tela só, com pouco texto. Clima e agenda (quando ligados em Ajustes),
// rotina aberta (anel, o item do horário atual e os próximos), hábitos, sequências em risco e
// tarefas de hoje. Marca item da rotina, hábito e tarefa ali mesmo; o resto leva para a aba de
// cada coisa; a data abre o calendário do mês (js/calendario.js). Não guarda nada próprio: lê
// os mesmos dados das abas, e a agenda e o clima de js/agenda.js.

import { estado, marcasDeHoje } from './store.js';
import { agoraLocal, hoje } from './nucleo/datas.js';
import { resumoDoDia } from './nucleo/painel.js';
import { quantoFalta, rotuloData } from './nucleo/prazos.js';
import { emQuanto } from './nucleo/rotina-horario.js';
import { h, svg, icone, estadoVazio } from './ui.js';
import { alternarItemDaRotina, desfazerMarcaDoPainel, verRotinaCompleta } from './rotinas.js';
import { marcarHabitoHoje } from './habitos.js';
import { tarefas, concluirTarefa } from './tarefas.js';
import { agendaEClimaDoDia } from './agenda.js';
import { abrirCalendario } from './calendario.js';

const fmtDia = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

const irPara = (aba) => document.dispatchEvent(new CustomEvent('foco:ir-para-aba', { detail: aba }));

function anel(fracao, porcento) {
  const raio = 52;
  const volta = 2 * Math.PI * raio;
  const circulo = { cx: 60, cy: 60, r: raio, fill: 'none', stroke: 'currentColor', 'stroke-width': 10 };
  return h(
    'div',
    { class: 'painel-anel', role: 'img', 'aria-label': `${porcento}% da rotina feita` },
    svg(
      'svg',
      { viewBox: '0 0 120 120', width: 136, height: 136, 'aria-hidden': 'true' },
      svg('circle', { ...circulo, 'stroke-opacity': 0.16 }),
      svg('circle', {
        ...circulo,
        'stroke-linecap': 'round',
        'stroke-dasharray': `${(fracao * volta).toFixed(2)} ${volta.toFixed(2)}`,
        transform: 'rotate(-90 60 60)',
      }),
    ),
    h('b', {}, `${porcento}%`),
  );
}

function contador(rotulo, valor, aba) {
  return h(
    'button',
    { type: 'button', class: 'painel-contador', onclick: () => irPara(aba) },
    h('span', {}, rotulo),
    h('b', {}, valor),
  );
}

// Eventos dos calendários: hoje e, se houver, amanhã. Só leitura; sem evento, o bloco não aparece.
function blocoDaAgenda({ hoje: deHoje, amanha }) {
  if (!deHoje.length && !amanha.length) return null;
  const grupo = (titulo, eventos) =>
    eventos.length
      ? [
          h('h3', { class: 'grupo-titulo' }, titulo),
          h(
            'ul',
            {},
            eventos.map((evento) =>
              h(
                'li',
                { class: 'painel-evento' },
                h('span', { class: 'hora' }, evento.hora ?? 'dia inteiro'),
                h('div', {}, evento.titulo, h('span', { class: 'tarefa-sub' }, evento.calendario)),
              ),
            ),
          ),
        ]
      : null;
  return h(
    'section',
    { class: 'cartao painel-bloco' },
    grupo('Agenda de hoje', deHoje),
    grupo('Amanhã', amanha),
  );
}

function blocoDaRotina(rotina, resumo) {
  if (!rotina) {
    return h(
      'section',
      { class: 'cartao painel-bloco' },
      estadoVazio('Sem rotina', 'Crie uma na aba Rotinas.', { compacto: true }),
    );
  }
  const fracao = resumo.total ? resumo.feitos / resumo.total : 0;
  const porcento = Math.round(fracao * 100);
  return h(
    'section',
    { class: 'cartao painel-bloco' },
    h(
      'div',
      { class: 'painel-topo' },
      anel(fracao, porcento),
      h(
        'p',
        { class: 'painel-rotina' },
        rotina.nome,
        h(
          'small',
          {},
          [
            `${resumo.feitos} de ${resumo.total}`,
            resumo.atrasados
              ? `${resumo.atrasados} ${resumo.atrasados === 1 ? 'atrasado' : 'atrasados'}`
              : null,
          ]
            .filter(Boolean)
            .join(' · '),
        ),
      ),
    ),
    resumo.proximos.length
      ? h(
          'ul',
          {},
          resumo.proximos.map((item) =>
            h(
              'li',
              {},
              h(
                'button',
                {
                  type: 'button',
                  class: 'rotina-item',
                  role: 'checkbox',
                  'aria-checked': 'false',
                  onclick: () => alternarItemDaRotina(rotina, item),
                },
                h('span', { class: 'caixa' }, icone('check', { tam: 16 })),
                item.hora ? h('span', { class: 'hora' }, item.hora) : null,
                h('span', { class: 'rotina-texto' }, item.texto),
                // Onde o relógio está: o item do horário atual e quanto falta para o próximo.
                item.id === resumo.agora ? h('small', { class: 'etiqueta' }, 'agora') : null,
                item.id === resumo.depois?.id
                  ? h('small', { class: 'painel-falta' }, emQuanto(resumo.depois.faltam))
                  : null,
              ),
            ),
          ),
        )
      : h('p', { class: 'painel-pronto' }, 'Rotina concluída hoje.'),
    h(
      'button',
      { type: 'button', class: 'botao painel-ver', onclick: () => verRotinaCompleta(rotina) },
      'Ver rotina completa',
    ),
  );
}

// Hábitos que vêm de dias seguidos e ainda estão em branco hoje: se o dia acabar assim, a
// sequência zera. O círculo marca o hábito ali mesmo (no numérico, abre a quantidade).
function blocoDasSequencias(resumo) {
  if (!resumo.total) return null;
  return h(
    'section',
    { class: 'cartao painel-bloco' },
    h('h3', { class: 'grupo-titulo' }, 'Sequências em risco'),
    h(
      'ul',
      {},
      resumo.primeiras.map(({ habito, dias }) =>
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
              'aria-label': `Marcar hoje: ${habito.nome}`,
              onclick: () => marcarHabitoHoje(habito),
            },
            h('span', { class: 'circulo' }),
          ),
          h(
            'button',
            { type: 'button', class: 'tarefa-corpo', onclick: () => irPara('habitos') },
            h('span', { class: 'tarefa-titulo' }, habito.nome),
            h('span', { class: 'tarefa-sub' }, `${dias} dias seguidos`),
          ),
        ),
      ),
    ),
    resumo.total > resumo.primeiras.length
      ? h(
          'button',
          { type: 'button', class: 'botao painel-ver', onclick: () => irPara('habitos') },
          `Ver todas (${resumo.total})`,
        )
      : null,
  );
}

function blocoDasTarefas(resumo, dia) {
  if (!resumo.total) return null;
  return h(
    'section',
    { class: 'cartao painel-bloco' },
    h('h3', { class: 'grupo-titulo' }, 'Tarefas de hoje'),
    h(
      'ul',
      {},
      resumo.primeiras.map((tarefa) => {
        const atrasada = tarefa.prazo < dia;
        // A atrasada mostra a data que tinha e há quanto venceu; a data não muda.
        const quando = [
          atrasada ? rotuloData(tarefa.prazo, dia) : null,
          tarefa.hora,
          atrasada ? quantoFalta(tarefa.prazo, dia) : null,
        ]
          .filter(Boolean)
          .join(', ');
        return h(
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
            { type: 'button', class: 'tarefa-corpo', onclick: () => irPara('tarefas') },
            h('span', { class: 'tarefa-titulo' }, tarefa.titulo),
            quando ? h('span', { class: `tarefa-sub${atrasada ? ' atrasada' : ''}` }, quando) : null,
          ),
        );
      }),
    ),
    resumo.total > resumo.primeiras.length
      ? h(
          'button',
          { type: 'button', class: 'botao painel-ver', onclick: () => irPara('tarefas') },
          `Ver todas (${resumo.total})`,
        )
      : null,
  );
}

function render(raiz) {
  const dia = hoje();
  const rotina = estado.rotinas.find((r) => r.id === estado.rotinaAtiva) ?? estado.rotinas[0] ?? null;
  const resumo = resumoDoDia({
    rotina,
    marcadas: new Set(rotina ? (marcasDeHoje()[rotina.id] ?? []) : []),
    habitos: estado.habitos,
    registros: estado.registros,
    tarefas: estado.tarefas,
    dia,
    pausas: estado.pausas,
    hora: agoraLocal().slice(11),
  });
  const { tarefas: deHoje } = resumo;
  const { clima, agenda } = agendaEClimaDoDia();

  // Os blocos de clima, agenda, sequências e tarefas devolvem null quando não há o que mostrar,
  // e o replaceChildren do navegador escreveria a palavra "null" na tela: só entra o que é
  // elemento.
  const blocos = [
    // A data abre o calendário do mês.
    h(
      'button',
      { type: 'button', class: 'painel-data cal-abrir', 'aria-haspopup': 'dialog', onclick: abrirCalendario },
      fmtDia.format(new Date()),
      icone('baixo', { tam: 18 }),
    ),
    clima ? h('p', { class: 'painel-data' }, clima) : null,
    blocoDaAgenda(agenda),
    blocoDaRotina(rotina, resumo.rotina),
    h(
      'div',
      { class: 'painel-contadores' },
      contador('Hábitos', `${resumo.habitos.feitos} de ${resumo.habitos.total}`, 'habitos'),
      contador(
        deHoje.atrasadas
          ? `Tarefas (${deHoje.atrasadas} atrasada${deHoje.atrasadas === 1 ? '' : 's'})`
          : 'Tarefas para hoje',
        String(deHoje.total),
        'tarefas',
      ),
    ),
    blocoDasSequencias(resumo.emRisco),
    blocoDasTarefas(deHoje, dia),
  ];
  raiz.replaceChildren(...blocos.filter(Boolean));
}

export const painel = {
  id: 'painel',
  titulo: 'Painel',
  rotuloAdicionar: 'Nova tarefa',
  render,
  aoAdicionar: () => tarefas.aoAdicionar(),
  // Desfazer a última marca da rotina: o painel também marca itens.
  flutuante: desfazerMarcaDoPainel,
};
