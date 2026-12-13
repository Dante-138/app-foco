// Folha "Nova tarefa", como no Google Tasks: o título com o teclado aberto e, embaixo, os ícones
// de detalhes, data/hora e estrela, com o Salvar à direita (só vale com texto). Enter salva e
// deixa a folha aberta para a próxima; o Salvar salva e fecha. Fechar sem salvar guarda o que foi
// digitado para a próxima vez que a folha abrir.
// No Painel, uma linha de três escolhas no alto: Tarefa (o padrão), Ideia e Problema. Ideia e
// problema são tarefas das listas reservadas (nucleo/fluxo.js): só o texto e os detalhes, sem data
// nem estrela. Fora do Painel a folha abre sem as escolhas, e a tarefa nasce na lista aberta.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { MODO_TAREFA as TAREFA } from './nucleo/entrada.js';
import { hoje } from './nucleo/datas.js';
import { LIMITES, VISAO_ESTRELA } from './nucleo/esquema.js';
import { rotuloDoChip } from './nucleo/tarefas-lista.js';
import {
  LISTA_IDEIAS,
  LISTA_PROBLEMAS,
  capturar,
  listaDaNovaTarefa,
  textoDaCaptura,
} from './nucleo/fluxo.js';
import { pedirPermissaoSeFaltar } from './lembretes.js';
import { avisar, h, icone, redesenhar } from './ui.js';
import { SEM_LISTA_DE_TAREFAS, aplicar } from './fluxo-acoes.js';
import { abrirFolhaTarefas } from './tarefas-folhas.js';
import { iconeTarefas } from './tarefas-icones.js';
import { escolherDataHora, semData } from './tarefa-data.js';

let rascunho = null;

// Os três jeitos de anotar: o rótulo da escolha e os textos do campo e dos detalhes. No problema,
// os detalhes são a solução.
const MODOS = [
  { id: TAREFA, rotulo: 'Tarefa', campo: 'Nova tarefa', detalhes: 'detalhes' },
  { id: LISTA_IDEIAS, rotulo: 'Ideia', campo: 'Nova ideia', detalhes: 'detalhes' },
  { id: LISTA_PROBLEMAS, rotulo: 'Problema', campo: 'Novo problema', detalhes: 'solução' },
];

const vazia = () => ({
  titulo: '',
  notas: '',
  ...semData(),
  avisos: [],
  estrela: estado.listaAtiva === VISAO_ESTRELA,
});

// Grava a tarefa nova: na aba Tarefas, na lista aberta (na visão "com estrela", na primeira lista
// comum, já com estrela); fora dela, na lista das tarefas comuns, nunca numa reservada. Sem lista
// comum, nada é criado (quem chama fecha a folha e avisa o que falta). Em Minha ordem a nova entra
// no alto, como no Google Tasks; nas outras, a ordem vem da regra. Devolve se gravou.
function criar(dados, naAbaTarefas) {
  const listaId = listaDaNovaTarefa(estado, naAbaTarefas);
  if (listaId === null) return false;
  const nova = {
    id: uid(),
    listaId,
    titulo: dados.titulo,
    notas: dados.notas,
    prazo: dados.prazo,
    hora: dados.hora,
    repeticao: dados.repeticao,
    avisos: dados.avisos,
    estrela: dados.estrela,
    feita: false,
    criadaEm: Date.now(),
    feitaEm: null,
    subtarefas: [],
  };
  if (estado.ordemTarefas === 'manual') estado.tarefas.unshift(nova);
  else estado.tarefas.push(nova);
  salvar();
  redesenhar();
  // Tarefa com data pode avisar: é a hora de pedir a permissão, se ainda não foi pedida.
  if (nova.prazo) pedirPermissaoSeFaltar();
  return true;
}

// noPainel: aberta pelo "+" do Painel (com as três escolhas, e a tarefa comum fora da aba Tarefas).
// deFora: a entrada de fora já lida (nucleo/entrada.js), o texto compartilhado ou o atalho do ícone.
//   - Com texto: abre no modo pedido, com o título e os detalhes preenchidos, sem data e sem
//     estrela. O rascunho guardado não é usado nem apagado: se a folha fechar sem salvar, o texto
//     de fora só vira rascunho quando não havia um guardado.
//   - Sem texto (o atalho): abre como o "+" abre, com o rascunho se houver, mas no modo pedido.
export function abrirNovaTarefa({ noPainel = false, deFora = null } = {}) {
  const comTextoDeFora = deFora !== null && deFora.titulo !== '';
  let dados = comTextoDeFora
    ? { ...vazia(), titulo: deFora.titulo, notas: deFora.notas, estrela: false }
    : (rascunho ?? vazia());
  let modo = noPainel ? (deFora?.modo ?? dados.modo ?? TAREFA) : TAREFA;
  if (!comTextoDeFora) rascunho = null;
  let salvou = false;

  const titulo = h('input', {
    class: 'tasks-nova-titulo',
    type: 'text',
    'aria-label': 'Título',
    value: dados.titulo,
    maxLength: LIMITES.tituloTarefa,
    autocomplete: 'off',
    enterKeyHint: 'done',
  });
  const notas = h('textarea', {
    class: 'tasks-nova-detalhes',
    'aria-label': 'Detalhes',
    placeholder: 'Adicionar detalhes',
    rows: 1,
    value: dados.notas,
    maxLength: LIMITES.notasTarefa,
    hidden: !dados.notas,
  });
  const tipos = noPainel
    ? h('div', { class: 'segmentos tasks-nova-tipos', role: 'radiogroup', 'aria-label': 'Tipo' })
    : null;
  const botaoDetalhes = h(
    'button',
    {
      type: 'button',
      class: 'botao-icone',
      onclick: () => {
        notas.hidden = false;
        notas.focus();
      },
    },
    iconeTarefas('detalhes'),
  );
  const botaoData = h(
    'button',
    { type: 'button', class: 'botao-icone', 'aria-label': 'Definir data/hora' },
    iconeTarefas('relogio'),
  );
  const chips = h('div', { class: 'tasks-nova-chips' });
  const estrela = h('button', { type: 'button', class: 'botao-icone tasks-nova-estrela' });
  const botaoSalvar = h('button', { type: 'button', class: 'tasks-texto-botao' }, 'Salvar');

  const definirData = () =>
    escolherDataHora(dados, (novos) => {
      Object.assign(dados, novos);
      desenhar();
      titulo.focus();
    });
  botaoData.addEventListener('click', definirData);

  // Ideia e problema: só o texto e os detalhes.
  const ehTarefa = () => modo === TAREFA;

  // Dá para gravar? O que o núcleo aceita, nos três modos: vazio ou notas acima do limite não
  // cabem. Texto de mais de 200 caracteres (rascunho de ideia, ou troca de Ideia para Tarefa) é
  // dividido como na ideia: o título é o começo, cortado em fim de palavra, e o texto vai inteiro
  // para as notas.
  const cabe = () => textoDaCaptura(titulo.value, notas.value) !== null;

  function desenhar() {
    const textos = MODOS.find((m) => m.id === modo);
    titulo.placeholder = textos.campo;
    titulo.setAttribute('aria-label', ehTarefa() ? 'Título' : 'Texto');
    titulo.maxLength = ehTarefa() ? LIMITES.tituloTarefa : LIMITES.notasTarefa;
    notas.placeholder = `Adicionar ${textos.detalhes}`;
    notas.setAttribute('aria-label', textos.detalhes === 'solução' ? 'Solução' : 'Detalhes');
    botaoDetalhes.setAttribute('aria-label', `Adicionar ${textos.detalhes}`);
    botaoData.hidden = !ehTarefa();
    estrela.hidden = !ehTarefa();
    chips.hidden = !ehTarefa();
    tipos?.replaceChildren(
      ...MODOS.map((m) =>
        h(
          'button',
          {
            type: 'button',
            class: `segmento${m.id === modo ? ' ativo' : ''}`,
            role: 'radio',
            'aria-checked': String(m.id === modo),
            onclick: () => {
              modo = m.id;
              desenhar();
              titulo.focus();
            },
          },
          m.rotulo,
        ),
      ),
    );
    botaoSalvar.disabled = !cabe();
    estrela.classList.toggle('ativa', dados.estrela);
    estrela.setAttribute('aria-pressed', String(dados.estrela));
    estrela.setAttribute('aria-label', 'Adicionar estrela');
    estrela.replaceChildren(icone('estrela', { cheio: dados.estrela }));
    chips.replaceChildren(
      ...(dados.prazo
        ? [
            h(
              'span',
              { class: 'tasks-chip' },
              h(
                'button',
                {
                  type: 'button',
                  class: 'tasks-chip-texto',
                  'aria-label': 'Mudar data/hora',
                  onclick: definirData,
                },
                dados.repeticao ? iconeTarefas('repetir', { tam: 16 }) : null,
                rotuloDoChip(dados.prazo, dados.hora, hoje()),
              ),
              h(
                'button',
                {
                  type: 'button',
                  class: 'tasks-chip-x',
                  'aria-label': 'Remover data/hora',
                  onclick: () => {
                    Object.assign(dados, semData());
                    desenhar();
                  },
                },
                icone('x', { tam: 16 }),
              ),
            ),
          ]
        : []),
    );
  }

  // Devolve se gravou: sem texto, ou com texto que não cabe, não grava e o campo fica como está.
  // Sem lista de tarefas, a folha fecha antes do aviso (o aviso fica atrás de qualquer folha
  // aberta) e o texto fica guardado como rascunho, com o modo. Devolver false nesse caso é o que
  // mantém o rascunho: o Salvar só marca "salvou" quando gravar devolve true, e o aoFechar guarda
  // o texto enquanto não salvou.
  const gravar = () => {
    if (!cabe()) return false;
    if (ehTarefa()) {
      if (criar({ ...dados, ...textoDaCaptura(titulo.value, notas.value) }, !noPainel)) return true;
      fechar();
      avisar(SEM_LISTA_DE_TAREFAS);
      return false;
    }
    const novo = capturar(estado, {
      id: uid(),
      texto: titulo.value,
      detalhes: notas.value,
      agora: Date.now(),
      lista: modo,
    });
    if (novo === estado) return false;
    aplicar(novo);
    return true;
  };

  titulo.addEventListener('input', desenhar);
  notas.addEventListener('input', desenhar);
  titulo.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (!gravar()) return;
    // Pronta para a próxima, com o teclado aberto.
    dados = vazia();
    titulo.value = '';
    notas.value = '';
    notas.hidden = true;
    desenhar();
    titulo.focus();
  });
  estrela.addEventListener('click', () => {
    dados.estrela = !dados.estrela;
    desenhar();
  });
  botaoSalvar.addEventListener('click', () => {
    if (!gravar()) return;
    salvou = true;
    fechar();
  });

  const fechar = abrirFolhaTarefas({
    classe: 'tasks-nova',
    corpo: h(
      'div',
      { class: 'tasks-nova-corpo' },
      tipos,
      titulo,
      notas,
      chips,
      h(
        'div',
        { class: 'tasks-nova-barra' },
        botaoDetalhes,
        botaoData,
        estrela,
        h('span', { class: 'espaco' }),
        botaoSalvar,
      ),
    ),
    aoFechar: () => {
      // Fechou com texto e sem salvar: fica guardado para a próxima abertura.
      const sobrou = titulo.value.trim() || notas.value.trim();
      const sobras = !salvou && sobrou ? { ...dados, titulo: titulo.value, notas: notas.value, modo } : null;
      rascunho = comTextoDeFora ? (rascunho ?? sobras) : sobras;
    },
  });
  desenhar();
  titulo.focus();
}
