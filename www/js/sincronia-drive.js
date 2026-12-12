// Sincronia com o Foco Web pelo Google Drive (só no app Android). Lê e grava foco-sync.json na
// pasta oculta do app (appDataFolder) pela API REST do Drive v3, com o CapacitorHttp, e junta com
// os dados daqui por nucleo/sincronia-drive.js. O token vem do plugin local ContaGoogle
// (ContaGooglePlugin.java) a cada rodada e não é guardado: fica só no aparelho, fora dos dados e
// do backup. Desligada por padrão: sem entrar, nada vai para a rede.
// Roda ao abrir, ao voltar para o app e 5 s depois de cada mudança, uma rodada por vez.

import { estado, aplicarEstadoDaSincronia, guardarSincroGuardada, lerSincroGuardada } from './store.js';
import { hoje } from './nucleo/datas.js';
import { uid } from './nucleo/ids.js';
import { pedacos } from './nucleo/mesclar.js';
import {
  ERRO,
  NOME_DO_ARQUIVO,
  PAUSA_APOS_MUDANCA_MS,
  RESULTADO,
  juntar,
  lerSincro,
  ligarSincro,
  registrarMudancas,
  sincroDesligada,
} from './nucleo/sincronia-drive.js';

const API = 'https://www.googleapis.com';

const plugins = () => window.Capacitor?.Plugins ?? {};
export const sincroDisponivel = () => Boolean(plugins().ContaGoogle && plugins().CapacitorHttp);

class FalhaDeSincronia extends Error {
  constructor(tipo) {
    super(tipo);
    this.tipo = tipo;
  }
}

// ------------------------------------------------------------- estado

let guardado = lerSincro(lerSincroGuardada());
// Os pedaços dos dados na última gravação, para carimbar só o que mudou.
let base = pedacos(estado);
const fase = { rodando: false, denovo: false, erro: null };
// Sobe a cada Sair: a rodada em andamento vê que mudou e para sem gravar mais nada.
let geracao = 0;
let espera = null;
const ouvintes = new Set();

const guardarSincro = () => guardarSincroGuardada(JSON.stringify(guardado));

function avisarOuvintes() {
  for (const ouvinte of ouvintes) ouvinte();
}

export const situacaoDaSincronia = () => ({
  ligada: guardado.ligada,
  rodando: fase.rodando,
  ultima: guardado.ultima,
  erro: fase.erro,
});

export function aoMudarSituacao(ouvinte) {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

// ------------------------------------------------------------- Drive

async function pedir(token, { url, method = 'GET', headers = {}, data }) {
  let resposta;
  try {
    resposta = await plugins().CapacitorHttp.request({
      url,
      method,
      headers: { Authorization: `Bearer ${token}`, ...headers },
      data,
      responseType: 'text',
    });
  } catch {
    throw new FalhaDeSincronia(ERRO.REDE);
  }
  // Só o 401 (token recusado) pede para entrar de novo; 403 do Drive também vem de cota e de
  // limite de taxa, que passam sozinhos, então tratamos como falha de conexão e tentamos depois.
  if (resposta.status === 401) throw new FalhaDeSincronia(ERRO.ENTRAR);
  if (resposta.status < 200 || resposta.status > 299) throw new FalhaDeSincronia(ERRO.REDE);
  // O arquivo vai como application/json: a ponte pode devolver o corpo já como objeto.
  return typeof resposta.data === 'string' ? resposta.data : JSON.stringify(resposta.data);
}

// O id e o texto do arquivo, ou null se ele ainda não existe.
async function lerArquivo(token) {
  const consulta = encodeURIComponent(`name='${NOME_DO_ARQUIVO}'`);
  const lista = await pedir(token, {
    url: `${API}/drive/v3/files?spaces=appDataFolder&q=${consulta}&fields=files(id)`,
  });
  const id = JSON.parse(lista).files?.[0]?.id;
  if (typeof id !== 'string') return null;
  const texto = await pedir(token, { url: `${API}/drive/v3/files/${id}?alt=media` });
  return { id, texto };
}

// Cria (sem id) ou troca o conteúdo do arquivo, no mesmo formato nos dois casos.
async function gravarArquivo(token, id, conteudo) {
  const limite = `foco${Date.now()}`;
  const metadados = id === null ? { name: NOME_DO_ARQUIVO, parents: ['appDataFolder'] } : {};
  const corpo = [
    `--${limite}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadados),
    `--${limite}`,
    'Content-Type: application/json',
    '',
    conteudo,
    `--${limite}--`,
  ].join('\r\n');
  await pedir(token, {
    url: `${API}/upload/drive/v3/files${id === null ? '' : `/${id}`}?uploadType=multipart`,
    method: id === null ? 'POST' : 'PATCH',
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    data: corpo,
  });
}

async function tokenAtual() {
  try {
    const { token } = await plugins().ContaGoogle.token();
    if (token) return token;
  } catch {
    /* não autorizado */
  }
  throw new FalhaDeSincronia(ERRO.ENTRAR);
}

// ------------------------------------------------------------- rodada

async function umaRodada() {
  const minha = geracao;
  const parar = () => {
    if (minha !== geracao) throw new FalhaDeSincronia(ERRO.PARADA);
  };
  const token = await tokenAtual();
  parar();
  const remoto = await lerArquivo(token);
  parar();
  const feito = juntar({
    estado,
    carimbos: guardado.carimbos,
    textoRemoto: remoto?.texto ?? null,
    contexto: { dia: hoje(), gerarId: uid },
  });
  if (feito.resultado === RESULTADO.RECUSADO) throw new FalhaDeSincronia(ERRO.VERSAO);

  // Sem esperar rede entre juntar e aplicar: o que a pessoa editar durante o envio é carimbado
  // por cima destes carimbos e vai na próxima rodada.
  guardado = { ...guardado, carimbos: feito.carimbos };
  if (feito.estado) {
    base = pedacos(feito.estado);
    aplicarEstadoDaSincronia(feito.estado);
    document.dispatchEvent(new Event('foco:redesenhar'));
  }
  guardarSincro();
  if (feito.arquivo) await gravarArquivo(token, remoto?.id ?? null, feito.arquivo);
  parar();
  guardado = { ...guardado, ultima: Date.now() };
  guardarSincro();
}

// Uma rodada até o fim; devolve o tipo do erro, ou null se deu certo.
async function tentar() {
  try {
    await umaRodada();
    return null;
  } catch (falha) {
    const tipo = falha instanceof FalhaDeSincronia ? falha.tipo : ERRO.REDE;
    if (tipo === ERRO.REDE) console.warn('Sincronia adiada: sem conexão com o Google agora.');
    return tipo === ERRO.PARADA ? null : tipo;
  }
}

function terminar(tipoDoErro) {
  fase.erro = tipoDoErro;
  fase.rodando = false;
  avisarOuvintes();
  if (fase.denovo) {
    fase.denovo = false;
    sincronizar();
  }
}

export async function sincronizar() {
  if (!guardado.ligada) return;
  if (fase.rodando) {
    fase.denovo = true;
    return;
  }
  fase.rodando = true;
  fase.erro = null;
  avisarOuvintes();
  terminar(await tentar());
}

// ------------------------------------------------------------- entrar e sair

export async function entrar() {
  try {
    await plugins().ContaGoogle.autorizar();
  } catch {
    fase.erro = ERRO.ENTRAR;
    avisarOuvintes();
    return;
  }
  fase.erro = null;
  if (!guardado.ligada) {
    guardado = ligarSincro();
    base = pedacos(estado);
  }
  guardarSincro();
  avisarOuvintes();
  await sincronizar();
}

export function sair() {
  geracao += 1;
  clearTimeout(espera);
  guardado = sincroDesligada();
  fase.erro = null;
  guardarSincroGuardada(null);
  avisarOuvintes();
}

// ------------------------------------------------------------- gatilhos

export function iniciarSincronia() {
  // Cada gravação dos dados carimba o que mudou e, se mudou algo, marca uma rodada para daqui a 5 s.
  window.addEventListener('foco:salvo', () => {
    if (!guardado.ligada) return;
    const registro = registrarMudancas(guardado.carimbos, base, estado, Date.now());
    base = registro.pedacos;
    if (!registro.mudou) return;
    guardado = { ...guardado, carimbos: registro.carimbos };
    guardarSincro();
    clearTimeout(espera);
    espera = setTimeout(sincronizar, PAUSA_APOS_MUDANCA_MS);
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sincronizar();
  });
  sincronizar();
}
