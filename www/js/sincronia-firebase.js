// Sincronia com o Foco Web pelo Firebase (Identity Toolkit e Firestore, por REST). Lê e grava o
// documento foco-sync da conta, em gzip e base64 (contrato da sincronia), e junta com os dados daqui
// por nucleo/sincronia-firebase.js. Os pedidos e as respostas são de nucleo/firebase.js. A sessão
// (uid, e-mail e tokens, nunca a senha) fica guardada no aparelho, fora dos dados e do backup.
// Desligada por padrão: sem configuração do Firebase ou sem entrar, nada vai para a rede.
// Roda ao abrir, ao voltar para o app (se a última tentativa foi há 30 s ou mais) e 5 s depois da
// última mudança, uma rodada por vez.
// O carimbo das edições nasce na conferência, não a cada gravação (que só arma uma espera de 5 s):
// quando a espera vence, ao ir para o fundo, ao entrar e no começo da rodada. A decisão é do núcleo.

import {
  estado,
  aplicarEstadoDaSincronia,
  guardarSessaoGuardada,
  guardarSincroGuardada,
  instalacaoNova,
  lerSessaoGuardada,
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
  deveSincronizarAoVoltar,
  entrarNaSincro,
  horaDoCarimbo,
  iniciarSincro,
  juntar,
  lerSincro,
  sairDaSincro,
} from './nucleo/sincronia-firebase.js';
import {
  cabeNoLimite,
  configurado,
  lerDocumento,
  lerEntrada,
  lerRenovacao,
  lerSessao,
  lerStatus,
  pedidoDeEntrada,
  pedidoDeGravacao,
  pedidoDeLeitura,
  pedidoDeRenovacao,
  sessaoValida,
  textoDaSessao,
} from './nucleo/firebase.js';
import { CONFIG_FIREBASE } from './firebase-config.js';
import { comprimir, compressaoDisponivel, descomprimir } from './compressao.js';

// O e-mail da conta que está entrada, ou null.
export const contaAtual = () => sessao?.email ?? null;

export const sincroDisponivel = () => configurado(CONFIG_FIREBASE);

class FalhaDeSincronia extends Error {
  constructor(tipo, status = null) {
    super(tipo);
    this.tipo = tipo;
    this.status = status;
  }
}

// ------------------------------------------------------------- estado

let guardado = lerSincro(lerSincroGuardada());
// A sessão do Firebase (null: não entrou). Só em memória e no armazenamento do aparelho.
let sessao = lerSessao(lerSessaoGuardada());
// Os pedaços dos dados na última conferência, para carimbar só o que mudou.
let base = pedacos(estado);
// true enquanto a rodada aplica o que veio do Firebase: a gravação que isso provoca não é edição
// daqui, então não arma a espera nem conta como hora de gravação. Não é isto que impede a rodada
// de se repetir: é a base, que já é o estado aplicado.
let aplicando = false;
const fase = { rodando: false, denovo: false, entrando: false, erro: null, detalhe: null };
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

function guardarSessao(nova) {
  sessao = nova;
  guardarSessaoGuardada(nova === null ? null : textoDaSessao(nova));
}

// Confere agora o que mudou desde a conferência anterior e carimba com a hora da última gravação
// (nucleo/sincronia-firebase.js).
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
  entrando: fase.entrando,
  ultima: guardado.ultima,
  erro: fase.erro,
  detalhe: fase.detalhe,
});

export function aoMudarSituacao(ouvinte) {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
}

// ------------------------------------------------------------- Firebase

// Uma função só faz o pedido: pelo CapacitorHttp quando ele existe (o app no Android; o corpo JSON
// vai como objeto) e pelo fetch no resto (o corpo JSON vai como texto). Devolve { status, corpo }
// e só lança a falha de rede, sem nada do pedido (a senha vai nele).
async function pedir({ url, method, headers, corpo }) {
  try {
    const ponte = window.Capacitor?.Plugins?.CapacitorHttp;
    if (ponte) {
      const resposta = await ponte.request({ url, method, headers, data: corpo, responseType: 'text' });
      return { status: resposta.status, corpo: resposta.data };
    }
    const enviado = typeof corpo === 'object' ? JSON.stringify(corpo) : corpo;
    const resposta = await fetch(url, { method, headers, body: enviado });
    return { status: resposta.status, corpo: await resposta.text() };
  } catch {
    throw new FalhaDeSincronia(ERRO.REDE);
  }
}

// A sessão acabou (renovação recusada, 401 de novo ou nada guardado): apaga o que estava guardado
// e desliga a sincronia, mantendo carimbos e dados.
function encerrarSessao() {
  conferirAgora();
  guardarSessao(null);
  guardado = sairDaSincro(guardado);
  guardarSincro();
}

async function renovar(parar) {
  const resposta = await pedir(pedidoDeRenovacao(CONFIG_FIREBASE, sessao.refreshToken));
  parar();
  const lido = lerRenovacao(resposta, Date.now(), sessao);
  if (lido.ok) {
    guardarSessao(lido.sessao);
    return;
  }
  if (lido.erro === ERRO.EXPIRADA) encerrarSessao();
  throw new FalhaDeSincronia(lido.erro, lido.status);
}

// Faz o pedido com o token em dia: renova antes se vence em menos de 60 s e, se o Firestore
// responder 401, renova uma vez e repete; 401 de novo acaba com a sessão.
async function pedirComSessao(montar, parar) {
  if (sessao === null) {
    encerrarSessao();
    throw new FalhaDeSincronia(ERRO.EXPIRADA);
  }
  if (!sessaoValida(sessao, Date.now())) await renovar(parar);
  parar();
  let resposta = await pedir(montar(sessao));
  parar();
  if (resposta.status !== 401) return resposta;
  await renovar(parar);
  resposta = await pedir(montar(sessao));
  parar();
  if (resposta.status === 401) {
    encerrarSessao();
    throw new FalhaDeSincronia(ERRO.EXPIRADA);
  }
  return resposta;
}

// O texto do arquivo, ou null se ele ainda não existe. Arquivo que não abre não é juntado nem
// sobrescrito.
async function lerArquivo(parar) {
  const resposta = await pedirComSessao((atual) => pedidoDeLeitura(CONFIG_FIREBASE, atual), parar);
  const lido = lerDocumento(resposta);
  if (!lido.ok) throw new FalhaDeSincronia(lido.erro, lido.status);
  if (!lido.existe) return null;
  const texto = await descomprimir(lido.bytes);
  if (texto === null) throw new FalhaDeSincronia(ERRO.ARQUIVO);
  return texto;
}

// Cria ou troca o documento (o PATCH sem máscara faz os dois). Acima do limite nada é enviado.
async function gravarArquivo(conteudo, parar) {
  const bytes = await comprimir(conteudo);
  parar();
  if (!cabeNoLimite(bytes)) throw new FalhaDeSincronia(ERRO.GRANDE);
  const resposta = await pedirComSessao(
    (atual) => pedidoDeGravacao(CONFIG_FIREBASE, atual, bytes, Date.now()),
    parar,
  );
  const lido = lerStatus(resposta.status);
  if (!lido.ok) throw new FalhaDeSincronia(lido.erro, lido.status);
}

// ------------------------------------------------------------- rodada

async function umaRodada() {
  const minha = geracao;
  const parar = () => {
    if (minha !== geracao) throw new FalhaDeSincronia(ERRO.PARADA);
  };
  if (!compressaoDisponivel()) throw new FalhaDeSincronia(ERRO.SEM_COMPRESSAO);
  const remoto = await lerArquivo(parar);
  parar();
  // Sem await entre a conferência, o juntar e o aplicar: o que foi editado durante o download
  // entra com carimbo de edição, e o que a pessoa editar durante o envio é carimbado por cima
  // destes carimbos e vai na próxima rodada.
  conferirAgora();
  const feito = juntar({
    estado,
    pedacos: base,
    carimbos: guardado.carimbos,
    textoRemoto: remoto,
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
  if (feito.arquivo) await gravarArquivo(feito.arquivo, parar);
  parar();
  guardado = { ...guardado, ultima: Date.now() };
  guardarSincro();
}

// Uma rodada até o fim; devolve { tipo, status } do erro, ou null se deu certo.
async function tentar() {
  try {
    await umaRodada();
    return null;
  } catch (falha) {
    const tipo = falha instanceof FalhaDeSincronia ? falha.tipo : ERRO.REDE;
    if (tipo === ERRO.REDE) console.warn('Sincronia adiada: sem conexão com o Firebase agora.');
    return tipo === ERRO.PARADA ? null : { tipo, status: falha.status ?? null };
  }
}

function terminar(erro) {
  fase.erro = erro?.tipo ?? null;
  fase.detalhe = erro?.status ?? null;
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
  fase.detalhe = null;
  ultimaTentativa = Date.now();
  avisarOuvintes();
  terminar(await tentar());
}

// ------------------------------------------------------------- entrar e sair

// Entra com e-mail e senha e guarda a sessão; devolve { tipo, status } do erro, ou null.
// A senha só passa por aqui: não é guardada nem vai para mensagem nenhuma.
async function abrirSessao(email, senha) {
  if (!compressaoDisponivel()) return { tipo: ERRO.SEM_COMPRESSAO, status: null };
  let resposta;
  try {
    resposta = await pedir(pedidoDeEntrada(CONFIG_FIREBASE, email, senha));
  } catch (falha) {
    return { tipo: falha.tipo, status: null };
  }
  const lido = lerEntrada(resposta, Date.now(), email);
  if (!lido.ok) return { tipo: lido.erro, status: lido.status };
  guardarSessao(lido.sessao);
  return null;
}

// Fim do pedido de entrada. Devolve true se falhou (o erro vai para a situação).
function concluirEntrada(erro) {
  fase.entrando = false;
  fase.erro = erro?.tipo ?? null;
  fase.detalhe = erro?.status ?? null;
  if (erro) avisarOuvintes();
  return erro !== null;
}

export async function entrar(email, senha) {
  if (!sincroDisponivel() || guardado.ligada || fase.entrando) return;
  fase.erro = null;
  fase.detalhe = null;
  fase.entrando = true;
  avisarOuvintes();
  if (concluirEntrada(await abrirSessao(email, senha))) return;
  // A edição ainda sem carimbo recebe a hora de agora, e não "desde".
  conferirAgora();
  guardado = entrarNaSincro(guardado, estado);
  guardarSincro();
  avisarOuvintes();
  await sincronizar();
}

export function sair() {
  geracao += 1;
  conferirAgora(); // a edição que ainda esperava a conferência ganha o carimbo antes de sair
  guardado = sairDaSincro(guardado);
  fase.erro = null;
  fase.detalhe = null;
  guardarSincro();
  guardarSessao(null);
  avisarOuvintes();
}

// ------------------------------------------------------------- gatilhos

export function iniciarSincronia() {
  // Primeira execução com a sincronia: guarda "desde", uma vez só (nucleo/sincronia-firebase.js).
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
