// Lista de seções dos Ajustes e o resumo que cada linha mostra embaixo do nome.
// Lógica pura: o estado entra, o texto sai. Quem lê o estado e desenha é www/js/ajustes.js.
// Seção nova é uma entrada nova em SECOES, com o resumo dela.

import { AVISOS_DO_DIA } from './avisos-do-dia.js';
import { dataValida } from './datas.js';
import { rotuloData } from './prazos.js';
import { ERRO } from './sincronia-firebase.js';

const INDISPONIVEL = 'Indisponível';

const NOMES_DO_TEMA = { escuro: 'Escuro', claro: 'Claro', sistema: 'Sistema' };

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

export const resumoDaAparencia = (tema) => NOMES_DO_TEMA[tema] ?? NOMES_DO_TEMA.escuro;

// O lembrete das tarefas conta como uma notificação; os avisos do dia, uma cada. Com os
// lembretes desligados nada avisa, qualquer que seja a escolha de cada aviso.
export function resumoDasNotificacoes({ disponivel, lembretes, avisos }) {
  if (!disponivel) return INDISPONIVEL;
  if (!lembretes) return 'Desligadas';
  const ligadas = 1 + AVISOS_DO_DIA.filter((chave) => avisos[chave] === true).length;
  return plural(ligadas, 'ligada', 'ligadas');
}

// A linha "Alarmes" das notificações: quantos estão ligados agora (contarAtivos, em
// nucleo/alarmes.js).
export const resumoDosAlarmes = (ligados) =>
  ligados === 0 ? 'Nenhum' : plural(ligados, 'ligado', 'ligados');

// A pausa em curso hoje (a que termina por último, se houver mais de uma) ou, senão, a próxima.
// Sem nenhuma das duas, vazio: a linha fica só com o nome.
export function resumoDasPausas(pausas, dia) {
  const emCurso = pausas
    .filter((pausa) => pausa.de <= dia && dia <= pausa.ate)
    .sort((a, b) => b.ate.localeCompare(a.ate))[0];
  if (emCurso) {
    return emCurso.de === emCurso.ate
      ? `${emCurso.nome} hoje`
      : `${emCurso.nome} até ${rotuloData(emCurso.ate, dia)}`;
  }
  const proxima = pausas.filter((pausa) => pausa.de > dia).sort((a, b) => a.de.localeCompare(b.de))[0];
  return proxima ? `${proxima.nome} em ${rotuloData(proxima.de, dia)}` : '';
}

export function resumoDaAgenda({ disponivel, calendarios }) {
  if (!disponivel) return INDISPONIVEL;
  return calendarios === 0 ? 'Nenhum calendário' : plural(calendarios, 'calendário', 'calendários');
}

const FALHAS = {
  [ERRO.REDE]: 'Sem internet',
  [ERRO.RECUSADO]: 'Acesso recusado',
  [ERRO.GRANDE]: 'Dados grandes demais',
  [ERRO.STATUS]: 'Falha no Firebase',
  [ERRO.SEM_COMPRESSAO]: 'Indisponível neste navegador',
  [ERRO.ARQUIVO]: 'Arquivo ilegível',
  [ERRO.VERSAO]: 'Atualize o app',
};

// "há quanto tempo": ms desde a última rodada. Relógio que voltou no tempo vale como agora.
function haQuanto(ms) {
  const minutos = Math.floor(ms / 60_000);
  if (minutos < 1) return 'agora';
  if (minutos < 60) return `há ${minutos} min`;
  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;
  return `há ${plural(Math.floor(horas / 24), 'dia', 'dias')}`;
}

// situacao: { disponivel, ligada, rodando, ultima, erro }; agora: ms.
export function resumoDaSincronia({ disponivel, ligada, rodando, ultima, erro }, agora) {
  if (!disponivel) return INDISPONIVEL;
  if (!ligada) return 'Desligada';
  if (rodando) return 'Sincronizando';
  const falha = FALHAS[erro];
  if (falha) return falha;
  return ultima === null ? 'Ainda não sincronizou' : `Sincronizou ${haQuanto(agora - ultima)}`;
}

// ultimaCopia: o dia ('AAAA-MM-DD') em que os dados foram copiados pela última vez, ou null.
// Valor que não é uma data real vale como "nunca copiou".
export function resumoDosDados(ultimaCopia) {
  if (!dataValida(ultimaCopia)) return '';
  const [ano, mes, dia] = ultimaCopia.split('-');
  return `Copiado em ${dia}/${mes}/${ano}`;
}

export const resumoDoSobre = (versao) => `Versão ${versao}`;

// contexto: { tema, notificacoes, pausas, dia, agenda, sincronia, agora, ultimaCopia, versao },
// cada parte no formato que o resumo dela pede (acima).
export const SECOES = Object.freeze([
  { id: 'aparencia', nome: 'Aparência', resumo: (c) => resumoDaAparencia(c.tema) },
  { id: 'notificacoes', nome: 'Notificações', resumo: (c) => resumoDasNotificacoes(c.notificacoes) },
  { id: 'pausas', nome: 'Pausas', resumo: (c) => resumoDasPausas(c.pausas, c.dia) },
  { id: 'agenda', nome: 'Agenda e clima', resumo: (c) => resumoDaAgenda(c.agenda) },
  { id: 'sincronia', nome: 'Sincronia', resumo: (c) => resumoDaSincronia(c.sincronia, c.agora) },
  { id: 'dados', nome: 'Dados', resumo: (c) => resumoDosDados(c.ultimaCopia) },
  { id: 'sobre', nome: 'Sobre', resumo: (c) => resumoDoSobre(c.versao) },
]);

// As linhas da lista, na ordem: [{ id, nome, resumo }].
export const listarSecoes = (contexto) =>
  SECOES.map(({ id, nome, resumo }) => ({ id, nome, resumo: resumo(contexto) }));
