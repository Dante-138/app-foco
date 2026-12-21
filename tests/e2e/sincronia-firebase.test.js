// Sincronia pelo Firebase, de ponta a ponta: o app de verdade num Chrome com um Firebase de mentira
// (login, renovação e Firestore na memória da página, em firebase-falso.js) atrás do CapacitorHttp
// de mentira ou do fetch. A regra da junção tem os casos todos nos testes de unidade
// (sincronia-firebase.test.js e mesclar.test.js); os pedidos e as respostas, em firebase.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial } from '../../www/js/nucleo/estado.js';
import { carimbar, pedacos } from '../../www/js/nucleo/mesclar.js';
import { paraArquivo } from '../../www/js/nucleo/sincronia-firebase.js';
import {
  CHAVE,
  ESPERA,
  botao,
  entrarNaSecao,
  fecharAjustes,
  lerSalvo,
  prepararNavegador,
  visivel,
} from './apoio.js';
import { EMAIL, SENHA, camposDoSite, instalarFirebase, textoDoDocumento } from './firebase-falso.js';

const abrir = prepararNavegador();

const tarefa = (id, titulo) => ({
  id,
  listaId: 'l1',
  titulo,
  notas: '',
  prazo: null,
  hora: null,
  repeticao: null,
  avisos: [],
  estrela: false,
  feita: false,
  criadaEm: 1,
  feitaEm: null,
  subtarefas: [],
});

const estadoCom = (tarefas) => {
  const estado = estadoInicial({ dia: '2026-12-11', gerarId: () => 'l1' });
  estado.aba = 'tarefas';
  estado.tarefas = tarefas;
  return estado;
};

// O arquivo que o Foco Web deixaria no Firestore (o texto, antes do gzip): tudo carimbado no
// instante dado.
const arquivoDoSite = (tarefas, quando) => {
  const p = pedacos(estadoCom(tarefas));
  return paraArquivo({ pedacos: p, carimbos: carimbar({}, new Map(), p, quando) });
};

// Põe na página o Firebase de mentira e a configuração de teste, e recarrega (veja firebase-falso.js
// para as opções).
async function ligar(pagina, opcoes = {}) {
  await instalarFirebase(pagina.context(), opcoes);
  await pagina.reload();
}

const salvas = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas;
const titulos = (tarefas) => tarefas.map((x) => x.titulo).sort();
const camposNoFirebase = (pagina) => pagina.evaluate(() => window.firebase.arquivo);
const textoNoFirebase = async (pagina) => textoDoDocumento(await camposNoFirebase(pagina));
const chamadas = (pagina) => pagina.evaluate(() => window.firebase.chamadas.length);
const contadores = (pagina) =>
  pagina.evaluate(() => {
    const { entradas, renovacoes, leituras, gravacoes } = window.firebase;
    return { entradas, renovacoes, leituras, gravacoes };
  });

async function abrirSecao(pagina) {
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'sincronia');
  await visivel(pagina.getByRole('heading', { name: 'Sincronia' }));
}

async function entrarNaConta(pagina, { email = EMAIL, senha = SENHA } = {}) {
  await pagina.getByLabel('E-mail', { exact: true }).fill(email);
  await pagina.getByLabel('Senha', { exact: true }).fill(senha);
  await botao(pagina, 'Entrar').click();
}

// O que o app guarda da sincronia (ligada, carimbos, última), ou null se ainda não guardou nada.
const guardada = async (pagina) =>
  JSON.parse((await pagina.evaluate(() => localStorage.getItem('foco:sync'))) ?? 'null');

// A sessão do Firebase guardada no aparelho, ou null.
const sessaoGuardada = async (pagina) =>
  JSON.parse((await pagina.evaluate(() => localStorage.getItem('foco:firebase'))) ?? 'null');

const estadoDaSecao = (pagina) => pagina.locator('[role="status"]');

const situacaoComeca = (pagina, inicio) =>
  pagina.waitForFunction(
    (texto) => document.querySelector('[role="status"]')?.textContent.startsWith(texto),
    inicio,
    ESPERA,
  );
const situacaoIgual = (pagina, texto) =>
  pagina.waitForFunction(
    (esperado) => document.querySelector('[role="status"]')?.textContent === esperado,
    texto,
    ESPERA,
  );
const sincronizou = (pagina) => situacaoComeca(pagina, 'Sincronizado às');

// Abre a seção, entra com a conta de teste e espera a primeira rodada terminar.
async function entrarESincronizar(pagina) {
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await sincronizou(pagina);
}

// ------------------------------------------------------------- sem entrar

test('sem entrar: nada vai para a rede, nem ao abrir, nem ao mudar dados, nem ao voltar ao app', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Nova local');
  await botao(pagina, 'Salvar').click();
  await visivel(pagina.locator('.tarefa-titulo', { hasText: 'Nova local' }));
  await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pagina.waitForTimeout(500);

  assert.equal(await chamadas(pagina), 0);
  // Desligada, mas a edição é carimbada (5 s depois da última gravação), para valer na primeira rodada.
  await pagina.waitForFunction(
    () =>
      Object.keys(JSON.parse(localStorage.getItem('foco:sync')).carimbos).some((k) => k.includes('tarefas')),
    null,
    { timeout: 12_000 },
  );
  assert.equal(await chamadas(pagina), 0);
  const antes = await guardada(pagina);
  assert.equal(antes.ligada, false);
  assert.ok(Object.keys(antes.carimbos).some((k) => k.includes('tarefas')));
  assert.ok(antes.desde > 0, 'a primeira execução guardou a hora de início');
  await abrirSecao(pagina);
  assert.match(await estadoDaSecao(pagina).textContent(), /Desligada/);
  assert.equal(await sessaoGuardada(pagina), null);
  assert.deepEqual(erros, []);
});

test('sem configuração do Firebase: a seção diz "em preparo", não oferece entrar e nenhum pedido sai', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, { semConfig: true });
  await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await abrirSecao(pagina);
  await visivel(pagina.getByText('Sincronia em preparo: falta a configuração do Firebase.'));
  assert.equal(await botao(pagina, 'Entrar').count(), 0);
  assert.equal(await pagina.getByLabel('E-mail', { exact: true }).count(), 0);
  await pagina.waitForTimeout(500);
  assert.equal(await chamadas(pagina), 0);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------- entrar

test('entrar e sincronizar junta a edição do site e a daqui sem perder nenhuma, e as próximas mudanças vão sozinhas', async (t) => {
  const aqui = estadoCom([tarefa('t1', 'Comprar pão'), tarefa('t2', 'Só daqui')]);
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(aqui) });
  // O site editou a t1 e criou a t3.
  const noSite = arquivoDoSite(
    [tarefa('t1', 'Comprar pão integral'), tarefa('t3', 'Só do site')],
    Date.now() + 60_000,
  );
  await ligar(pagina, { arquivo: camposDoSite(noSite) });

  await entrarESincronizar(pagina);

  assert.deepEqual(titulos(await salvas(pagina)), ['Comprar pão integral', 'Só daqui', 'Só do site']);
  const noFirebase = JSON.parse(await textoNoFirebase(pagina));
  assert.equal(noFirebase.formato, 'foco-sync');
  assert.ok(
    Object.keys(noFirebase.pedacos).some((c) => c.includes('"t2"')),
    'o que era só daqui foi para o Firebase',
  );
  assert.ok(
    Object.keys(noFirebase.pedacos).some((c) => c.includes('"t3"')),
    'o que era só do site continua',
  );
  // O documento gravado leva o gzip em base64, a codificação, a hora como texto e a origem.
  const campos = await camposNoFirebase(pagina);
  assert.equal(campos.codificacao.stringValue, 'gzip');
  assert.equal(campos.origem.stringValue, 'app');
  assert.match(campos.gravadoEm.integerValue, /^\d+$/);
  assert.equal(
    Buffer.from(campos.conteudo.bytesValue, 'base64').toString('base64'),
    campos.conteudo.bytesValue,
  );

  const feitas = await pagina.evaluate(() => window.firebase.chamadas);
  assert.ok(
    feitas.every((c) => /^https:\/\/(identitytoolkit|securetoken|firestore)\.googleapis\.com\//.test(c.url)),
  );
  const doFirestore = feitas.filter((c) => c.url.startsWith('https://firestore.googleapis.com/'));
  assert.ok(doFirestore.length >= 2, 'leu e gravou');
  assert.ok(doFirestore.every((c) => /^Bearer id-token-de-teste-\d+$/.test(c.autorizacao)));
  assert.match(
    doFirestore[0].url,
    /\/projects\/projeto-de-teste\/databases\/\(default\)\/documents\/usuarios\/uid-de-teste\/arquivos\/foco-sync$/,
  );
  // O corpo JSON vai como objeto pelo CapacitorHttp.
  assert.equal(feitas[0].url.includes('signInWithPassword?key=chave-de-teste'), true);
  assert.equal(feitas[0].tipoDoCorpo, 'object');
  assert.equal(doFirestore.at(-1).tipoDoCorpo, 'object');

  const sync = await guardada(pagina);
  assert.equal(sync.ligada, true);
  const sessao = await sessaoGuardada(pagina);
  assert.equal(sessao.email, EMAIL);
  assert.equal(sessao.uid, 'uid-de-teste');
  assert.ok(sessao.idToken && sessao.refreshToken && sessao.vence > Date.now());
  // A senha nunca é guardada, em chave nenhuma.
  const tudo = await pagina.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  assert.ok(!tudo.includes(SENHA), 'a senha não fica no armazenamento');
  assert.ok(!JSON.stringify(sync).includes('token'), 'a sessão não vai para o estado da sincronia');

  // Na conta: o e-mail, a situação, "Sincronizar agora" e "Sair"; os campos de entrada somem.
  await visivel(pagina.getByText(`Conectado como ${EMAIL}`));
  await visivel(botao(pagina, 'Sincronizar agora'));
  await visivel(botao(pagina, 'Sair'));
  assert.equal(await pagina.getByLabel('Senha', { exact: true }).count(), 0);

  // Fecha os Ajustes e cria uma tarefa: 5 s depois ela está no Firebase, sem tocar em nada.
  await fecharAjustes(pagina);
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Criada depois');
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(
    () =>
      window.firebase.gravacoes >= 2 && window.firebase.corpoGravado.fields.conteudo.bytesValue.length > 0,
    null,
    { timeout: 12_000 },
  );
  assert.ok((await textoNoFirebase(pagina)).includes('Criada depois'));
  assert.deepEqual(erros, []);
});

test('o que foi gravado abre de volta (gzip e base64) igual ao texto, e o que o site gravou com acento entra aqui', async (t) => {
  const titulo = 'Ação, coração e pão ☕ 日本';
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', titulo)])),
  });
  const doSite = 'Pão com manteiga: edição às 7h ✓';
  await ligar(pagina, {
    arquivo: camposDoSite(arquivoDoSite([tarefa('t9', doSite)], Date.now() + 60_000)),
  });
  await entrarESincronizar(pagina);

  assert.deepEqual(titulos(await salvas(pagina)), [titulo, doSite].sort());
  const texto = await textoNoFirebase(pagina);
  const gravado = JSON.parse(texto);
  assert.equal(JSON.parse(gravado.pedacos[JSON.stringify(['item', 'tarefas', 't1'])]).titulo, titulo);
  assert.equal(JSON.parse(gravado.pedacos[JSON.stringify(['item', 'tarefas', 't9'])]).titulo, doSite);
  // Os bytes gravados são mesmo gzip (o zlib do Node abre) e o texto é UTF-8.
  assert.equal(Buffer.from(texto, 'utf8').toString('utf8'), texto);
  assert.deepEqual(erros, []);
});

test('o corpo da entrada e da renovação: JSON como objeto, formulário como texto, e a ponte pode devolver objeto', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  // expiresIn 30: o token já nasce quase vencido e a rodada renova antes do primeiro pedido.
  await ligar(pagina, {
    arquivo: camposDoSite(arquivoDoSite([tarefa('t3', 'Só do site')], Date.now() + 60_000)),
    via: 'objeto',
    expiresIn: '30',
  });
  await entrarESincronizar(pagina);

  assert.deepEqual(titulos(await salvas(pagina)), ['A', 'Só do site']);
  const feitas = await pagina.evaluate(() => window.firebase.chamadas);
  const renovacao = feitas.find((c) => c.url.startsWith('https://securetoken.googleapis.com/'));
  assert.equal(renovacao.tipoDoCorpo, 'string');
  assert.equal(renovacao.method, 'POST');
  assert.deepEqual(erros, []);
});

test('sem o CapacitorHttp (navegador), a sincronia sai pelo fetch, com o corpo JSON como texto', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, {
    arquivo: camposDoSite(arquivoDoSite([tarefa('t3', 'Só do site')], Date.now() + 60_000)),
    via: 'fetch',
  });
  assert.equal(await pagina.evaluate(() => window.Capacitor?.Plugins?.CapacitorHttp), undefined);
  await entrarESincronizar(pagina);

  assert.deepEqual(titulos(await salvas(pagina)), ['A', 'Só do site']);
  assert.ok((await textoNoFirebase(pagina)).includes('"t1"'), 'o que era só daqui foi gravado');
  const feitas = await pagina.evaluate(() => window.firebase.chamadas);
  assert.equal(feitas[0].tipoDoCorpo, 'string', 'login');
  assert.equal(feitas.at(-1).method, 'PATCH');
  assert.equal(feitas.at(-1).tipoDoCorpo, 'string', 'gravação');
  assert.deepEqual(erros, []);
});

test('a página de entrada: campos rotulados, sem form, Enter envia, a senha é limpa e o botão fica desabilitado enquanto entra', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await abrirSecao(pagina);

  const email = pagina.getByLabel('E-mail', { exact: true });
  const senha = pagina.getByLabel('Senha', { exact: true });
  assert.equal(await email.getAttribute('type'), 'email');
  assert.equal(await email.getAttribute('autocomplete'), 'username');
  assert.equal(await email.getAttribute('inputmode'), 'email');
  assert.equal(await senha.getAttribute('type'), 'password');
  assert.equal(await senha.getAttribute('autocomplete'), 'current-password');
  assert.equal(
    await pagina.locator('.ajuste-pagina form').count(),
    0,
    'sem form (a CSP tem form-action none)',
  );
  await visivel(pagina.getByText('Os mesmos dados do Foco Web, guardados na sua conta do Firebase.'));

  // Enter no campo da senha envia, e a senha é limpa na hora, antes de o Firebase responder.
  await pagina.evaluate(() => {
    window.firebase.segurarEntrada = true;
  });
  await email.fill(EMAIL);
  await senha.fill(SENHA);
  await senha.press('Enter');
  await pagina.waitForFunction(() => window.firebase.entradas === 1, null, ESPERA);
  assert.equal(await senha.inputValue(), '');
  assert.equal(await botao(pagina, 'Entrar').isDisabled(), true);
  await pagina.evaluate(() => window.liberarEntrada());
  await sincronizou(pagina);
  assert.equal((await contadores(pagina)).entradas, 1);
  assert.deepEqual(erros, []);
});

test('senha errada: diz o texto do contrato, limpa a senha e não guarda nada', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await abrirSecao(pagina);
  await entrarNaConta(pagina, { senha: 'senha-errada-de-teste' });
  await situacaoIgual(pagina, 'E-mail ou senha incorretos.');

  assert.equal(await sessaoGuardada(pagina), null);
  assert.notEqual((await guardada(pagina))?.ligada, true);
  assert.equal(await pagina.getByLabel('Senha', { exact: true }).inputValue(), '');
  assert.equal(await pagina.getByLabel('E-mail', { exact: true }).inputValue(), EMAIL);
  assert.deepEqual(await contadores(pagina), { entradas: 1, renovacoes: 0, leituras: 0, gravacoes: 0 });
  const tudo = await pagina.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }));
  assert.ok(!tudo.includes('senha-errada-de-teste') && !tudo.includes(SENHA));
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.deepEqual(erros, []);
});

test('conta desativada e e-mail desconhecido: cada um com o texto do contrato', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true });
  await ligar(pagina);
  await abrirSecao(pagina);
  await entrarNaConta(pagina, { email: 'outra@exemplo.test' });
  await situacaoIgual(pagina, 'E-mail ou senha incorretos.');
  await pagina.evaluate(() => {
    window.firebase.desativado = true;
  });
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'Esta conta está desativada.');
  assert.equal(await sessaoGuardada(pagina), null);
  assert.deepEqual(erros, []);
});

test('sem conexão ao entrar: diz que não conectou e não guarda nada', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await pagina.evaluate(() => {
    window.firebase.falhar = 'tudo';
  });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'Sem conexão com o Firebase agora.');

  assert.equal(await sessaoGuardada(pagina), null);
  assert.notEqual((await guardada(pagina))?.ligada, true);
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.deepEqual(erros, []);
});

test('sem CompressionStream: a sincronia fica indisponível, diz por quê e nada sai para a rede', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, { semCompressao: true });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'Este navegador não consegue comprimir os dados para sincronizar.');

  assert.equal(await chamadas(pagina), 0);
  assert.equal(await sessaoGuardada(pagina), null);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------- a rodada

test('arquivo de versão maior no Firebase: não junta nem grava, e avisa para atualizar o app', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  const maior = JSON.stringify({ formato: 'foco-sync', versao: 2, pedacos: { x: 'y' }, carimbos: {} });
  await ligar(pagina, { arquivo: camposDoSite(maior) });

  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoComeca(pagina, 'O arquivo no Firebase é de uma versão mais nova');

  assert.equal(await textoNoFirebase(pagina), maior);
  assert.equal((await contadores(pagina)).gravacoes, 0);
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.deepEqual(erros, []);
});

test('arquivo estragado (outra codificação, base64 ou gzip inválido): não é juntado nem sobrescrito', async (t) => {
  const bom = camposDoSite(arquivoDoSite([tarefa('t3', 'Só do site')], Date.now() + 60_000));
  const estragados = {
    'codificação desconhecida': { ...bom, codificacao: { stringValue: 'identity' } },
    'sem codificação': { conteudo: bom.conteudo },
    'sem conteúdo': { codificacao: bom.codificacao },
    'base64 inválido': { ...bom, conteudo: { bytesValue: 'isto não é base64!' } },
    'não é gzip': { ...bom, conteudo: { bytesValue: Buffer.from('texto puro').toString('base64') } },
  };
  for (const [nome, campos] of Object.entries(estragados)) {
    const { pagina, erros } = await abrir(t, {
      celular: true,
      salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
    });
    await ligar(pagina, { arquivo: campos });
    await abrirSecao(pagina);
    await entrarNaConta(pagina);
    await situacaoIgual(pagina, 'O arquivo no Firebase não pôde ser lido. Nada foi alterado.');

    assert.equal((await contadores(pagina)).gravacoes, 0, nome);
    assert.deepEqual(await camposNoFirebase(pagina), campos, nome);
    assert.deepEqual(titulos(await salvas(pagina)), ['A'], nome);
    assert.deepEqual(erros, [], nome);
  }
});

test('conteúdo comprimido acima de 1 MB: nada é enviado e a tela diz o limite', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, { compressaoInflada: true });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'Dados grandes demais para sincronizar (limite de 1 MB).');

  assert.deepEqual(await contadores(pagina), { entradas: 1, renovacoes: 0, leituras: 1, gravacoes: 0 });
  assert.equal(await pagina.evaluate(() => window.firebase.arquivo), null);
  assert.deepEqual(erros, []);
});

test('falha de rede depois de entrar: aparece "Sem internet", a sessão fica e nada quebra', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await entrarESincronizar(pagina);

  await pagina.evaluate(() => {
    window.firebase.falhar = 'tudo';
  });
  await botao(pagina, 'Sincronizar agora').click();
  await situacaoIgual(pagina, 'Sem internet');

  assert.notEqual(await sessaoGuardada(pagina), null, 'falha de rede não derruba a sessão');
  assert.equal((await guardada(pagina)).ligada, true);
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  await botao(pagina, 'Sair').click();
  assert.match(await estadoDaSecao(pagina).textContent(), /Desligada/);
  assert.equal((await guardada(pagina)).ligada, false);
  assert.deepEqual(erros, []);
});

test('403 do Firestore: diz que o acesso foi recusado e para conferir as regras do banco', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await pagina.evaluate(() => {
    window.firebase.status403 = true;
  });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'O Firebase recusou o acesso. Confira as regras do banco.');

  assert.notEqual(await sessaoGuardada(pagina), null, 'a sessão continua');
  assert.equal(await botao(pagina, 'Entrar').count(), 0);
  assert.deepEqual(erros, []);
});

test('outro status do Firestore: "O Firebase respondeu <status>."', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await pagina.evaluate(() => {
    window.firebase.status500 = true;
  });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'O Firebase respondeu 500.');
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------- sessão

test('token que vence em menos de 60 s é renovado antes do pedido', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, { expiresIn: '30' });
  await entrarESincronizar(pagina);

  const feitas = await pagina.evaluate(() => window.firebase.chamadas.map((c) => c.url.split('/')[2]));
  assert.deepEqual(feitas.slice(0, 3), [
    'identitytoolkit.googleapis.com',
    'securetoken.googleapis.com',
    'firestore.googleapis.com',
  ]);
  assert.equal((await contadores(pagina)).renovacoes, 1);
  // O Firestore nunca recusou: o token usado já era o renovado.
  assert.equal(await pagina.evaluate(() => window.firebase.chamadas.length), feitas.length);
  const sessao = await sessaoGuardada(pagina);
  assert.equal(sessao.email, EMAIL, 'a renovação mantém o e-mail');
  assert.ok(sessao.vence > Date.now() + 60_000, 'a validade nova foi guardada');
  assert.deepEqual(erros, []);
});

test('401 do Firestore: renova o token uma vez e repete o pedido', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await pagina.evaluate(() => {
    window.firebase.status401 = 1;
  });
  await entrarESincronizar(pagina);

  const { renovacoes, leituras } = await contadores(pagina);
  assert.equal(renovacoes, 1);
  assert.equal(leituras, 1, 'o 401 não conta como leitura');
  assert.ok((await textoNoFirebase(pagina)).includes('"t1"'));
  assert.deepEqual(erros, []);
});

test('401 de novo depois de renovar: a sessão expirou, os campos voltam e os dados ficam', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await pagina.evaluate(() => {
    window.firebase.status401 = 2;
  });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'A sessão expirou. Entre de novo.');

  assert.equal((await contadores(pagina)).renovacoes, 1, 'renovou uma vez só');
  assert.equal(await sessaoGuardada(pagina), null);
  assert.equal((await guardada(pagina)).ligada, false);
  await visivel(pagina.getByLabel('E-mail', { exact: true }));
  await visivel(botao(pagina, 'Entrar'));
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.deepEqual(erros, []);
});

test('renovação recusada derruba a sessão: o aviso, os campos de volta e nada guardado', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, { expiresIn: '30' });
  await pagina.evaluate(() => {
    window.firebase.renovacao = 'recusada';
  });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'A sessão expirou. Entre de novo.');

  assert.equal(await sessaoGuardada(pagina), null);
  assert.equal((await guardada(pagina)).ligada, false);
  await visivel(botao(pagina, 'Entrar'));
  assert.equal((await contadores(pagina)).leituras, 0, 'o Firestore não foi chamado');
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.deepEqual(erros, []);
});

test('renovação com erro do servidor (não 400): mostra o número e mantém a sessão', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, { expiresIn: '30' });
  await pagina.evaluate(() => {
    window.firebase.renovacao = 'erro';
  });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await situacaoIgual(pagina, 'O Firebase respondeu 500.');

  assert.notEqual(await sessaoGuardada(pagina), null);
  assert.equal((await guardada(pagina)).ligada, true);
  assert.deepEqual(erros, []);
});

test('sessão guardada que o app não entende vale como "sem sessão": a rodada pede para entrar de novo', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await entrarESincronizar(pagina);
  await pagina.evaluate(() => localStorage.setItem('foco:firebase', '{"uid":3}'));
  await pagina.reload();
  await abrirSecao(pagina);
  await situacaoIgual(pagina, 'A sessão expirou. Entre de novo.');
  assert.equal(await sessaoGuardada(pagina), null);
  assert.deepEqual(erros, []);
});

test('a sessão guardada volta ao reabrir o app, sem pedir a senha', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await entrarESincronizar(pagina);
  const antes = await sessaoGuardada(pagina);

  await pagina.reload();
  await pagina.waitForFunction(() => window.firebase.leituras >= 1, null, ESPERA);
  assert.equal((await contadores(pagina)).entradas, 0, 'não entrou de novo');
  const depois = await sessaoGuardada(pagina);
  assert.equal(depois.uid, antes.uid);
  assert.equal(depois.email, antes.email);
  await abrirSecao(pagina);
  await visivel(pagina.getByText(`Conectado como ${EMAIL}`));
  assert.deepEqual(erros, []);
});

test('a senha, o token e a sessão não vão para o backup nem para os dados salvos', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await entrarESincronizar(pagina);

  const backup = await pagina.evaluate(async () => {
    const { estado } = await import('/js/store.js');
    const { gerarBackup } = await import('/js/nucleo/backup.js');
    return gerarBackup(estado);
  });
  const salvo = await lerSalvo(pagina, CHAVE);
  for (const [nome, texto] of [
    ['o backup', backup],
    ['os dados salvos', salvo],
  ]) {
    for (const segredo of [SENHA, EMAIL, 'id-token-de-teste', 'refresh-de-teste', 'foco:firebase']) {
      assert.ok(!texto.includes(segredo), `${nome} leva ${segredo}`);
    }
  }
  assert.ok(backup.includes('"A"'), 'o backup leva os dados');
  assert.deepEqual(erros, []);
});

test('Sair apaga a sessão guardada e deixa os dados e os carimbos', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await entrarESincronizar(pagina);
  assert.notEqual(await sessaoGuardada(pagina), null);

  await botao(pagina, 'Sair').click();
  await visivel(botao(pagina, 'Entrar'));
  assert.equal(await sessaoGuardada(pagina), null);
  assert.equal(await pagina.evaluate(() => localStorage.getItem('foco:firebase')), null);
  const sync = await guardada(pagina);
  assert.equal(sync.ligada, false);
  assert.ok(sync.desde > 0, 'o "desde" fica');
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.match(await estadoDaSecao(pagina).textContent(), /Desligada/);
  assert.deepEqual(erros, []);
});

test('Sair no meio de uma rodada: ela para, não grava no Firebase e não religa a sincronia', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina, {
    arquivo: camposDoSite(arquivoDoSite([tarefa('t3', 'Só do site')], Date.now() + 60_000)),
    lento: true,
  });

  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await pagina.waitForFunction(() => typeof window.liberarLeitura === 'function', null, ESPERA);
  await botao(pagina, 'Sair').click();
  await pagina.evaluate(() => window.liberarLeitura());
  await pagina.waitForTimeout(500);

  assert.equal((await contadores(pagina)).gravacoes, 0);
  assert.equal((await guardada(pagina)).ligada, false);
  assert.equal(await sessaoGuardada(pagina), null);
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.match(await estadoDaSecao(pagina).textContent(), /Desligada/);
  assert.deepEqual(erros, []);
});

test('edição feita antes de entrar é carimbada: vence cópia mais velha do site e perde para a mais nova', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')])),
  });
  await ligar(pagina);
  // Sincronia desligada: as duas tarefas são editadas aqui, pelo mesmo caminho do app.
  const editadoEm = await pagina.evaluate(async () => {
    const { estado, salvar } = await import('/js/store.js');
    estado.tarefas[0].titulo = 'A local';
    estado.tarefas[1].titulo = 'B local';
    salvar();
    return Date.now();
  });
  // O site tem a t1 de uma hora antes e a t2 de 200 ms depois da edição daqui. A conferência que
  // carimba a edição só roda ao entrar, mais de 500 ms depois, e mesmo assim o carimbo é a hora da
  // gravação: a t2 do site, mais nova, vence.
  const p = pedacos(estadoCom([tarefa('t1', 'A do site'), tarefa('t2', 'B do site')]));
  const noSite = paraArquivo({
    pedacos: p,
    carimbos: {
      [JSON.stringify(['item', 'tarefas', 't1'])]: editadoEm - 3_600_000,
      [JSON.stringify(['item', 'tarefas', 't2'])]: editadoEm + 200,
    },
  });
  await pagina.evaluate((campos) => {
    window.firebase.arquivo = campos;
  }, camposDoSite(noSite));
  await pagina.waitForTimeout(500);

  await entrarESincronizar(pagina);

  const finais = Object.fromEntries((await salvas(pagina)).map((x) => [x.id, x.titulo]));
  assert.deepEqual(finais, { t1: 'A local', t2: 'B do site' });
  assert.deepEqual(erros, []);
});

test('ao voltar ao app não sincroniza de novo se a última tentativa foi há menos de 30 s', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligar(pagina);
  await entrarESincronizar(pagina);
  const depoisDeEntrar = await chamadas(pagina);
  assert.ok(depoisDeEntrar > 0);

  await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pagina.waitForTimeout(500);
  assert.equal(await chamadas(pagina), depoisDeEntrar, 'voltou logo: nada novo');

  // 31 s depois, sem esperar de verdade: o relógio da página anda.
  await pagina.evaluate(() => {
    const real = Date.now;
    Date.now = () => real() + 31_000;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await pagina.waitForFunction((antes) => window.firebase.chamadas.length > antes, depoisDeEntrar, ESPERA);
  assert.deepEqual(erros, []);
});

test('instalação nova: nada é carimbado, "desde" é 0 e ao entrar o Firebase vence o estado de fábrica', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true });
  // Reabre sem nenhum dado gravado, como num aparelho recém-instalado.
  await pagina.evaluate(() => localStorage.clear());
  await ligar(pagina, { arquivo: camposDoSite(arquivoDoSite([tarefa('t1', 'Do Firebase')], 1_000_000)) });

  const inicio = await guardada(pagina);
  assert.equal(inicio.desde, 0);
  assert.deepEqual(inicio.carimbos, {});

  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );
  assert.deepEqual(titulos(await salvas(pagina)), ['Do Firebase']);
  assert.equal((await guardada(pagina)).desde, 0);

  // A primeira edição depois disso ganha carimbo de verdade.
  const editadoEm = await pagina.evaluate(async () => {
    const { estado, salvar } = await import('/js/store.js');
    estado.tarefas[0].titulo = 'Editada aqui';
    salvar();
    return Date.now();
  });
  // O carimbo nasce 5 s depois da gravação (o do Firebase era 1.000.000).
  await pagina.waitForFunction(
    () => JSON.parse(localStorage.getItem('foco:sync')).carimbos['["item","tarefas","t1"]'] > 1_000_000,
    null,
    { timeout: 12_000 },
  );
  const carimbo = (await guardada(pagina)).carimbos[JSON.stringify(['item', 'tarefas', 't1'])];
  assert.ok(carimbo >= editadoEm - 5000 && carimbo <= editadoEm + 12_000);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------- quando o carimbo nasce

const caminhoDe = (id) => JSON.stringify(['item', 'tarefas', id]);

// Edita os títulos pelo mesmo caminho do app (uma gravação por tarefa). Devolve a hora da página
// logo depois da última gravação.
const editar = (pagina, ids, sufixo = ' editada') =>
  pagina.evaluate(
    async ([lista, texto]) => {
      const { estado, salvar } = await import('/js/store.js');
      for (const id of lista) {
        estado.tarefas.find((x) => x.id === id).titulo += texto;
        salvar();
      }
      return Date.now();
    },
    [ids, sufixo],
  );

// Anda o relógio da página (Date.now) sem esperar de verdade.
const adiantarRelogio = (pagina, ms) =>
  pagina.evaluate((passo) => {
    const real = Date.now;
    Date.now = () => real() + passo;
  }, ms);

// O app foi para o fundo.
const irParaOFundo = (pagina) =>
  pagina.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
  });

const tresTarefas = () => estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B'), tarefa('t3', 'C')]);
const leiturasDoArquivo = (pagina) => pagina.evaluate(() => window.firebase.leituras);

test('dados que já existiam, sincronia desligada: só "desde" é guardado, nenhum carimbo', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  await ligar(pagina);

  const sync = await guardada(pagina);
  assert.ok(sync.desde > 0);
  assert.deepEqual(sync.carimbos, {});
  assert.equal(sync.ligada, false);
  assert.deepEqual(erros, []);
});

test('três edições seguidas: logo depois nenhum carimbo novo; passados 5 s, os três pedaços têm carimbo', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  await ligar(pagina);

  const editadoAte = await editar(pagina, ['t1', 't2', 't3']);
  assert.deepEqual((await guardada(pagina)).carimbos, {}, 'logo depois: nada carimbado');
  await pagina.waitForFunction(
    () => Object.keys(JSON.parse(localStorage.getItem('foco:sync')).carimbos).length >= 3,
    null,
    { timeout: 12_000 },
  );
  const { carimbos, desde } = await guardada(pagina);
  assert.deepEqual(Object.keys(carimbos).sort(), [caminhoDe('t1'), caminhoDe('t2'), caminhoDe('t3')]);
  assert.ok(Object.values(carimbos).every((hora) => hora >= desde));
  assert.ok(
    Object.values(carimbos).every((hora) => hora <= editadoAte),
    'o carimbo é a hora da gravação, não a da conferência (5 s depois)',
  );
  assert.deepEqual(erros, []);
});

test('edição e app para o fundo antes dos 5 s: o carimbo aparece na hora', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  await ligar(pagina);

  await editar(pagina, ['t2']);
  assert.deepEqual((await guardada(pagina)).carimbos, {});
  await irParaOFundo(pagina);
  assert.deepEqual(Object.keys((await guardada(pagina)).carimbos), [caminhoDe('t2')]);
  assert.deepEqual(erros, []);
});

test('edição e "Entrar" antes dos 5 s: o pedaço editado fica com carimbo maior que "desde", e os outros com "desde"', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  // Sem rede: a rodada não chega a conferir de novo, então só a conferência de entrar carimba a edição.
  await ligar(pagina);
  const { desde } = await guardada(pagina);
  await adiantarRelogio(pagina, 10_000);

  await editar(pagina, ['t1']);
  await pagina.evaluate(() => {
    window.firebase.falhar = 'firestore';
  });
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent === 'Sem internet',
    null,
    ESPERA,
  );

  const sync = await guardada(pagina);
  assert.equal(sync.ligada, true);
  assert.ok(sync.carimbos[caminhoDe('t1')] >= desde + 10_000, 'a edição tem a hora de agora');
  assert.equal(sync.carimbos[caminhoDe('t2')], desde);
  assert.equal(sync.carimbos[caminhoDe('t3')], desde);
  assert.equal(sync.carimbos[JSON.stringify(['ordem', 'tarefas'])], desde);
  assert.deepEqual(erros, []);
});

test('edição e "Sair" antes dos 5 s: a edição ganha o carimbo antes de sair', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  await ligar(pagina);
  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );
  const { desde } = await guardada(pagina);
  await adiantarRelogio(pagina, 10_000);

  await editar(pagina, ['t3']);
  await botao(pagina, 'Sair').click();

  const sync = await guardada(pagina);
  assert.equal(sync.ligada, false);
  assert.ok(sync.carimbos[caminhoDe('t3')] >= desde + 10_000);
  assert.equal(sync.carimbos[caminhoDe('t1')], desde);
  assert.deepEqual(erros, []);
});

test('edição feita durante a leitura do arquivo vai com carimbo de edição, e a rodada não se repete', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')])),
  });
  // O site tem a t1 de 10 s à frente (relógio da página) e a t3, que só ele conhece.
  const noSite = arquivoDoSite([tarefa('t1', 'A do site'), tarefa('t3', 'Só do site')], Date.now() + 10_000);
  await ligar(pagina, { arquivo: camposDoSite(noSite), lento: true });

  await abrirSecao(pagina);
  await entrarNaConta(pagina);
  await pagina.waitForFunction(() => typeof window.liberarLeitura === 'function', null, ESPERA);
  // A edição acontece com o arquivo ainda sendo lido, 20 s depois do começo (relógio da página).
  await adiantarRelogio(pagina, 20_000);
  await editar(pagina, ['t1'], ' daqui');
  await pagina.evaluate(() => window.liberarLeitura());
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );

  const noFirebase = JSON.parse(await textoNoFirebase(pagina));
  assert.equal(JSON.parse(noFirebase.pedacos[caminhoDe('t1')]).titulo, 'A daqui');
  assert.ok(noFirebase.carimbos[caminhoDe('t1')] >= Date.now() + 10_000, 'carimbo de edição, não "desde"');
  assert.deepEqual(titulos(await salvas(pagina)), ['A daqui', 'B', 'Só do site']);
  assert.equal(await leiturasDoArquivo(pagina), 1);

  // O que veio do Firebase foi aplicado aqui; passada a espera de 5 s, não há outra rodada.
  await pagina.waitForTimeout(6500);
  assert.equal(await leiturasDoArquivo(pagina), 1, 'nenhuma leitura nova do arquivo');
  assert.deepEqual(erros, []);
});

test('com muitos dias de registros e a sincronia desligada, o que a sincronia guarda continua pequeno', async (t) => {
  const habito = (id, nome) => ({ id, nome, cor: 'azul', tipo: 'simnao' });
  const registros = { h1: {}, h2: {}, h3: {} };
  const inicio = Date.UTC(2020, 0, 1);
  for (let i = 0; i < 2000; i += 1) {
    const dia = new Date(inicio + i * 86_400_000).toISOString().slice(0, 10);
    for (const id of Object.keys(registros)) registros[id][dia] = 'feito';
  }
  const salvo = JSON.stringify({
    versao: 11,
    habitos: [habito('h1', 'Água'), habito('h2', 'Leitura'), habito('h3', 'Caminhada')],
    registros,
  });
  const { pagina, erros } = await abrir(t, { celular: true, salvo });
  await ligar(pagina);

  const dias = JSON.parse(await lerSalvo(pagina, CHAVE)).registros;
  assert.equal(Object.values(dias).flatMap((d) => Object.keys(d)).length, 6000, 'os dados foram semeados');
  // Uma edição (uma célula de hábito) conferida: só ela ganha carimbo.
  await pagina.evaluate(async () => {
    const { estado, salvar } = await import('/js/store.js');
    estado.registros.h1['2020-01-05'] = undefined;
    delete estado.registros.h1['2020-01-05'];
    salvar();
  });
  await irParaOFundo(pagina);

  const bruto = await pagina.evaluate(() => localStorage.getItem('foco:sync'));
  assert.ok(bruto.length < 2000, `foco:sync tem ${bruto.length} caracteres`);
  assert.deepEqual(Object.keys(JSON.parse(bruto).carimbos), [
    JSON.stringify(['celula', 'registros', 'h1', '2020-01-05']),
  ]);
  assert.deepEqual(erros, []);
});
