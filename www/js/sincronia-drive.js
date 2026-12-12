// Sincronia com o Foco Web pelo Google Drive (só no app Android). Lê e grava foco-sync.json na
// pasta oculta do app (appDataFolder) pela API REST do Drive v3, com o CapacitorHttp, e junta com
// os dados daqui por nucleo/sincronia-drive.js. O token vem do plugin local ContaGoogle (parte
// nativa do app, que chega com o APK) a cada rodada e não é guardado: fica só no aparelho, fora
// dos dados e do backup. Desligada por padrão: sem entrar, nada vai para a rede.
// Roda ao abrir, ao voltar para o app (se a última tentativa foi há 30 s ou mais) e 5 s depois da
// última mudança, uma rodada por vez.
// O carimbo das edições nasce na conferência, não a cada gravação (que só arma uma espera de 5 s):
// quando a espera vence, ao ir para o fundo, ao entrar e no começo da rodada. A decisão é do núcleo.

import {
  estado,
  aplicarEstadoDaSincronia,
  guardarSincroGuardada,
  instalacaoNova,
  lerSincroGuardada,
} from './store.js';
import { hoje } from './nucleo/datas.js';
import { uid } from './nucleo/ids.js';
import { pedacos } from './nucleo/mesclar.js';
import {
  ERRO,
  PAUSA_APOS_MUDANCA_MS,
  RESULTADO,
  conferir,
  corpoDeGravacao,
  deveSincronizarAoVoltar,
  entrarNaSincro,
  horaDoCarimbo,
  idDaBusca,
  iniciarSincro,
  juntar,
  lerSincro,
  sairDaSincro,
  urlDeBusca,
  urlDeGravacao,
  urlDeLeitura,
} from './nucleo/sincronia-drive.js';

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
// Os pedaços dos dados na última conferência, para carimbar só o que mudou.
let base = pedacos(estado);
// true enquanto a rodada aplica o que veio do Drive: a gravação que isso provoca não é edição
// daqui, então não arma a espera nem conta como hora de gravação. Não é isto que impede a rodada
// de se repetir: é a base, que já é o estado aplicado.
let aplicando = false;
const fase = { rodando: false, denovo: false, erro: null };
// Quando começou a última tentativa de rodada (null: ainda nenhuma), só em memória.
let ultimaTentativa = null;
// Sobe a cada Sair: a rodada em andamento vê que mudou e para sem gravar mais nada.
let geracao = 0;
// A espera de 5 s armada depois de uma gravação (null: nenhuma edição por conferir).
let espera = null;
// A hora da última gravação ainda não conferida (null: nenhuma): é ela que vai no carimbo.
let ultimaGravacao = null;
const ouvintes = new Set();

const guardarSincro = () => guardarSincroGuardada(JSON.stringify(guardado));

// Confere agora o que mudou desde a conferência anterior e carimba com a hora da última gravação
// (nucleo/sincronia-drive.js).
// Devolve true se a sincronia está ligada e algo mudou, isto é, se uma rodada deve começar.
function conferirAgora() {
  clearTimeout(espera);
  espera = null;
  const feito = conferir(guardado, base, estado, horaDoCarimbo(ultimaGravacao, Date.now()));
  ultimaGravacao = null;
  base = feito.pedacos;
  guardado = feito.guardado;
  if (feito.gravar) guardarSincro();
  return feito.rodar;
}

function aoVencerAEspera() {
  espera = null;
  if (conferirAgora()) sincronizar();
}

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
  const id = idDaBusca(await pedir(token, { url: urlDeBusca() }));
  if (id === null) return null;
  return { id, texto: await pedir(token, { url: urlDeLeitura(id) }) };
}

// Cria (sem id) ou troca o conteúdo do arquivo, no mesmo formato nos dois casos.
async function gravarArquivo(token, id, conteudo) {
  const limite = `foco${Date.now()}`;
  await pedir(token, {
    url: urlDeGravacao(id),
    method: id === null ? 'POST' : 'PATCH',
    headers: { 'Content-Type': `multipart/related; boundary=${limite}` },
    data: corpoDeGravacao(id, conteudo, limite),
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
  // Sem await entre a conferência, o juntar e o aplicar: o que foi editado durante o download
  // entra com carimbo de edição, e o que a pessoa editar durante o envio é carimbado por cima
  // destes carimbos e vai na próxima rodada.
  conferirAgora();
  const feito = juntar({
    estado,
    pedacos: base,
    carimbos: guardado.carimbos,
    textoRemoto: remoto?.texto ?? null,
    contexto: { dia: hoje(), gerarId: uid },
  });
  if (feito.resultado === RESULTADO.RECUSADO) throw new FalhaDeSincronia(ERRO.VERSAO);

  guardado = { ...guardado, carimbos: feito.carimbos };
  if (feito.estado) {
    // O estado aplicado vira a base da conferência (por isso a rodada não se repete), e a gravação
    // que ele provoca não é edição daqui.
    base = pedacos(feito.estado);
    aplicando = true;
    try {
      aplicarEstadoDaSincronia(feito.estado);
    } finally {
      aplicando = false;
    }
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
  ultimaTentativa = Date.now();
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
  // A edição ainda sem carimbo recebe a hora de agora, e não "desde".
  conferirAgora();
  guardado = entrarNaSincro(guardado, estado);
  guardarSincro();
  avisarOuvintes();
  await sincronizar();
}

// Tira o token de acesso do cache do Google neste aparelho. Falhar aqui (sem plugin, APK sem o
// método, sem token) não impede de sair: não há o que limpar.
async function limparToken() {
  try {
    await plugins().ContaGoogle.limparToken();
  } catch {
    /* nada a limpar */
  }
}

export function sair() {
  geracao += 1;
  conferirAgora(); // a edição que ainda esperava a conferência ganha o carimbo antes de sair
  guardado = sairDaSincro(guardado);
  fase.erro = null;
  guardarSincro();
  avisarOuvintes();
  limparToken();
}

// ------------------------------------------------------------- gatilhos

export function iniciarSincronia() {
  // Primeira execução com a sincronia: guarda "desde", uma vez só (nucleo/sincronia-drive.js).
  const inicio = iniciarSincro(guardado, Date.now(), instalacaoNova);
  if (inicio !== guardado) {
    guardado = inicio;
    guardarSincro();
  }
  // Cada gravação dos dados só anota a hora e arma (ou rearma) a espera de 5 s, com a sincronia
  // ligada ou não; a conferência que carimba roda quando ela vence.
  window.addEventListener('foco:salvo', () => {
    if (aplicando) return;
    ultimaGravacao = Date.now();
    clearTimeout(espera);
    espera = setTimeout(aoVencerAEspera, PAUSA_APOS_MUDANCA_MS);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // Indo para o fundo: a edição ainda sem carimbo não pode esperar (o sistema pode encerrar o app).
      if (espera !== null) aoVencerAEspera();
      return;
    }
    if (deveSincronizarAoVoltar(ultimaTentativa, Date.now())) sincronizar();
  });
  sincronizar();
}
