// Um Firebase de mentira para os testes de ponta a ponta: login, renovação e Firestore (o documento
// foco-sync) na memória da página, atrás do CapacitorHttp de mentira (via 'capacitor' ou 'objeto')
// ou do fetch (via 'fetch'). Dados só de demonstração.
//
// A configuração do Firebase entra sem gancho no código do app: o pedido de js/firebase-config.js
// é interceptado no contexto do navegador e respondido com um módulo de teste. Isso funciona porque
// o servidor de desenvolvimento não registra service worker (www/js/offline.js só registra no
// build publicado).
//
// Do lado do teste, window.firebase guarda o estado e os contadores:
//   arquivo (os campos do documento), chamadas [{ url, method, autorizacao, tipoDoCorpo }],
//   entradas, renovacoes, leituras, gravacoes, falhar ('tudo' | 'firestore' | null),
//   status401 (quantos pedidos ao Firestore ainda devolvem 401), status403, renovacao ('ok' |
//   'recusada' | 'erro'), lento (a leitura só termina com window.liberarLeitura()), segurarEntrada
//   (o login só termina com window.liberarEntrada()), status500 e desativado.

import { gunzipSync, gzipSync } from 'node:zlib';

export const EMAIL = 'pessoa@exemplo.test';
export const SENHA = 'senha-de-teste';
export const CHAVE_DE_API = 'chave-de-teste';
export const PROJETO = 'projeto-de-teste';
export const UID = 'uid-de-teste';

// Os campos do documento como o Foco Web os deixaria: o texto em gzip e base64.
export const camposDoSite = (texto, extras = {}) => ({
  conteudo: { bytesValue: gzipSync(Buffer.from(texto, 'utf8')).toString('base64') },
  codificacao: { stringValue: 'gzip' },
  gravadoEm: { integerValue: '1' },
  origem: { stringValue: 'site' },
  ...extras,
});

// O texto que está num documento (campos do Firestore) gravado pelo app.
export const textoDoDocumento = (campos) =>
  gunzipSync(Buffer.from(campos.conteudo.bytesValue, 'base64')).toString('utf8');

const CONFIG_DE_TESTE = `export const CONFIG_FIREBASE = Object.freeze({ chaveDeApi: '${CHAVE_DE_API}', projeto: '${PROJETO}' });\n`;

// Roda na página (addInitScript): instala o Firebase de mentira.
function instalarNaPagina(opcoes) {
  const fb = {
    arquivo: opcoes.arquivo,
    chamadas: [],
    entradas: 0,
    renovacoes: 0,
    leituras: 0,
    gravacoes: 0,
    emitidos: 0,
    tokenAtual: null,
    expiresIn: opcoes.expiresIn,
    falhar: null,
    status401: 0,
    status403: false,
    renovacao: 'ok',
    lento: opcoes.lento,
    desativado: false,
    segurarEntrada: false,
    status500: false,
  };
  window.firebase = fb;
  const usuarios = { 'pessoa@exemplo.test': { senha: 'senha-de-teste', uid: 'uid-de-teste' } };
  const json = (status, corpo) => ({ status, corpo: JSON.stringify(corpo) });
  const ler = (dados) => (typeof dados === 'string' ? JSON.parse(dados) : dados);
  const novoToken = () => {
    fb.emitidos += 1;
    fb.tokenAtual = `id-token-de-teste-${fb.emitidos}`;
    return fb.tokenAtual;
  };
  const caminho =
    '/v1/projects/projeto-de-teste/databases/(default)/documents/usuarios/uid-de-teste/arquivos/foco-sync';

  function responderEntrada(data) {
    fb.entradas += 1;
    const pedido = ler(data);
    const usuario = usuarios[pedido.email];
    if (!usuario) return json(400, { error: { code: 400, message: 'EMAIL_NOT_FOUND' } });
    if (usuario.senha !== pedido.password) {
      return json(400, { error: { code: 400, message: 'INVALID_PASSWORD' } });
    }
    if (fb.desativado) return json(400, { error: { code: 400, message: 'USER_DISABLED' } });
    const resposta = json(200, {
      idToken: novoToken(),
      refreshToken: 'refresh-de-teste-1',
      expiresIn: fb.expiresIn,
      localId: usuario.uid,
      email: pedido.email,
    });
    if (!fb.segurarEntrada) return resposta;
    return new Promise((pronto) => {
      window.liberarEntrada = () => pronto(resposta);
    });
  }

  function responderRenovacao(data) {
    fb.renovacoes += 1;
    const pedido = new URLSearchParams(data);
    if (fb.renovacao === 'recusada' || pedido.get('grant_type') !== 'refresh_token') {
      return json(400, { error: { code: 400, message: 'TOKEN_EXPIRED' } });
    }
    if (fb.renovacao === 'erro') return json(500, { error: { code: 500, message: 'INTERNAL' } });
    return json(200, {
      id_token: novoToken(),
      refresh_token: `refresh-de-teste-${fb.renovacoes + 1}`,
      expires_in: '3600',
      user_id: 'uid-de-teste',
    });
  }

  function responderFirestore(method, headers, data) {
    if (fb.status401 > 0) {
      fb.status401 -= 1;
      return json(401, { error: { code: 401, message: 'Request had invalid authentication credentials.' } });
    }
    if (headers.Authorization !== `Bearer ${fb.tokenAtual}`) return json(401, {});
    if (fb.status500) return json(500, {});
    if (fb.status403) {
      return json(403, { error: { code: 403, message: 'Missing or insufficient permissions.' } });
    }
    if (method === 'PATCH') {
      fb.gravacoes += 1;
      fb.corpoGravado = ler(data);
      fb.arquivo = fb.corpoGravado.fields;
      return json(200, { name: caminho });
    }
    fb.leituras += 1;
    if (!fb.arquivo) return json(404, { error: { code: 404, message: 'Document not found.' } });
    const resposta = json(200, { name: caminho, fields: fb.arquivo });
    if (!fb.lento) return resposta;
    return new Promise((pronto) => {
      window.liberarLeitura = () => pronto(resposta);
    });
  }

  function responder({ url, method = 'GET', headers = {}, data }) {
    const endereco = new URL(url);
    fb.chamadas.push({
      url,
      method,
      autorizacao: headers.Authorization ?? null,
      tipoDoCorpo: data === undefined ? 'nenhum' : typeof data,
    });
    if (fb.falhar === 'tudo') return Promise.reject(new Error('sem rede'));
    if (endereco.host === 'identitytoolkit.googleapis.com') return responderEntrada(data);
    if (endereco.host === 'securetoken.googleapis.com') return responderRenovacao(data);
    const ehODocumento =
      endereco.host === 'firestore.googleapis.com' && decodeURIComponent(endereco.pathname) === caminho;
    if (!ehODocumento || fb.falhar === 'firestore') return Promise.reject(new Error('sem rede'));
    return responderFirestore(method, headers, data);
  }

  const ehFirebase = (url) =>
    /^https:\/\/(identitytoolkit|securetoken|firestore)\.googleapis\.com\//.test(String(url));

  if (opcoes.via === 'fetch') {
    const original = window.fetch.bind(window);
    window.fetch = async (url, inicio = {}) => {
      if (!ehFirebase(url)) return original(url, inicio);
      const resposta = await responder({
        url: String(url),
        method: inicio.method,
        headers: inicio.headers,
        data: inicio.body,
      });
      return new Response(resposta.corpo, { status: resposta.status });
    };
  } else {
    window.Capacitor ??= {};
    window.Capacitor.Plugins ??= {};
    window.Capacitor.Plugins.CapacitorHttp = {
      request: async (pedido) => {
        if (!ehFirebase(pedido.url)) throw new Error('sem rede');
        const resposta = await responder(pedido);
        return {
          status: resposta.status,
          data: opcoes.via === 'objeto' ? JSON.parse(resposta.corpo) : resposta.corpo,
        };
      },
    };
  }

  if (opcoes.semCompressao) {
    delete window.CompressionStream;
    delete window.DecompressionStream;
  }
  if (opcoes.compressaoInflada) {
    // O "gzip" sai com 1,1 MB a mais: o conteúdo comprimido passa do limite do contrato.
    window.CompressionStream = class {
      constructor() {
        const fluxo = new TransformStream({
          flush: (saida) => saida.enqueue(new Uint8Array(1_100_000)),
        });
        this.readable = fluxo.readable;
        this.writable = fluxo.writable;
      }
    };
  }
}

// Instala o Firebase de mentira no contexto (vale para as páginas abertas a seguir e para o
// reload). opcoes:
//   arquivo: os campos do documento já existentes no Firestore (padrão: nenhum);
//   via: 'capacitor' (padrão), 'objeto' (a ponte devolve o corpo já como objeto) ou 'fetch';
//   expiresIn: o expiresIn do login, em segundos como texto (padrão '3600');
//   lento: a leitura do documento só termina com window.liberarLeitura();
//   semConfig: não troca a configuração (a vazia de produção fica);
//   semCompressao e compressaoInflada: veja instalarNaPagina.
export async function instalarFirebase(contexto, opcoes = {}) {
  const completas = {
    arquivo: null,
    via: 'capacitor',
    expiresIn: '3600',
    lento: false,
    semCompressao: false,
    compressaoInflada: false,
    ...opcoes,
  };
  if (!opcoes.semConfig) {
    await contexto.route('**/js/firebase-config.js', (rota) =>
      rota.fulfill({ contentType: 'text/javascript', body: CONFIG_DE_TESTE }),
    );
  }
  await contexto.addInitScript(instalarNaPagina, completas);
}
