import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ERRO } from '../../www/js/nucleo/sincronia-firebase.js';
import {
  CODIFICACAO,
  FOLGA_DO_TOKEN_MS,
  LIMITE_DE_BYTES,
  NOME_DO_DOCUMENTO,
  ORIGEM,
  cabeNoLimite,
  configurado,
  corpoComoObjeto,
  deBase64,
  lerDocumento,
  lerEntrada,
  lerRenovacao,
  lerSessao,
  lerStatus,
  paraBase64,
  pedidoDeEntrada,
  pedidoDeGravacao,
  pedidoDeLeitura,
  pedidoDeRenovacao,
  sessaoValida,
  textoDaSessao,
  urlDeEntrada,
  urlDeRenovacao,
  urlDoDocumento,
} from '../../www/js/nucleo/firebase.js';

const CONFIG = { chaveDeApi: 'chave-de-teste', projeto: 'projeto-de-teste' };
const SESSAO = {
  uid: 'uid-de-teste',
  email: 'pessoa@exemplo.test',
  refreshToken: 'refresh-de-teste',
  idToken: 'id-de-teste',
  vence: 1_000_000,
};
const AGORA = 5_000;

test('constantes do contrato', () => {
  assert.equal(NOME_DO_DOCUMENTO, 'foco-sync');
  assert.equal(CODIFICACAO, 'gzip');
  assert.equal(ORIGEM, 'app');
  assert.equal(LIMITE_DE_BYTES, 1_000_000);
  assert.equal(FOLGA_DO_TOKEN_MS, 60_000);
});

test('configuração: só vale com a chave de API e o projeto preenchidos', () => {
  assert.equal(configurado(CONFIG), true);
  assert.equal(configurado({ chaveDeApi: '', projeto: 'p' }), false);
  assert.equal(configurado({ chaveDeApi: 'c', projeto: '' }), false);
  assert.equal(configurado({ chaveDeApi: 'c' }), false);
  assert.equal(configurado({ projeto: 'p' }), false);
  assert.equal(configurado({ chaveDeApi: 1, projeto: 'p' }), false);
  assert.equal(configurado({ chaveDeApi: 'c', projeto: 2 }), false);
  for (const ruim of [null, undefined, 'texto', 7, [], [CONFIG]]) assert.equal(configurado(ruim), false);
});

test('corpo da resposta: texto JSON ou objeto pronto viram objeto; o resto vira null', () => {
  assert.deepEqual(corpoComoObjeto('{"a":1}'), { a: 1 });
  const pronto = { a: 1 };
  assert.equal(corpoComoObjeto(pronto), pronto);
  for (const ruim of ['não é json', '', '[]', '7', 'null', '"x"', null, undefined, 7, [], true]) {
    assert.equal(corpoComoObjeto(ruim), null, String(ruim));
  }
});

test('endereços do contrato, com cada parte variável codificada', () => {
  assert.equal(
    urlDeEntrada(CONFIG),
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=chave-de-teste',
  );
  assert.equal(urlDeRenovacao(CONFIG), 'https://securetoken.googleapis.com/v1/token?key=chave-de-teste');
  assert.equal(
    urlDoDocumento(CONFIG, 'uid-de-teste'),
    'https://firestore.googleapis.com/v1/projects/projeto-de-teste/databases/(default)/documents/usuarios/uid-de-teste/arquivos/foco-sync',
  );
  assert.equal(
    urlDeEntrada({ chaveDeApi: 'a&b=c' }),
    'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=a%26b%3Dc',
  );
  assert.equal(
    urlDeRenovacao({ chaveDeApi: 'a b' }),
    'https://securetoken.googleapis.com/v1/token?key=a%20b',
  );
  assert.equal(
    urlDoDocumento({ projeto: 'p/1' }, 'u/2'),
    'https://firestore.googleapis.com/v1/projects/p%2F1/databases/(default)/documents/usuarios/u%2F2/arquivos/foco-sync',
  );
});

test('pedido de entrada: JSON com e-mail, senha e returnSecureToken', () => {
  assert.deepEqual(pedidoDeEntrada(CONFIG, 'pessoa@exemplo.test', 'senha-de-teste'), {
    url: urlDeEntrada(CONFIG),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    corpo: { email: 'pessoa@exemplo.test', password: 'senha-de-teste', returnSecureToken: true },
  });
});

test('pedido de renovação: formulário com o refreshToken codificado', () => {
  assert.deepEqual(pedidoDeRenovacao(CONFIG, 'a+b/c=d'), {
    url: urlDeRenovacao(CONFIG),
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    corpo: 'grant_type=refresh_token&refresh_token=a%2Bb%2Fc%3Dd',
  });
});

test('pedido de leitura: GET com o idToken, sem corpo', () => {
  assert.deepEqual(pedidoDeLeitura(CONFIG, SESSAO), {
    url: urlDoDocumento(CONFIG, 'uid-de-teste'),
    method: 'GET',
    headers: { Authorization: 'Bearer id-de-teste' },
  });
});

test('pedido de gravação: PATCH com o gzip em base64, a codificação, a hora como texto e a origem', () => {
  const pedido = pedidoDeGravacao(CONFIG, SESSAO, new Uint8Array([1, 2, 3, 4]), 1_765_000_000_000);
  assert.deepEqual(pedido, {
    url: urlDoDocumento(CONFIG, 'uid-de-teste'),
    method: 'PATCH',
    headers: { Authorization: 'Bearer id-de-teste', 'Content-Type': 'application/json' },
    corpo: {
      fields: {
        conteudo: { bytesValue: 'AQIDBA==' },
        codificacao: { stringValue: 'gzip' },
        gravadoEm: { integerValue: '1765000000000' },
        origem: { stringValue: 'app' },
      },
    },
  });
  assert.equal(typeof pedido.corpo.fields.gravadoEm.integerValue, 'string');
});

test('limite: até 1 000 000 bytes comprimidos cabem, um a mais não', () => {
  assert.equal(cabeNoLimite({ length: 0 }), true);
  assert.equal(cabeNoLimite({ length: 999_999 }), true);
  assert.equal(cabeNoLimite({ length: 1_000_000 }), true);
  assert.equal(cabeNoLimite({ length: 1_000_001 }), false);
});

// ------------------------------------------------------------- base64

// Bytes sem padrão visível, de qualquer tamanho, sempre os mesmos.
function bytesDe(tamanho, semente = 7) {
  const bytes = new Uint8Array(tamanho);
  let x = semente;
  for (let i = 0; i < tamanho; i += 1) {
    x = (x * 1_103_515_245 + 12_345) % 2_147_483_648;
    bytes[i] = (x >> 8) % 256;
  }
  return bytes;
}

test('base64: igual ao padrão para todos os tamanhos pequenos, nos dois sentidos', () => {
  for (let tamanho = 0; tamanho <= 40; tamanho += 1) {
    const bytes = bytesDe(tamanho, tamanho + 1);
    const esperado = Buffer.from(bytes).toString('base64');
    assert.equal(paraBase64(bytes), esperado, `ida ${tamanho}`);
    assert.deepEqual(deBase64(esperado), bytes, `volta ${tamanho}`);
  }
});

test('base64: todos os 256 valores de byte e o alfabeto inteiro (+ e /)', () => {
  const todos = Uint8Array.from({ length: 256 }, (_, i) => i);
  const texto = Buffer.from(todos).toString('base64');
  assert.ok(texto.includes('+') && texto.includes('/'));
  assert.equal(paraBase64(todos), texto);
  assert.deepEqual(deBase64(texto), todos);
  assert.deepEqual(deBase64('+/+/'), new Uint8Array([251, 255, 191]));
  assert.equal(paraBase64(new Uint8Array([251, 255, 191])), '+/+/');
});

test('base64: entrada grande (3 MB) não estoura e volta igual', () => {
  const bytes = bytesDe(3_000_001);
  const texto = paraBase64(bytes);
  assert.equal(texto.length, 4_000_004);
  assert.equal(texto, Buffer.from(bytes).toString('base64'));
  assert.ok(Buffer.compare(Buffer.from(deBase64(texto)), Buffer.from(bytes)) === 0);
});

test('base64: texto que não é base64 padrão vale como null', () => {
  const ruins = [
    'A', // tamanho
    'AB',
    'ABC',
    'ABCDE',
    'A===', // padding demais
    'AA=A', // igual no meio
    'AA==AAAA',
    '=AAA',
    'AB-_', // alfabeto da URL
    'AB C',
    'AB\nC',
    '!AAA',
    'AAA!',
    'ÁAAA',
    'AAAA ',
    ' AAAA',
  ];
  for (const texto of ruins) assert.equal(deBase64(texto), null, JSON.stringify(texto));
  for (const nao of [null, undefined, 12, {}, [], new Uint8Array(4)]) assert.equal(deBase64(nao), null);
  assert.deepEqual(deBase64(''), new Uint8Array(0));
});

// ------------------------------------------------------------- sessão

test('sessão válida: só se falta mais de 60 s para vencer', () => {
  const sessao = { ...SESSAO, vence: 100_000 };
  assert.equal(sessaoValida(sessao, 39_999), true);
  assert.equal(sessaoValida(sessao, 40_000), false);
  assert.equal(sessaoValida(sessao, 40_001), false);
  assert.equal(sessaoValida(sessao, 500_000), false);
});

test('sessão guardada: ida e volta, só com os campos do contrato (nunca a senha)', () => {
  const texto = textoDaSessao({ ...SESSAO, password: 'senha-de-teste', senha: 'senha-de-teste', extra: 1 });
  assert.deepEqual(JSON.parse(texto), SESSAO);
  assert.ok(!texto.includes('senha'));
  assert.deepEqual(lerSessao(texto), SESSAO);
  assert.deepEqual(lerSessao(JSON.stringify({ ...SESSAO, extra: 1, password: 'x' })), SESSAO);
  assert.deepEqual(lerSessao(JSON.stringify({ ...SESSAO, vence: 0 })), { ...SESSAO, vence: 0 });
  assert.deepEqual(lerSessao(JSON.stringify({ ...SESSAO, vence: -5 })), { ...SESSAO, vence: -5 });
});

test('sessão guardada: ilegível, de tipo errado ou incompleta vale como "sem sessão"', () => {
  for (const ruim of [null, undefined, '', 'não é json', 'null', '[]', '"x"', '7', 'true', '{}']) {
    assert.equal(lerSessao(ruim), null, String(ruim));
  }
  for (const campo of ['uid', 'email', 'refreshToken', 'idToken', 'vence']) {
    const sem = { ...SESSAO };
    delete sem[campo];
    assert.equal(lerSessao(JSON.stringify(sem)), null, `sem ${campo}`);
  }
  for (const campo of ['uid', 'email', 'refreshToken', 'idToken']) {
    for (const valor of ['', 3, null, true, [], {}]) {
      assert.equal(lerSessao(JSON.stringify({ ...SESSAO, [campo]: valor })), null, `${campo}=${valor}`);
    }
  }
  for (const valor of ['9', null, true, [], {}]) {
    assert.equal(lerSessao(JSON.stringify({ ...SESSAO, vence: valor })), null, `vence=${valor}`);
  }
  // Número que o JSON não representa (1e999 vira Infinity ao ler).
  assert.equal(lerSessao('{"uid":"u","email":"e","refreshToken":"r","idToken":"i","vence":1e999}'), null);
});

// ------------------------------------------------------------- entrar

const RESPOSTA_DE_ENTRADA = {
  idToken: 'id-novo',
  refreshToken: 'refresh-novo',
  expiresIn: '3600',
  localId: 'uid-de-teste',
  email: 'pessoa@exemplo.test',
};

test('entrar: 200 completo vira a sessão, com a hora de vencer calculada', () => {
  const esperado = {
    uid: 'uid-de-teste',
    email: 'pessoa@exemplo.test',
    refreshToken: 'refresh-novo',
    idToken: 'id-novo',
    vence: AGORA + 3_600_000,
  };
  const texto = JSON.stringify(RESPOSTA_DE_ENTRADA);
  assert.deepEqual(lerEntrada({ status: 200, corpo: texto }, AGORA, 'outra@exemplo.test'), {
    ok: true,
    sessao: esperado,
  });
  // A ponte do Android pode entregar o corpo já como objeto.
  assert.deepEqual(lerEntrada({ status: 200, corpo: RESPOSTA_DE_ENTRADA }, AGORA, 'x'), {
    ok: true,
    sessao: esperado,
  });
});

test('entrar: sem e-mail na resposta vale o digitado; sem nada utilizável é "respondeu 200"', () => {
  const semEmail = { ...RESPOSTA_DE_ENTRADA };
  delete semEmail.email;
  const lido = lerEntrada({ status: 200, corpo: semEmail }, AGORA, 'digitado@exemplo.test');
  assert.equal(lido.sessao.email, 'digitado@exemplo.test');
  assert.equal(
    lerEntrada({ status: 200, corpo: { ...semEmail, email: '' } }, AGORA, 'd@exemplo.test').sessao.email,
    'd@exemplo.test',
  );
  const quebrado = { ok: false, erro: ERRO.STATUS, status: 200 };
  for (const campo of ['idToken', 'refreshToken', 'expiresIn', 'localId']) {
    const sem = { ...RESPOSTA_DE_ENTRADA };
    delete sem[campo];
    assert.deepEqual(lerEntrada({ status: 200, corpo: sem }, AGORA, 'x@exemplo.test'), quebrado, campo);
    assert.deepEqual(
      lerEntrada({ status: 200, corpo: { ...sem, [campo]: '' } }, AGORA, 'x@exemplo.test'),
      quebrado,
      `${campo} vazio`,
    );
  }
  for (const expiresIn of ['0', '-5', 'abc', '', 3600, null, 'Infinity']) {
    const corpo = { ...RESPOSTA_DE_ENTRADA, expiresIn };
    assert.deepEqual(lerEntrada({ status: 200, corpo }, AGORA, 'x'), quebrado, String(expiresIn));
  }
  for (const corpo of ['não é json', '', null, undefined, '[]', '7', []]) {
    assert.deepEqual(lerEntrada({ status: 200, corpo }, AGORA, 'x'), quebrado, String(corpo));
  }
});

test('entrar: cada código do contrato vira o erro certo, com ou sem sufixo', () => {
  const erroDe = (codigo, status = 400) =>
    lerEntrada({ status, corpo: JSON.stringify({ error: { code: status, message: codigo } }) }, AGORA, 'x');
  const credenciais = [
    'EMAIL_NOT_FOUND',
    'INVALID_PASSWORD',
    'INVALID_LOGIN_CREDENTIALS',
    'INVALID_EMAIL',
    'INVALID_PASSWORD : a senha não confere',
  ];
  for (const codigo of credenciais) {
    assert.deepEqual(erroDe(codigo), { ok: false, erro: ERRO.CREDENCIAIS, status: 400 }, codigo);
  }
  assert.deepEqual(erroDe('USER_DISABLED'), { ok: false, erro: ERRO.DESATIVADA, status: 400 });
  assert.deepEqual(erroDe('USER_DISABLED : off'), { ok: false, erro: ERRO.DESATIVADA, status: 400 });
  assert.deepEqual(erroDe('TOO_MANY_ATTEMPTS_TRY_LATER'), { ok: false, erro: ERRO.TENTATIVAS, status: 400 });
  assert.deepEqual(erroDe('TOO_MANY_ATTEMPTS_TRY_LATER : x', 429), {
    ok: false,
    erro: ERRO.TENTATIVAS,
    status: 429,
  });
  // Outro código, ou resposta ilegível: "o Firebase respondeu <status>".
  assert.deepEqual(erroDe('OPERATION_NOT_ALLOWED'), { ok: false, erro: ERRO.STATUS, status: 400 });
  assert.deepEqual(erroDe('', 500), { ok: false, erro: ERRO.STATUS, status: 500 });
  // O código compara pelo começo: no meio do texto não vale.
  assert.equal(erroDe('X INVALID_PASSWORD').erro, ERRO.STATUS);
  const ilegiveis = [
    'não é json',
    '',
    null,
    undefined,
    '{}',
    '{"error":"INVALID_PASSWORD"}',
    '{"error":{"message":7}}',
  ];
  for (const corpo of ilegiveis) {
    assert.deepEqual(lerEntrada({ status: 502, corpo }, AGORA, 'x'), {
      ok: false,
      erro: ERRO.STATUS,
      status: 502,
    });
  }
  // O corpo também pode vir como objeto.
  const objeto = { error: { message: 'EMAIL_NOT_FOUND' } };
  assert.equal(lerEntrada({ status: 400, corpo: objeto }, AGORA, 'x').erro, ERRO.CREDENCIAIS);
});

// ------------------------------------------------------------- renovar

const RESPOSTA_DE_RENOVACAO = {
  id_token: 'id-renovado',
  refresh_token: 'refresh-renovado',
  expires_in: '1800',
  user_id: 'uid-renovado',
};

test('renovar: 200 completo troca os tokens e a validade e guarda o e-mail da sessão anterior', () => {
  const esperado = {
    uid: 'uid-renovado',
    email: 'pessoa@exemplo.test',
    refreshToken: 'refresh-renovado',
    idToken: 'id-renovado',
    vence: AGORA + 1_800_000,
  };
  assert.deepEqual(
    lerRenovacao({ status: 200, corpo: JSON.stringify(RESPOSTA_DE_RENOVACAO) }, AGORA, SESSAO),
    {
      ok: true,
      sessao: esperado,
    },
  );
  assert.deepEqual(lerRenovacao({ status: 200, corpo: RESPOSTA_DE_RENOVACAO }, AGORA, SESSAO), {
    ok: true,
    sessao: esperado,
  });
});

test('renovar: 200 incompleto ou ilegível é "respondeu 200" e não derruba a sessão', () => {
  const quebrado = { ok: false, erro: ERRO.STATUS, status: 200 };
  for (const campo of ['id_token', 'refresh_token', 'expires_in', 'user_id']) {
    const sem = { ...RESPOSTA_DE_RENOVACAO };
    delete sem[campo];
    assert.deepEqual(lerRenovacao({ status: 200, corpo: sem }, AGORA, SESSAO), quebrado, campo);
  }
  for (const corpo of ['não é json', '', null, '[]']) {
    assert.deepEqual(lerRenovacao({ status: 200, corpo }, AGORA, SESSAO), quebrado, String(corpo));
  }
});

test('renovar: qualquer 400 e os códigos do contrato acabam com a sessão; o resto não', () => {
  const com = (status, codigo) =>
    lerRenovacao({ status, corpo: JSON.stringify({ error: { message: codigo } }) }, AGORA, SESSAO);
  const expirada = (status) => ({ ok: false, erro: ERRO.EXPIRADA, status });
  assert.deepEqual(com(400, 'QUALQUER_COISA'), expirada(400));
  assert.deepEqual(lerRenovacao({ status: 400, corpo: 'não é json' }, AGORA, SESSAO), expirada(400));
  for (const codigo of ['TOKEN_EXPIRED', 'USER_DISABLED', 'USER_NOT_FOUND', 'INVALID_REFRESH_TOKEN']) {
    assert.deepEqual(com(400, codigo), expirada(400), codigo);
    assert.deepEqual(com(401, codigo), expirada(401), `${codigo} em 401`);
    assert.deepEqual(com(401, `${codigo} : texto`), expirada(401), `${codigo} com sufixo em 401`);
    assert.deepEqual(com(400, `${codigo} : texto`), expirada(400), `${codigo} com sufixo`);
  }
  assert.deepEqual(com(500, 'INTERNAL'), { ok: false, erro: ERRO.STATUS, status: 500 });
  assert.deepEqual(lerRenovacao({ status: 503, corpo: '' }, AGORA, SESSAO), {
    ok: false,
    erro: ERRO.STATUS,
    status: 503,
  });
  assert.deepEqual(com(401, 'OUTRO'), { ok: false, erro: ERRO.STATUS, status: 401 });
});

// ------------------------------------------------------------- Firestore

test('status do Firestore: 2xx passa, 401 pede renovar, 403 é acesso recusado, o resto cita o número', () => {
  for (const status of [200, 201, 204, 299])
    assert.deepEqual(lerStatus(status), { ok: true }, String(status));
  assert.deepEqual(lerStatus(401), { ok: false, erro: ERRO.TOKEN, status: 401 });
  assert.deepEqual(lerStatus(403), { ok: false, erro: ERRO.RECUSADO, status: 403 });
  for (const status of [199, 300, 400, 404, 429, 500]) {
    assert.deepEqual(lerStatus(status), { ok: false, erro: ERRO.STATUS, status }, String(status));
  }
});

const documento = (campos) => JSON.stringify({ fields: campos });
const CAMPOS_BONS = { conteudo: { bytesValue: 'AQIDBA==' }, codificacao: { stringValue: 'gzip' } };

test('ler o documento: 404 é "ainda não existe"; 200 bom devolve os bytes do gzip', () => {
  assert.deepEqual(lerDocumento({ status: 404, corpo: '{"error":{}}' }), { ok: true, existe: false });
  const lido = lerDocumento({ status: 200, corpo: documento(CAMPOS_BONS) });
  assert.deepEqual(lido, { ok: true, existe: true, bytes: new Uint8Array([1, 2, 3, 4]) });
  // Objeto pronto, e campos extras (gravadoEm, origem) são ignorados.
  const extras = { ...CAMPOS_BONS, gravadoEm: { integerValue: '5' }, origem: { stringValue: 'site' } };
  assert.deepEqual(lerDocumento({ status: 200, corpo: { fields: extras } }), lido);
  assert.deepEqual(
    lerDocumento({ status: 200, corpo: documento({ ...CAMPOS_BONS, conteudo: { bytesValue: '' } }) }),
    {
      ok: true,
      existe: true,
      bytes: new Uint8Array(0),
    },
  );
});

test('ler o documento: sem conteúdo, outra codificação ou base64 inválido é arquivo estragado', () => {
  const estragado = { ok: false, erro: ERRO.ARQUIVO, status: 200 };
  const lidos = [
    documento({ ...CAMPOS_BONS, codificacao: { stringValue: 'identity' } }),
    documento({ ...CAMPOS_BONS, codificacao: { stringValue: 'GZIP' } }),
    documento({ ...CAMPOS_BONS, codificacao: { stringValue: 7 } }),
    documento({ conteudo: CAMPOS_BONS.conteudo }),
    documento({ ...CAMPOS_BONS, codificacao: 'gzip' }),
    documento({ codificacao: CAMPOS_BONS.codificacao }),
    documento({ ...CAMPOS_BONS, conteudo: { stringValue: 'AQIDBA==' } }),
    documento({ ...CAMPOS_BONS, conteudo: { bytesValue: 7 } }),
    documento({ ...CAMPOS_BONS, conteudo: { bytesValue: 'não é base64!' } }),
    documento({ ...CAMPOS_BONS, conteudo: 'AQIDBA==' }),
    documento(null),
    documento('texto'),
    '{}',
    '[]',
    'não é json',
    '',
    null,
    undefined,
  ];
  for (const corpo of lidos) assert.deepEqual(lerDocumento({ status: 200, corpo }), estragado, String(corpo));
});

test('ler o documento: os erros do Firestore viram o resultado do contrato', () => {
  assert.deepEqual(lerDocumento({ status: 401, corpo: '' }), { ok: false, erro: ERRO.TOKEN, status: 401 });
  assert.deepEqual(lerDocumento({ status: 403, corpo: '' }), { ok: false, erro: ERRO.RECUSADO, status: 403 });
  assert.deepEqual(lerDocumento({ status: 500, corpo: '' }), { ok: false, erro: ERRO.STATUS, status: 500 });
});
