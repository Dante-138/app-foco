// Estado do app e persistência.
// Único módulo de dados que toca o armazenamento: quando a casca Android
// entrar, a troca de localStorage por arquivo ou SQLite acontece só aqui.
// Toda leitura passa pela migração e pela validação (nucleo/estado.js), então
// o resto do app recebe sempre um estado no formato descrito em nucleo/esquema.js.

import { uid } from './nucleo/ids.js';
import { hoje } from './nucleo/datas.js';
import { PROBLEMA, lerEstado } from './nucleo/estado.js';
import { lerRedeSalva } from './nucleo/rede.js';

export const CHAVE = 'foco:v1';

// Guarda o último conteúdo salvo que estava ilegível ou precisou de correção,
// antes que o próximo salvar() grave por cima.
const CHAVE_COPIA = `${CHAVE}:copia`;

// Agenda e clima: os links dos calendários, o interruptor do clima e o cache (formato em
// nucleo/rede.js). Chave própria, fora do estado versionado e, por isso, fora do backup em
// texto: o link secreto de um calendário nunca sai do aparelho.
const CHAVE_REDE = `${CHAVE}:rede`;

function carregar() {
  let bruto = null;
  try {
    bruto = localStorage.getItem(CHAVE);
  } catch (erro) {
    console.error('Armazenamento indisponível', erro);
  }

  const leitura = lerEstado(bruto, { dia: hoje(), gerarId: uid });

  if (leitura.problema === PROBLEMA.ILEGIVEL || leitura.avisos.length) {
    console.warn('Dados salvos com problema:', leitura.problema ?? leitura.avisos);
    try {
      localStorage.setItem(CHAVE_COPIA, bruto);
    } catch {
      /* sem espaço para a cópia: segue sem ela */
    }
  }
  return { ...leitura, instalacaoNova: bruto == null || bruto === '' };
}

const leitura = carregar();

export const estado = leitura.estado;

// null quando a leitura deu certo; senão, um valor de PROBLEMA (nucleo/estado.js).
export const problemaDeCarga = leitura.problema;

// true quando não havia nenhum dado gravado antes desta execução: o app acabou de criar o estado
// de fábrica (a sincronia usa isto para não carimbar o que a pessoa nunca fez).
export const instalacaoNova = leitura.instalacaoNova;

// Quantas correções a validação precisou fazer nos dados salvos.
export const correcoesNaCarga = leitura.avisos.length;

export function salvar() {
  // Dados gravados por uma versão mais nova do app nunca são sobrescritos.
  if (problemaDeCarga === PROBLEMA.VERSAO_MAIS_NOVA) return;
  try {
    localStorage.setItem(CHAVE, JSON.stringify(estado));
  } catch (erro) {
    console.error('Falha ao salvar', erro);
    window.dispatchEvent(new CustomEvent('foco:falha-ao-salvar'));
    return;
  }
  // Quem depende dos dados salvos (os lembretes) se atualiza por este aviso.
  window.dispatchEvent(new Event('foco:salvo'));
}

// Troca todo o estado pelo de um backup já validado (nucleo/backup.js).
// Antes de gravar, o conteúdo atual vai para a cópia de segurança.
// Devolve false quando o app está bloqueado por dados de versão mais nova.
export function substituirEstado(novo) {
  if (problemaDeCarga === PROBLEMA.VERSAO_MAIS_NOVA) return false;
  try {
    const atual = localStorage.getItem(CHAVE);
    if (atual) localStorage.setItem(CHAVE_COPIA, atual);
  } catch {
    /* sem espaço para a cópia: segue sem ela */
  }
  for (const chave of Object.keys(estado)) delete estado[chave];
  Object.assign(estado, novo);
  salvar();
  return true;
}

// As marcas das rotinas valem só para o dia corrente: virou o dia, zera.
export function marcasDeHoje() {
  if (estado.marcasRotina.data !== hoje()) {
    estado.marcasRotina = { data: hoje(), porRotina: {} };
  }
  return estado.marcasRotina.porRotina;
}

// Troca os dados pelos que a sincronia juntou (já validados). Sem cópia de segurança: o outro
// lado continua no Firebase. Devolve false quando o app está bloqueado por dados de versão mais nova.
export function aplicarEstadoDaSincronia(novo) {
  if (problemaDeCarga === PROBLEMA.VERSAO_MAIS_NOVA) return false;
  for (const chave of Object.keys(estado)) delete estado[chave];
  Object.assign(estado, novo);
  salvar();
  return true;
}

// Estado da sincronia com o Firebase (ligada, carimbos, última): texto à parte dos dados, que não
// entra no backup nem na cópia de segurança.
const CHAVE_SINCRONIA = 'foco:sync';

export function lerSincroGuardada() {
  try {
    return localStorage.getItem(CHAVE_SINCRONIA);
  } catch {
    return null;
  }
}

// Devolve false se não coube no armazenamento; texto null apaga.
export function guardarSincroGuardada(texto) {
  try {
    if (texto === null) localStorage.removeItem(CHAVE_SINCRONIA);
    else localStorage.setItem(CHAVE_SINCRONIA, texto);
    return true;
  } catch (erro) {
    console.warn('Não foi possível guardar o estado da sincronia', erro);
    return false;
  }
}

// A sessão do Firebase (texto de nucleo/firebase.js): chave própria, fora dos dados, do backup e do
// estado da sincronia. Nunca leva a senha.
const CHAVE_FIREBASE = 'foco:firebase';

export function lerSessaoGuardada() {
  try {
    return localStorage.getItem(CHAVE_FIREBASE);
  } catch {
    return null;
  }
}

// Devolve false se não coube no armazenamento; texto null apaga.
export function guardarSessaoGuardada(texto) {
  try {
    if (texto === null) localStorage.removeItem(CHAVE_FIREBASE);
    else localStorage.setItem(CHAVE_FIREBASE, texto);
    return true;
  } catch {
    console.warn('Não foi possível guardar a sessão da sincronia');
    return false;
  }
}

// O que está guardado da agenda e do clima, já conferido pelo saneador do núcleo.
export function lerRede() {
  let bruto = null;
  try {
    bruto = localStorage.getItem(CHAVE_REDE);
  } catch {
    /* armazenamento indisponível: começa sem calendários e sem cache */
  }
  return lerRedeSalva(bruto);
}

export function gravarRede(valor) {
  try {
    localStorage.setItem(CHAVE_REDE, JSON.stringify(valor));
  } catch {
    // Sem espaço para gravar: o que mudou vale só até o app fechar.
    console.warn('Agenda e clima: não foi possível guardar');
  }
}

// Preferências do aparelho que não são dados do usuário, como o tema (ver tema.js): ficam em chave
// própria, fora do formato salvo, do backup e da sincronia. Valor em JSON; null quando não há.
export function lerPreferencia(nome) {
  try {
    return JSON.parse(localStorage.getItem(`foco:${nome}`));
  } catch {
    return null; // armazenamento indisponível ou valor ilegível
  }
}

export function gravarPreferencia(nome, valor) {
  try {
    localStorage.setItem(`foco:${nome}`, JSON.stringify(valor));
  } catch {
    /* sem armazenamento, vale só nesta sessão */
  }
}
