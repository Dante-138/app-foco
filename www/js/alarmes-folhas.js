// Folhas da tela "Alarmes": o alarme, o grupo e a sequência. Cada uma monta o formulário e chama
// o núcleo (nucleo/alarmes.js); se o núcleo recusar, a tela mostra o motivo que ele devolve.
// Regra de alarme nenhuma mora aqui.

import { estado, salvar } from './store.js';
import { uid } from './nucleo/ids.js';
import { agoraLocal } from './nucleo/datas.js';
import { LIMITES } from './nucleo/esquema.js';
import {
  INTERVALOS_DE_SEQUENCIA,
  MAXIMO_NA_SEQUENCIA,
  MINIMO_NA_SEQUENCIA,
  TEXTO_DO_MOTIVO,
  criarAlarme,
  criarGrupo,
  criarSequencia,
  devolverAlarme,
  editarAlarme,
  excluirAlarme,
  excluirGrupo,
  horasDaSequencia,
  renomearGrupo,
} from './nucleo/alarmes.js';
import { h, abrirFolha, avisar, avisarComDesfazer, campo, confirmar, redesenhar } from './ui.js';
import { seletorDeDias } from './dias-da-semana.js';

const ATALHOS_DOS_DIAS = ['uteis', 'fimDeSemana', 'nenhum'];

// Troca os dados pelo estado novo de uma operação do núcleo e avisa o app (a tela dos alarmes e o
// Painel se redesenham). Operação recusada: mostra o motivo e não muda nada.
export function aplicarResultado(resultado) {
  if (!resultado.ok) {
    avisar(TEXTO_DO_MOTIVO[resultado.motivo]);
    return false;
  }
  Object.assign(estado, resultado.estado);
  salvar();
  redesenhar();
  return true;
}

const botoesDeSalvar = (fechar, rotuloSalvar = 'Salvar', antes = []) =>
  h(
    'div',
    { class: 'linha-botoes' },
    ...antes,
    antes.length ? h('span', { class: 'espaco' }) : null,
    h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Cancelar'),
    h('button', { type: 'submit', class: 'botao cheio' }, rotuloSalvar),
  );

// ----------------------------------------------------------------- alarme

// alarme: o que editar, ou null para criar um novo; grupoId: o grupo de um alarme novo.
export function abrirFolhaDoAlarme({ alarme = null, grupoId = null, aoFechar }) {
  const hora = h('input', { class: 'entrada', type: 'time', required: true, value: alarme?.hora ?? '' });
  const rotulo = h('input', {
    class: 'entrada',
    type: 'text',
    maxLength: LIMITES.rotuloAlarme,
    placeholder: 'Ex.: Acordar',
    autocomplete: 'off',
    value: alarme?.rotulo ?? '',
  });
  const dias = seletorDeDias(alarme?.dias ?? [], { atalhos: ATALHOS_DOS_DIAS });
  const grupo = h(
    'select',
    { class: 'entrada' },
    h('option', { value: '' }, 'Sem grupo'),
    estado.gruposDeAlarme.map((g) => h('option', { value: g.id }, g.nome)),
  );
  grupo.value = alarme?.grupoId ?? grupoId ?? '';

  const aoSalvar = (e) => {
    e.preventDefault();
    if (!hora.value) {
      hora.reportValidity();
      return;
    }
    const campos = { grupoId: grupo.value || null, rotulo: rotulo.value, hora: hora.value, dias: dias.ler() };
    const resultado = alarme
      ? editarAlarme(estado, alarme.id, campos, agoraLocal())
      : criarAlarme(estado, campos, agoraLocal(), uid);
    if (aplicarResultado(resultado)) fechar();
  };

  const excluir = () => {
    const posicao = estado.alarmes.findIndex((a) => a.id === alarme.id);
    const excluido = estado.alarmes[posicao];
    if (!aplicarResultado(excluirAlarme(estado, alarme.id))) return;
    fechar();
    // A regra do desfazer é do núcleo; depois dele o foco vai para a chave do alarme devolvido.
    avisarComDesfazer('Alarme excluído', () => {
      if (!aplicarResultado(devolverAlarme(estado, excluido, posicao))) return;
      document.querySelector(`[data-chave="chave-alarme:${CSS.escape(excluido.id)}"]`)?.focus();
    });
  };

  const botaoExcluir = h('button', { type: 'button', class: 'botao perigo', onclick: excluir }, 'Excluir');
  const fechar = abrirFolha({
    titulo: alarme ? 'Editar alarme' : 'Novo alarme',
    aoFechar,
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      campo('Hora', hora),
      campo('Rótulo', rotulo),
      h('div', { class: 'rotulo' }, 'Repetir', dias.grupo, dias.atalhos),
      h('p', { class: 'dica' }, 'Sem nenhum dia marcado, toca uma vez.'),
      campo('Grupo', grupo),
      botoesDeSalvar(() => fechar(), 'Salvar', alarme ? [botaoExcluir] : []),
    ),
  });
  hora.focus();
}

// ------------------------------------------------------------------ grupo

// grupo: o que editar, ou null para criar um novo.
export function abrirFolhaDoGrupo({ grupo = null, aoFechar }) {
  const nome = h('input', {
    class: 'entrada',
    type: 'text',
    maxLength: LIMITES.nomeGrupoDeAlarme,
    placeholder: 'Ex.: Facul',
    autocomplete: 'off',
    value: grupo?.nome ?? '',
  });

  // Cria o grupo ou grava o nome novo. Sem mudança de nome, não grava nada.
  const guardar = () => {
    if (!grupo) return aplicarResultado(criarGrupo(estado, nome.value, uid));
    if (nome.value.trim() === grupo.nome) return true;
    return aplicarResultado(renomearGrupo(estado, grupo.id, nome.value));
  };

  const aoSalvar = (e) => {
    e.preventDefault();
    if (guardar()) fechar();
  };

  const seguir = (abrirOutra) => () => {
    if (!guardar()) return;
    fechar();
    abrirOutra();
  };

  const excluir = async () => {
    const alarmes = estado.alarmes.filter((a) => a.grupoId === grupo.id).length;
    const levam = alarmes === 0 ? '' : alarmes === 1 ? ' e o alarme dele' : ` e os ${alarmes} alarmes dele`;
    if (!(await confirmar(`Excluir o grupo "${grupo.nome}"${levam}?`))) return;
    if (aplicarResultado(excluirGrupo(estado, grupo.id))) fechar();
  };

  const acao = (rotulo, onclick, classe = 'contorno') =>
    h('button', { type: 'button', class: `botao ${classe}`, onclick }, rotulo);

  const fechar = abrirFolha({
    titulo: grupo ? 'Grupo' : 'Novo grupo',
    aoFechar,
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      campo('Nome', nome),
      grupo
        ? h(
            'div',
            { class: 'folha-acoes' },
            acao(
              'Adicionar alarme',
              seguir(() => abrirFolhaDoAlarme({ grupoId: grupo.id, aoFechar })),
            ),
            acao(
              'Adicionar sequência',
              seguir(() => abrirFolhaDaSequencia({ grupoId: grupo.id, aoFechar })),
            ),
            acao('Excluir grupo', excluir, 'perigo'),
          )
        : null,
      botoesDeSalvar(() => fechar(), grupo ? 'Salvar' : 'Criar'),
    ),
  });
  nome.focus();
  nome.select();
}

// -------------------------------------------------------------- sequência

const QUANTIDADES = Array.from(
  { length: MAXIMO_NA_SEQUENCIA - MINIMO_NA_SEQUENCIA + 1 },
  (_, i) => i + MINIMO_NA_SEQUENCIA,
);

// Uma sequência vira alarmes comuns do grupo: a primeira hora, o intervalo e quantos.
export function abrirFolhaDaSequencia({ grupoId, aoFechar }) {
  const inicio = h('input', { class: 'entrada', type: 'time', required: true });
  const intervalo = h(
    'select',
    { class: 'entrada' },
    INTERVALOS_DE_SEQUENCIA.map((n) => h('option', { value: String(n) }, `${n} min`)),
  );
  intervalo.value = '10';
  const quantidade = h(
    'select',
    { class: 'entrada' },
    QUANTIDADES.map((n) => h('option', { value: String(n) }, `${n} alarmes`)),
  );
  quantidade.value = '3';
  const rotulo = h('input', {
    class: 'entrada',
    type: 'text',
    maxLength: LIMITES.rotuloAlarme,
    placeholder: 'Ex.: Acordar',
    autocomplete: 'off',
  });
  const dias = seletorDeDias([], { atalhos: ATALHOS_DOS_DIAS });

  const campos = () => ({
    inicio: inicio.value,
    intervalo: Number(intervalo.value),
    quantidade: Number(quantidade.value),
  });

  // As horas que vão nascer, antes de salvar, e o aviso de quando alguma não cabe no dia.
  const previa = h('p', { class: 'alarmes-previa', 'aria-live': 'polite' });
  const aviso = h('p', { class: 'dica erro', 'aria-live': 'polite' });
  const mostrar = () => {
    const horas = horasDaSequencia(campos());
    previa.textContent = horas.length ? horas.join(' · ') : 'Escolha a primeira hora';
    const cabem = horas.length > 0 && horas.length < campos().quantidade;
    aviso.textContent = cabem ? `Só ${horas.length} cabem no dia: as outras não serão criadas.` : '';
  };
  for (const entrada of [inicio, intervalo, quantidade]) entrada.addEventListener('input', mostrar);
  mostrar();

  const aoSalvar = (e) => {
    e.preventDefault();
    if (!inicio.value) {
      inicio.reportValidity();
      return;
    }
    const resultado = criarSequencia(
      estado,
      { grupoId, ...campos(), rotulo: rotulo.value, dias: dias.ler() },
      agoraLocal(),
      uid,
    );
    if (aplicarResultado(resultado)) fechar();
  };

  const fechar = abrirFolha({
    titulo: 'Nova sequência',
    aoFechar,
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      campo('Primeira hora', inicio),
      h('div', { class: 'dupla' }, campo('Intervalo', intervalo), campo('Quantidade', quantidade)),
      previa,
      aviso,
      campo('Rótulo', rotulo),
      h('div', { class: 'rotulo' }, 'Repetir', dias.grupo, dias.atalhos),
      h('p', { class: 'dica' }, 'Sem nenhum dia marcado, cada alarme toca uma vez.'),
      botoesDeSalvar(() => fechar(), 'Criar'),
    ),
  });
  inicio.focus();
}
