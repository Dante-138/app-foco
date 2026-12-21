// Firebase por REST (Identity Toolkit e Firestore): a parte sem rede, sem relógio e sem armazenamento.
// Monta os pedidos, lê as respostas e traduz os erros do contrato da sincronia. Quem faz o pedido,
// comprime o texto (CompressionStream) e guarda a sessão é www/js/sincronia-firebase.js.
// O que vem da rede é desconfiado: nada aqui lança; a resposta ilegível vira um resultado com tipo.
//
// Pedido: { url, method, headers, corpo }. O corpo é um objeto (JSON) ou um texto (formulário);
// quem envia passa o objeto como está ao CapacitorHttp e como JSON ao fetch.
// Resposta lida: { status, corpo }, com o corpo em texto ou já como objeto (a ponte do Android
// às vezes devolve o JSON pronto).
// Sessão: { uid, email, refreshToken, idToken, vence } (vence em milissegundos). Sem a senha.

import { ERRO } from './sincronia-firebase.js';

export const NOME_DO_DOCUMENTO = 'foco-sync';
export const CODIFICACAO = 'gzip';
export const ORIGEM = 'app';
// Limite do contrato para o conteúdo comprimido (os bytes do gzip, antes do base64).
export const LIMITE_DE_BYTES = 1_000_000;
// O idToken só vale se ainda falta mais que isto para vencer.
export const FOLGA_DO_TOKEN_MS = 60_000;

const ehObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);
const textoNaoVazio = (valor) => typeof valor === 'string' && valor !== '';

// O corpo de uma resposta como objeto, ou null se não for JSON de objeto.
export function corpoComoObjeto(corpo) {
  try {
    const lido = typeof corpo === 'string' ? JSON.parse(corpo) : corpo;
    return ehObjeto(lido) ? lido : null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- configuração

// A configuração vale quando a chave de API e o projeto estão preenchidos.
export const configurado = (config) =>
  ehObjeto(config) && textoNaoVazio(config.chaveDeApi) && textoNaoVazio(config.projeto);

// ------------------------------------------------------------- pedidos

const CHAVE_DA_URL = (chave) => `?key=${encodeURIComponent(chave)}`;

export const urlDeEntrada = (config) =>
  `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword${CHAVE_DA_URL(config.chaveDeApi)}`;

export const urlDeRenovacao = (config) =>
  `https://securetoken.googleapis.com/v1/token${CHAVE_DA_URL(config.chaveDeApi)}`;

export const urlDoDocumento = (config, uid) =>
  `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projeto)}/databases/(default)/documents/usuarios/${encodeURIComponent(uid)}/arquivos/${encodeURIComponent(NOME_DO_DOCUMENTO)}`;

export const pedidoDeEntrada = (config, email, senha) => ({
  url: urlDeEntrada(config),
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  corpo: { email, password: senha, returnSecureToken: true },
});

export const pedidoDeRenovacao = (config, refreshToken) => ({
  url: urlDeRenovacao(config),
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  corpo: `grant_type=refresh_token&refresh_token=${encodeURIComponent(refreshToken)}`,
});

const autorizacao = (sessao) => ({ Authorization: `Bearer ${sessao.idToken}` });

export const pedidoDeLeitura = (config, sessao) => ({
  url: urlDoDocumento(config, sessao.uid),
  method: 'GET',
  headers: autorizacao(sessao),
});

// bytes: o gzip do texto de paraArquivo. integerValue do Firestore é texto no JSON.
export const pedidoDeGravacao = (config, sessao, bytes, agora) => ({
  url: urlDoDocumento(config, sessao.uid),
  method: 'PATCH',
  headers: { ...autorizacao(sessao), 'Content-Type': 'application/json' },
  corpo: {
    fields: {
      conteudo: { bytesValue: paraBase64(bytes) },
      codificacao: { stringValue: CODIFICACAO },
      gravadoEm: { integerValue: String(agora) },
      origem: { stringValue: ORIGEM },
    },
  },
});

// O conteúdo comprimido cabe no limite do contrato? (bytes: o gzip, antes do base64.)
export const cabeNoLimite = (bytes) => bytes.length <= LIMITE_DE_BYTES;

// ------------------------------------------------------------- base64 (padrão, com + / e =)

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const VALOR_DO_CARACTERE = { ...Object.fromEntries([...ALFABETO].map((letra, i) => [letra, i])), '=': 0 };
const FORMA_DO_BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

// Sem String.fromCharCode(...bytes) nem btoa: a entrada pode ter centenas de KB.
export function paraBase64(bytes) {
  let saida = '';
  const inteiros = bytes.length - (bytes.length % 3);
  for (let i = 0; i < inteiros; i += 3) {
    const bloco = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    saida += ALFABETO[bloco >> 18] + ALFABETO[(bloco >> 12) & 63] + ALFABETO[(bloco >> 6) & 63];
    saida += ALFABETO[bloco & 63];
  }
  if (bytes.length - inteiros === 1) {
    const bloco = bytes[inteiros] << 16;
    saida += `${ALFABETO[bloco >> 18]}${ALFABETO[(bloco >> 12) & 63]}==`;
  }
  if (bytes.length - inteiros === 2) {
    const bloco = (bytes[inteiros] << 16) | (bytes[inteiros + 1] << 8);
    saida += `${ALFABETO[bloco >> 18]}${ALFABETO[(bloco >> 12) & 63]}${ALFABETO[(bloco >> 6) & 63]}=`;
  }
  return saida;
}

// Os bytes do texto em base64 padrão, ou null se o texto não for base64 válido.
export function deBase64(texto) {
  if (typeof texto !== 'string' || texto.length % 4 !== 0 || !FORMA_DO_BASE64.test(texto)) return null;
  const saida = [];
  for (let i = 0; i < texto.length; i += 4) {
    const bloco =
      (VALOR_DO_CARACTERE[texto[i]] << 18) |
      (VALOR_DO_CARACTERE[texto[i + 1]] << 12) |
      (VALOR_DO_CARACTERE[texto[i + 2]] << 6) |
      VALOR_DO_CARACTERE[texto[i + 3]];
    saida.push(bloco >> 16);
    // O "=" do fim diz que o último ou os dois últimos bytes do bloco não existem.
    if (texto[i + 2] !== '=') saida.push((bloco >> 8) & 255);
    if (texto[i + 3] !== '=') saida.push(bloco & 255);
  }
  return Uint8Array.from(saida);
}

// ------------------------------------------------------------- sessão

// Monta a sessão a partir do que o Firebase devolveu, ou null se faltar algo. expiresIn: texto em
// segundos. A hora de vencer sai de "agora" (quem chama).
function montarSessao({ uid, email, refreshToken, idToken, expiresIn }, agora) {
  const segundos = typeof expiresIn === 'string' ? Number(expiresIn) : Number.NaN;
  const completo = [uid, email, refreshToken, idToken].every(textoNaoVazio);
  if (!completo || !Number.isFinite(segundos) || segundos <= 0) return null;
  return { uid, email, refreshToken, idToken, vence: agora + segundos * 1000 };
}

export const sessaoValida = (sessao, agora) => sessao.vence > agora + FOLGA_DO_TOKEN_MS;

// O texto que fica guardado no aparelho: só estes campos, nunca a senha.
export const textoDaSessao = (sessao) =>
  JSON.stringify({
    uid: sessao.uid,
    email: sessao.email,
    refreshToken: sessao.refreshToken,
    idToken: sessao.idToken,
    vence: sessao.vence,
  });

// A sessão guardada, ou null (texto ilegível, de tipo errado ou incompleto vale como "sem sessão").
export function lerSessao(texto) {
  try {
    const dados = JSON.parse(texto);
    if (!ehObjeto(dados)) return null;
    const { uid, email, refreshToken, idToken, vence } = dados;
    const completo = [uid, email, refreshToken, idToken].every(textoNaoVazio);
    if (!completo || !Number.isFinite(vence)) return null;
    return { uid, email, refreshToken, idToken, vence };
  } catch {
    return null;
  }
}

// ------------------------------------------------------------- respostas

const falha = (erro, status) => ({ ok: false, erro, status });

// O prefixo do código do Firebase ("CODIGO : texto" também vale) para o erro do contrato.
const ERRO_DA_ENTRADA = {
  EMAIL_NOT_FOUND: ERRO.CREDENCIAIS,
  INVALID_PASSWORD: ERRO.CREDENCIAIS,
  INVALID_LOGIN_CREDENTIALS: ERRO.CREDENCIAIS,
  INVALID_EMAIL: ERRO.CREDENCIAIS,
  USER_DISABLED: ERRO.DESATIVADA,
  TOO_MANY_ATTEMPTS_TRY_LATER: ERRO.TENTATIVAS,
};

// Estes códigos, ou qualquer 400, acabam com a sessão na renovação.
const FIM_DA_SESSAO = ['TOKEN_EXPIRED', 'USER_DISABLED', 'USER_NOT_FOUND', 'INVALID_REFRESH_TOKEN'];

// O código de erro do corpo ({"error": {"message": "CODIGO"}}); qualquer coisa fora disso não
// começa com código nenhum.
const codigoDoErro = (corpo) => corpoComoObjeto(corpo)?.error?.message;
const comecaCom = (codigo, prefixo) => typeof codigo === 'string' && codigo.startsWith(prefixo);

// Entrar: { ok: true, sessao } ou { ok: false, erro, status }. emailDigitado vale se a resposta
// não trouxer o e-mail.
export function lerEntrada(resposta, agora, emailDigitado) {
  const { status } = resposta;
  if (status === 200) {
    const corpo = corpoComoObjeto(resposta.corpo);
    const sessao = montarSessao(
      {
        uid: corpo?.localId,
        email: textoNaoVazio(corpo?.email) ? corpo.email : emailDigitado,
        refreshToken: corpo?.refreshToken,
        idToken: corpo?.idToken,
        expiresIn: corpo?.expiresIn,
      },
      agora,
    );
    return sessao ? { ok: true, sessao } : falha(ERRO.STATUS, status);
  }
  const codigo = codigoDoErro(resposta.corpo);
  const achado = Object.entries(ERRO_DA_ENTRADA).find(([prefixo]) => comecaCom(codigo, prefixo));
  return falha(achado ? achado[1] : ERRO.STATUS, status);
}

// Renovar: { ok: true, sessao } (o e-mail é o da sessão anterior) ou { ok: false, erro, status }.
// ERRO.EXPIRADA: a sessão acabou. Qualquer outro erro não derruba a sessão.
export function lerRenovacao(resposta, agora, anterior) {
  const { status } = resposta;
  if (status === 200) {
    const corpo = corpoComoObjeto(resposta.corpo);
    const sessao = montarSessao(
      {
        uid: corpo?.user_id,
        email: anterior.email,
        refreshToken: corpo?.refresh_token,
        idToken: corpo?.id_token,
        expiresIn: corpo?.expires_in,
      },
      agora,
    );
    return sessao ? { ok: true, sessao } : falha(ERRO.STATUS, status);
  }
  const codigo = codigoDoErro(resposta.corpo);
  const acabou = status === 400 || FIM_DA_SESSAO.some((prefixo) => comecaCom(codigo, prefixo));
  return falha(acabou ? ERRO.EXPIRADA : ERRO.STATUS, status);
}

// O status de um pedido ao Firestore: { ok: true } ou { ok: false, erro, status }. O 401 vira
// ERRO.TOKEN, que o serviço trata renovando o token uma vez.
export function lerStatus(status) {
  if (status >= 200 && status <= 299) return { ok: true };
  if (status === 401) return falha(ERRO.TOKEN, status);
  if (status === 403) return falha(ERRO.RECUSADO, status);
  return falha(ERRO.STATUS, status);
}

// Ler o documento: { ok: true, existe: false } (404), { ok: true, existe: true, bytes } (o gzip) ou
// { ok: false, erro, status }. Sem conteúdo em bytesValue, com outra codificação ou com base64
// inválido é arquivo estragado (ERRO.ARQUIVO). Se o gzip abre, quem decide é o serviço.
export function lerDocumento(resposta) {
  if (resposta.status === 404) return { ok: true, existe: false };
  const estado = lerStatus(resposta.status);
  if (!estado.ok) return estado;
  const campos = corpoComoObjeto(resposta.corpo)?.fields;
  const bytes =
    campos?.codificacao?.stringValue === CODIFICACAO ? deBase64(campos.conteudo?.bytesValue) : null;
  return bytes === null ? falha(ERRO.ARQUIVO, resposta.status) : { ok: true, existe: true, bytes };
}
