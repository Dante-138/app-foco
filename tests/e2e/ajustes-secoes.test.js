// Ajustes em seções, a 501 px (Galaxy A36), com toque de verdade (Playwright "tap"): a lista com o
// resumo de cada linha, abrir cada seção e voltar (pela seta e pelo botão voltar do Android), o
// resumo mudando com o valor e o que ficou gravado, recarregar com uma seção aberta e o
// alinhamento das sete páginas. Os controles de cada página têm os testes deles em app.test.js
// e sincronia-drive.test.js.
//
// Todo gesto da tela nova é toque. Cada teste põe, antes do primeiro gesto, um ouvinte de "click" no
// document que anota o pointerType (espiaDeToques) e confere no fim que só houve 'touch'.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as esperar } from 'node:timers/promises';
import {
  CHAVE,
  ESPERA,
  assentado,
  botao,
  lerSalvo,
  porCima,
  prepararNavegador,
  recarregar,
  resumoDaSecao,
  visivel,
} from './apoio.js';

const abrir = prepararNavegador();

const SECOES = [
  ['aparencia', 'Aparência'],
  ['notificacoes', 'Notificações'],
  ['pausas', 'Pausas'],
  ['agenda', 'Agenda e clima'],
  ['sincronia', 'Sincronia'],
  ['dados', 'Dados'],
  ['sobre', 'Sobre'],
];

const AGENDA = 'https://calendar.google.com/calendar/ical/demo%40example.com/private-abc123/basic.ics';
const CHAVE_REDE = `${CHAVE}:rede`;

// Anota o pointerType de cada clique que chega ao document (fase de captura). Fica no
// sessionStorage para sobreviver a uma recarga da página.
const espiaDeToques = () => {
  document.addEventListener(
    'click',
    (evento) => {
      const tipos = JSON.parse(sessionStorage.getItem('teste:cliques') ?? '[]');
      tipos.push(evento.pointerType);
      sessionStorage.setItem('teste:cliques', JSON.stringify(tipos));
    },
    true,
  );
};

// A lista de cliques não está vazia e só tem toque (um clique de mouse ou de script seria outro tipo).
async function provarToque(pagina) {
  const tipos = JSON.parse(await pagina.evaluate(() => sessionStorage.getItem('teste:cliques') ?? '[]'));
  assert.ok(tipos.length > 0, 'nenhum clique foi registrado');
  assert.deepEqual([...new Set(tipos)], ['touch']);
}

// A ponte do Android, de mentira: notificações (com a permissão dada), rede e conta Google. O Drive
// de mentira responde como o de verdade: a busca acha o arquivo depois da primeira gravação, a leitura
// devolve o que foi gravado e cada chamada ao Drive é contada em window.drive.chamadas. Com
// window.drive.recusar ligado, a ponte recusa tudo (sem internet). Qualquer outro endereço falha.
const comAndroid = (contexto, permissao) =>
  contexto.addInitScript((display) => {
    const ok = () => Promise.resolve();
    const drive = { arquivo: null, id: null, chamadas: 0, recusar: false };
    window.drive = drive;
    window.Capacitor = {
      Plugins: {
        LocalNotifications: {
          registerActionTypes: ok,
          addListener: () => Promise.resolve({ remove: ok }),
          checkPermissions: () => Promise.resolve({ display }),
          requestPermissions: () => Promise.resolve({ display }),
          getPending: () => Promise.resolve({ notifications: [] }),
          cancel: ok,
          schedule: () => Promise.resolve({ notifications: [] }),
        },
        ContaGoogle: {
          autorizar: () => Promise.resolve({ token: 'token-de-teste' }),
          token: () => Promise.resolve({ token: 'token-de-teste' }),
          limparToken: ok,
        },
        CapacitorHttp: {
          request: ({ url, data }) => {
            if (!url.startsWith('https://www.googleapis.com/')) return Promise.reject(new Error('sem rede'));
            drive.chamadas += 1;
            if (drive.recusar) return Promise.reject(new Error('sem rede'));
            const resposta = (corpo) => Promise.resolve({ status: 200, data: corpo });
            if (url.includes('/drive/v3/files?')) {
              return resposta(JSON.stringify({ files: drive.id ? [{ id: drive.id }] : [] }));
            }
            if (url.includes('alt=media')) return resposta(drive.arquivo);
            // Envio multipart: o conteúdo é a última linha antes do fechamento.
            const linhas = data.split('\r\n');
            drive.arquivo = linhas[linhas.length - 2];
            drive.id = drive.id ?? 'arq1';
            return resposta('{}');
          },
        },
      },
    };
  }, permissao);

const AGORA = new Date('2026-12-12T10:00:00-03:00');
const prepararCom = (permissao) => async (contexto) => {
  await contexto.clock.install({ time: AGORA });
  await contexto.addInitScript(espiaDeToques);
  await comAndroid(contexto, permissao);
};
const preparar = prepararCom('granted');
// Sem a ponte do Android (como no navegador do PC), só com o espião de toques.
const semPonte = async (contexto) => {
  await contexto.clock.install({ time: AGORA });
  await contexto.addInitScript(espiaDeToques);
};

const salvo = JSON.stringify({
  versao: 5,
  aba: 'painel',
  pausas: [{ id: 'p', nome: 'Férias', de: '2026-12-21', ate: '2027-01-03' }],
});

const abrirCelular = (t, opcoes = {}) => abrir(t, { salvo, celular: true, preparar, ...opcoes });

// --------------------------------------------------------- gestos (todos por toque)

const emListaAberta = (pagina) => pagina.locator('.ajuste-lista').waitFor({ state: 'visible', ...ESPERA });
const semTelas = (pagina) => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
// Espera a tela de Ajustes assentar: nenhuma animação de tempo rodando nela. Ela entra deslizando
// (tela-entra, 485 ms) e a caixa lida no meio do deslize não é a de repouso: a largura de uma linha
// chegou a sair 501.0000305175781 em vez de 501. As animações presas à rolagem (o título que
// encolhe) não terminam nunca e ficam de fora.
const telaAssentada = (pagina) =>
  pagina.waitForFunction(
    () =>
      document
        .querySelector('dialog[open]')
        .getAnimations({ subtree: true })
        .every((a) => !(a.timeline instanceof DocumentTimeline) || a.playState === 'finished'),
    null,
    ESPERA,
  );
const titulo = (pagina) => pagina.locator('dialog[open] .tela-titulo').textContent();

// Abre os Ajustes com o dedo. Guarda qual era a entrada do histórico antes, para o voltar do Android
// esperar a guarda nova e não uma guarda velha (depois de recarregar com os Ajustes abertos ela
// fica no histórico até o app retirá-la, logo depois de carregar).
async function abrirAjustes(pagina) {
  await pagina.evaluate(() => {
    window.entradaAntesDosAjustes = navigation.currentEntry.key;
  });
  await botao(pagina, 'Ajustes').tap();
  await emListaAberta(pagina);
  await telaAssentada(pagina);
}

async function entrarNaSecao(pagina, id) {
  await pagina.locator(`[data-secao="${id}"] .ajuste-linha`).tap();
  await botao(pagina, 'Voltar').waitFor({ state: 'visible', ...ESPERA });
  await pagina.locator('.ajuste-lista').waitFor({ state: 'detached', ...ESPERA });
}

// A seta da barra, da página de uma seção para a lista.
async function voltarParaLista(pagina) {
  await botao(pagina, 'Voltar').tap();
  await emListaAberta(pagina);
}

// O botão voltar do Android: só vale quando a guarda desta abertura dos Ajustes já está no histórico.
async function voltarDoAndroid(pagina) {
  await pagina.waitForFunction(
    () => history.state?.folha === true && navigation.currentEntry.key !== window.entradaAntesDosAjustes,
    null,
    ESPERA,
  );
  await pagina.goBack();
}

// Entra na seção, faz o que for pedido e volta para a lista.
async function naSecao(pagina, id, fazer) {
  await entrarNaSecao(pagina, id);
  await fazer();
  await voltarParaLista(pagina);
}

// ------------------------------------------------------------ o que foi gravado

const json = async (pagina, chave) => JSON.parse(await lerSalvo(pagina, chave));

const INTERVALO_DE_LEITURA = 25; // ms entre uma leitura do que foi gravado e a seguinte

// Espera o que foi gravado ficar igual ao esperado (o toque termina um instante antes do clique) e
// compara por conteúdo: a validação regrava o JSON em ordem canônica, então o texto não serve.
async function gravadoIgual(ler, esperado) {
  const limite = Date.now() + ESPERA.timeout;
  for (;;) {
    const atual = await ler();
    try {
      assert.deepEqual(atual, esperado);
      return;
    } catch (erro) {
      if (Date.now() > limite) throw erro;
    }
    await esperar(INTERVALO_DE_LEITURA);
  }
}

const dados = (pagina) => json(pagina, CHAVE);
const pausasSalvas = async (pagina) => (await dados(pagina)).pausas.map((p) => [p.nome, p.de, p.ate]);
const calendariosSalvos = async (pagina) =>
  (await json(pagina, CHAVE_REDE)).calendarios.map((c) => [c.nome, c.url]);

// A lista de seções como está na tela: [nome, resumo].
const linhasDaLista = (pagina) =>
  pagina
    .locator('.ajuste-linha')
    .evaluateAll((els) =>
      els.map((el) => [
        el.querySelector('.ajuste-nome').textContent,
        el.querySelector('.ajuste-resumo').textContent,
      ]),
    );

// ------------------------------------------------------------------ testes

test('ajustes: a lista traz as sete seções, cada uma com ícone, nome e o resumo, a 501 px', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);
  assert.equal(await titulo(pagina), 'Ajustes');
  assert.equal(await pagina.evaluate(() => window.innerWidth), 501);

  const linhas = await pagina.locator('.ajuste-linha').evaluateAll((els) =>
    els.map((el) => ({
      nome: el.querySelector('.ajuste-nome').textContent,
      resumo: el.querySelector('.ajuste-resumo').textContent,
      icone: el.querySelectorAll('.icone svg').length,
      altura: el.getBoundingClientRect().height,
      largura: el.getBoundingClientRect().width,
    })),
  );
  assert.deepEqual(
    linhas.map(({ nome, resumo }) => [nome, resumo]),
    [
      ['Aparência', 'Escuro'],
      ['Notificações', '4 ligadas'],
      ['Pausas', 'Férias em seg., 21 de dez.'],
      ['Agenda e clima', 'Nenhum calendário'],
      ['Sincronia', 'Desligada'],
      ['Dados', ''],
      ['Sobre', 'Versão 0.1.0'],
    ],
  );
  for (const linha of linhas) {
    assert.equal(linha.icone, 2, `${linha.nome}: o ícone da seção e a seta`);
    assert.ok(linha.altura >= 48, `${linha.nome}: toque de ${linha.altura} px`);
    assert.equal(linha.largura, 501);
  }
  // Nada passa da largura da tela.
  assert.equal(
    await pagina.locator('dialog[open] .tela-corpo').evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  );
  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: cada seção abre com a seta de voltar e com o botão voltar do Android', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);

  for (const [id, nome] of SECOES) {
    // A seta da barra volta para a lista.
    await entrarNaSecao(pagina, id);
    assert.equal(await titulo(pagina), nome);
    assert.equal(await pagina.locator('.ajuste-lista').count(), 0);
    // Nada passa da largura, nem da tela da seção nem da página dentro dela.
    assert.deepEqual(
      await pagina.evaluate(() => {
        const cabe = (el) => el.scrollWidth <= el.clientWidth;
        return [
          cabe(document.querySelector('dialog[open] .tela-corpo')),
          cabe(document.querySelector('dialog[open] .ajuste-pagina')),
        ];
      }),
      [true, true],
      `${nome}: passa da largura`,
    );
    await voltarParaLista(pagina);
    assert.equal(await titulo(pagina), 'Ajustes');

    // O botão voltar do Android também volta para a lista, sem sair dos Ajustes nem do app.
    await entrarNaSecao(pagina, id);
    assert.equal(await titulo(pagina), nome);
    await voltarDoAndroid(pagina);
    await emListaAberta(pagina);
    assert.equal(await titulo(pagina), 'Ajustes');
    assert.equal(await pagina.locator('dialog[open]').count(), 1);
  }

  // Na lista, a seta e o botão voltar do Android fecham os Ajustes.
  await botao(pagina, 'Voltar').tap();
  await semTelas(pagina);
  await assentado(pagina);
  await abrirAjustes(pagina);
  await voltarDoAndroid(pagina);
  await semTelas(pagina);
  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: o voltar do Android fecha primeiro o que está por cima da seção', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);
  await entrarNaSecao(pagina, 'dados');
  await pagina.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await botao(pagina, 'Colar para restaurar').tap();
  await visivel(pagina.getByLabel('Texto do backup'));
  // Colar para restaurar fecha os Ajustes (como sempre fez) e abre só a folha de restauração.
  assert.equal(await pagina.locator('dialog[open]').count(), 1);
  await voltarDoAndroid(pagina);
  await semTelas(pagina);
  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: o resumo de cada linha muda com o valor, e o valor fica gravado onde o app guarda', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await pagina.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await abrirAjustes(pagina);
  const resumo = (id) => resumoDaSecao(pagina, id);
  const avisos = async () => (await dados(pagina)).avisosDoDia;
  const lembretes = async () => (await dados(pagina)).lembretes;

  // Aparência: o tema escolhido, na preferência do aparelho.
  await naSecao(pagina, 'aparencia', () => pagina.getByRole('radio', { name: 'Claro' }).tap());
  await gravadoIgual(() => lerSalvo(pagina, 'foco:tema'), 'claro');
  assert.equal(await resumo('aparencia'), 'Claro');

  // Notificações: a conta acompanha cada interruptor, e desligar os lembretes desliga todas. Cada
  // toque muda uma chave só, e o objeto inteiro dos avisos prova qual.
  assert.equal(await resumo('notificacoes'), '4 ligadas');
  await naSecao(pagina, 'notificacoes', () =>
    pagina.getByRole('switch', { name: /Rotina no relógio/ }).tap(),
  );
  await gravadoIgual(avisos, { manha: true, noite: true, rotina: true, habitos: true });
  await gravadoIgual(lembretes, true);
  assert.equal(await resumo('notificacoes'), '5 ligadas');
  await naSecao(pagina, 'notificacoes', () => pagina.getByRole('switch', { name: /Resumo da manhã/ }).tap());
  await gravadoIgual(avisos, { manha: false, noite: true, rotina: true, habitos: true });
  assert.equal(await resumo('notificacoes'), '4 ligadas');
  await naSecao(pagina, 'notificacoes', () => pagina.getByRole('switch', { name: /Revisão da noite/ }).tap());
  await gravadoIgual(avisos, { manha: false, noite: false, rotina: true, habitos: true });
  await naSecao(pagina, 'notificacoes', () =>
    pagina.getByRole('switch', { name: /Lembrete dos hábitos/ }).tap(),
  );
  await gravadoIgual(avisos, { manha: false, noite: false, rotina: true, habitos: false });
  assert.equal(await resumo('notificacoes'), '2 ligadas');
  await naSecao(pagina, 'notificacoes', () =>
    pagina.getByRole('switch', { name: 'Lembretes ligados' }).tap(),
  );
  await gravadoIgual(lembretes, false);
  await gravadoIgual(avisos, { manha: false, noite: false, rotina: true, habitos: false });
  assert.equal(await resumo('notificacoes'), 'Desligadas');

  // Pausas: a em curso passa a valer no lugar da próxima, e a lista inteira fica gravada.
  await gravadoIgual(() => pausasSalvas(pagina), [['Férias', '2026-12-21', '2027-01-03']]);
  await naSecao(pagina, 'pausas', async () => {
    await pagina.getByLabel('Nome', { exact: true }).fill('Feriado');
    await pagina.getByLabel('De', { exact: true }).fill('2026-12-12');
    await botao(pagina, 'Adicionar').tap();
    await visivel(pagina.locator('dialog[open] .tarefa', { hasText: 'Feriado' }));
  });
  await gravadoIgual(
    () => pausasSalvas(pagina),
    [
      ['Férias', '2026-12-21', '2027-01-03'],
      ['Feriado', '2026-12-12', '2026-12-12'],
    ],
  );
  assert.equal(await resumo('pausas'), 'Feriado hoje');

  // Agenda e clima: o clima e os calendários ficam na preferência do aparelho (chave própria), e o
  // link e o nome do calendário não entram nos dados salvos nem no backup.
  await gravadoIgual(async () => (await json(pagina, CHAVE_REDE))?.clima ?? false, false);
  await naSecao(pagina, 'agenda', () => pagina.getByRole('switch', { name: /Clima desligado/ }).tap());
  await gravadoIgual(async () => (await json(pagina, CHAVE_REDE))?.clima ?? false, true);
  assert.equal(await resumo('agenda'), 'Nenhum calendário');
  await naSecao(pagina, 'agenda', async () => {
    await pagina.getByLabel('Nome do calendário').fill('Faculdade');
    await pagina.getByLabel('Link iCal').fill(AGENDA);
    await botao(pagina, 'Adicionar calendário').tap();
    await visivel(pagina.getByText('Faculdade (calendar.google.com)'));
  });
  await gravadoIgual(() => calendariosSalvos(pagina), [['Faculdade', AGENDA]]);
  assert.equal(await resumo('agenda'), '1 calendário');
  const textoDosDados = await lerSalvo(pagina, CHAVE);
  assert.equal(textoDosDados.includes('private-abc123'), false);
  assert.equal(textoDosDados.includes('Faculdade'), false);
  await naSecao(pagina, 'agenda', () => pagina.getByRole('button', { name: 'Remover Faculdade' }).tap());
  await gravadoIgual(() => calendariosSalvos(pagina), []);
  assert.equal(await resumo('agenda'), 'Nenhum calendário');

  // Dados: sem cópia, a linha fica só com o nome; copiar grava o dia, fora dos dados e do backup.
  assert.equal(await resumo('dados'), '');
  assert.equal(await lerSalvo(pagina, 'foco:ultima-copia'), null);
  await naSecao(pagina, 'dados', async () => {
    await botao(pagina, 'Copiar dados').tap();
    await porCima(pagina.locator('.aviso').filter({ hasText: 'Dados copiados:' }));
  });
  await gravadoIgual(() => json(pagina, 'foco:ultima-copia'), '2026-12-12');
  assert.equal(await resumo('dados'), 'Copiado em 12/12/2026');
  assert.equal((await lerSalvo(pagina, CHAVE)).includes('ultima-copia'), false);

  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: a sincronia mostra "Sincronizou agora", "Sincronizou há 3 h" e "Sem internet", e grava a marca', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);
  const resumo = () => resumoDaSecao(pagina, 'sincronia');
  const ligada = async () => (await json(pagina, 'foco:sync')).ligada;
  const chamadas = () => pagina.evaluate(() => window.drive.chamadas);
  // O texto da página de Sincronia (role=status) é o da rodada: espera ele chegar ao estado final.
  const situacaoComeca = (inicio) =>
    pagina.waitForFunction(
      (texto) => document.querySelector('[role="status"]')?.textContent.startsWith(texto),
      inicio,
      ESPERA,
    );

  assert.equal(await resumo(), 'Desligada');
  await gravadoIgual(ligada, false);

  // Entrar liga, sincroniza e a linha diz "agora".
  await naSecao(pagina, 'sincronia', async () => {
    await botao(pagina, 'Entrar').tap();
    await visivel(botao(pagina, 'Sincronizar agora'));
    await situacaoComeca('Sincronizado às');
  });
  await gravadoIgual(ligada, true);
  assert.equal(await resumo(), 'Sincronizou agora');

  // Sem rodada pendente, o Drive não recebe chamada nenhuma enquanto o relógio anda 3 h, e a linha
  // passa a dizer há quanto tempo foi a última.
  const antes = await chamadas();
  assert.ok(antes > 0, 'a rodada de entrar falou com o Drive de mentira');
  await pagina.clock.fastForward('03:00:00');
  await naSecao(pagina, 'sincronia', () => visivel(botao(pagina, 'Sincronizar agora')));
  assert.equal(await chamadas(), antes);
  assert.equal(await resumo(), 'Sincronizou há 3 h');

  // Sem internet: a ponte recusa de propósito e a rodada de "Sincronizar agora" falha.
  await pagina.evaluate(() => {
    window.drive.recusar = true;
  });
  await naSecao(pagina, 'sincronia', async () => {
    await botao(pagina, 'Sincronizar agora').tap();
    await situacaoComeca('Sem internet');
  });
  assert.equal(await resumo(), 'Sem internet');
  await gravadoIgual(ligada, true);

  // Sair desliga, e a marca grava isso.
  await naSecao(pagina, 'sincronia', async () => {
    await botao(pagina, 'Sair').tap();
    await visivel(botao(pagina, 'Entrar'));
  });
  await gravadoIgual(ligada, false);
  assert.equal(await resumo(), 'Desligada');

  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: recarregar com uma seção aberta fecha tudo e mantém os valores e o voltar do Android', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await pagina.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await abrirAjustes(pagina);

  // Valores mudados em cinco seções.
  await naSecao(pagina, 'aparencia', () => pagina.getByRole('radio', { name: 'Claro' }).tap());
  await naSecao(pagina, 'notificacoes', async () => {
    await pagina.getByRole('switch', { name: /Rotina no relógio/ }).tap();
    await pagina.getByRole('switch', { name: /Resumo da manhã/ }).tap();
    await pagina.getByRole('switch', { name: /Revisão da noite/ }).tap();
  });
  await naSecao(pagina, 'pausas', async () => {
    await pagina.getByLabel('Nome', { exact: true }).fill('Feriado');
    await pagina.getByLabel('De', { exact: true }).fill('2026-12-12');
    await botao(pagina, 'Adicionar').tap();
    await visivel(pagina.locator('dialog[open] .tarefa', { hasText: 'Feriado' }));
  });
  await naSecao(pagina, 'agenda', async () => {
    await pagina.getByLabel('Nome do calendário').fill('Faculdade');
    await pagina.getByLabel('Link iCal').fill(AGENDA);
    await botao(pagina, 'Adicionar calendário').tap();
    await visivel(pagina.getByText('Faculdade (calendar.google.com)'));
  });
  await naSecao(pagina, 'dados', async () => {
    await botao(pagina, 'Copiar dados').tap();
    await porCima(pagina.locator('.aviso').filter({ hasText: 'Dados copiados:' }));
  });
  const mudadas = [
    ['Aparência', 'Claro'],
    ['Notificações', '3 ligadas'],
    ['Pausas', 'Feriado hoje'],
    ['Agenda e clima', '1 calendário'],
    ['Sincronia', 'Desligada'],
    ['Dados', 'Copiado em 12/12/2026'],
    ['Sobre', 'Versão 0.1.0'],
  ];
  assert.deepEqual(await linhasDaLista(pagina), mudadas);

  // Com uma seção aberta, recarrega.
  await entrarNaSecao(pagina, 'notificacoes');
  const endereco = pagina.url();
  await recarregar(pagina);
  await visivel(pagina.locator('.painel-data'));
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.equal(await botao(pagina, 'Painel').getAttribute('aria-current'), 'page');
  assert.deepEqual(erros, []);

  // Os Ajustes de novo: as sete linhas com os valores que tinham sido mudados.
  await abrirAjustes(pagina);
  assert.deepEqual(await linhasDaLista(pagina), mudadas);

  // Entrar numa seção e voltar do Android: a lista. Voltar de novo: os Ajustes fecham e o app fica.
  await entrarNaSecao(pagina, 'notificacoes');
  await voltarDoAndroid(pagina);
  await emListaAberta(pagina);
  assert.equal(await titulo(pagina), 'Ajustes');
  assert.deepEqual(await linhasDaLista(pagina), mudadas);
  await voltarDoAndroid(pagina);
  await semTelas(pagina);
  assert.equal(pagina.url(), endereco);
  await visivel(pagina.locator('.painel-data'));
  assert.equal(await botao(pagina, 'Painel').getAttribute('aria-current'), 'page');

  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: rótulos de até três palavras em todas as páginas', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);

  const palavras = (texto) => texto.trim().split(/\s+/).length;
  for (const [id, nome] of SECOES) {
    await entrarNaSecao(pagina, id);
    const rotulos = await pagina
      .locator('dialog[open] .ajuste-nome, dialog[open] .botao, dialog[open] label, dialog[open] .segmento')
      .allTextContents();
    for (const rotulo of rotulos) {
      assert.ok(palavras(rotulo) <= 3, `${nome}: "${rotulo}" tem mais de três palavras`);
    }
    await voltarParaLista(pagina);
  }
  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: sem a ponte do Android, as seções que dependem dela dizem Indisponível', async (t) => {
  const { pagina, erros } = await abrirCelular(t, { preparar: semPonte });
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);
  for (const id of ['notificacoes', 'agenda', 'sincronia']) {
    assert.equal(await resumoDaSecao(pagina, id), 'Indisponível');
  }
  assert.equal(await resumoDaSecao(pagina, 'aparencia'), 'Escuro');
  await provarToque(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: a dica de um interruptor fica na linha dele, e o texto muda com a permissão', async (t) => {
  // A dica de dentro do interruptor: o botão do interruptor contém o texto e o texto está dentro da
  // caixa dele, e não solto entre um interruptor e o seguinte.
  const dicaNoInterruptor = (pagina, nomeDoInterruptor) =>
    pagina.getByRole('switch', { name: nomeDoInterruptor }).evaluate((el) => {
      const dica = el.querySelector('.ajuste-sub');
      const linha = el.getBoundingClientRect();
      const texto = dica.getBoundingClientRect();
      return {
        texto: dica.textContent,
        dentro: texto.top >= linha.top && texto.bottom <= linha.bottom,
        soltas: [...el.closest('.ajuste-pagina').querySelectorAll(':scope > .dica')]
          .map((p) => p.textContent)
          .filter((frase) => frase === dica.textContent),
      };
    });

  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);
  await entrarNaSecao(pagina, 'notificacoes');
  assert.deepEqual(await dicaNoInterruptor(pagina, 'Lembretes ligados'), {
    texto: 'Tarefa com horário avisa na hora; só com data, às 9h.',
    dentro: true,
    soltas: [],
  });
  await pagina.getByRole('switch', { name: 'Lembretes ligados' }).tap();
  await visivel(pagina.getByRole('switch', { name: 'Lembretes desligados' }));
  assert.deepEqual(await dicaNoInterruptor(pagina, 'Lembretes desligados'), {
    texto: 'Nenhuma tarefa avisa.',
    dentro: true,
    soltas: [],
  });
  await voltarParaLista(pagina);
  await entrarNaSecao(pagina, 'agenda');
  assert.deepEqual(await dicaNoInterruptor(pagina, /Clima desligado/), {
    texto: 'Clima de São Paulo, pelo Open-Meteo, no alto do Painel.',
    dentro: true,
    soltas: [],
  });
  await provarToque(pagina);
  assert.deepEqual(erros, []);

  // Notificações bloqueadas e ainda não perguntadas: a dica da linha acompanha a permissão.
  const bloqueado = await abrirCelular(t, { preparar: prepararCom('denied') });
  await visivel(bloqueado.pagina.locator('.painel-data'));
  await abrirAjustes(bloqueado.pagina);
  await entrarNaSecao(bloqueado.pagina, 'notificacoes');
  await visivel(bloqueado.pagina.getByRole('switch', { name: /Lembretes ligados/ }));
  await bloqueado.pagina.waitForFunction(
    () => document.querySelector('.ajuste-chave .ajuste-sub').textContent !== '',
    null,
    ESPERA,
  );
  assert.deepEqual(await dicaNoInterruptor(bloqueado.pagina, 'Lembretes ligados'), {
    texto: 'As notificações do Foco estão bloqueadas nas configurações do Android.',
    dentro: true,
    soltas: [],
  });
  assert.equal(await botao(bloqueado.pagina, 'Permitir notificações').isVisible(), false);
  await provarToque(bloqueado.pagina);
  assert.deepEqual(bloqueado.erros, []);

  const perguntar = await abrirCelular(t, { preparar: prepararCom('prompt') });
  await visivel(perguntar.pagina.locator('.painel-data'));
  await abrirAjustes(perguntar.pagina);
  await entrarNaSecao(perguntar.pagina, 'notificacoes');
  await visivel(botao(perguntar.pagina, 'Permitir notificações'));
  assert.deepEqual(await dicaNoInterruptor(perguntar.pagina, 'Lembretes ligados'), {
    texto: 'Falta permitir as notificações.',
    dentro: true,
    soltas: [],
  });
  await provarToque(perguntar.pagina);
  assert.deepEqual(perguntar.erros, []);
});

// Uma margem esquerda e uma direita por página: todo texto solto começa no mesmo x, e toda linha de
// caixas (botão, campo, interruptor) encosta na margem esquerda ou na direita sem passar delas.
// Mede no navegador: o texto pela caixa do conteúdo (Range), a caixa pelo getBoundingClientRect.
function medirAlinhamento() {
  const pagina = document.querySelector('dialog[open] .ajuste-pagina');
  const area = pagina.getBoundingClientRect();
  const estilo = getComputedStyle(pagina);
  const esquerda = area.left + Number.parseFloat(estilo.paddingLeft);
  const direita = area.right - Number.parseFloat(estilo.paddingRight);
  const folga = 0.5;
  const problemas = [];

  // Texto solto: o de botão e de segmento fica dentro da caixa deles, que é conferida como caixa.
  for (const el of pagina.querySelectorAll('*')) {
    if (el.closest('button.botao, .segmento')) continue;
    for (const no of el.childNodes) {
      if (no.nodeType !== Node.TEXT_NODE || !no.textContent.trim()) continue;
      const faixa = document.createRange();
      faixa.selectNodeContents(no);
      const caixa = faixa.getBoundingClientRect();
      if (caixa.width === 0) continue;
      // Rótulo de campo: medido contra o campo, que fica na segunda coluna (a margem vale para o campo).
      const campo = el.matches('label') ? el.querySelector('.entrada') : null;
      const alvo = campo ? campo.getBoundingClientRect().left : esquerda;
      if (Math.abs(caixa.left - alvo) > folga) {
        problemas.push(`texto "${no.textContent.trim()}" começa em ${caixa.left} (esperado ${alvo})`);
      }
    }
  }

  // Caixas, agrupadas por linha (as que se sobrepõem na vertical).
  const caixas = [...pagina.querySelectorAll('.entrada, .botao, .segmentos, .chave')]
    .map((el) => ({ el, caixa: el.getBoundingClientRect() }))
    .filter(({ caixa }) => caixa.width > 0)
    .sort((a, b) => a.caixa.top - b.caixa.top);
  const linhas = [];
  for (const item of caixas) {
    const linha = linhas.at(-1);
    if (linha && item.caixa.top < linha.fundo) {
      linha.itens.push(item);
      linha.fundo = Math.max(linha.fundo, item.caixa.bottom);
    } else {
      linhas.push({ itens: [item], fundo: item.caixa.bottom });
    }
  }
  for (const { itens } of linhas) {
    const inicio = Math.min(...itens.map(({ caixa }) => caixa.left));
    const fim = Math.max(...itens.map(({ caixa }) => caixa.right));
    const nome = itens.map(
      ({ el }) => el.getAttribute('aria-label') || el.textContent.trim() || el.className,
    );
    if (inicio < esquerda - folga || fim > direita + folga) {
      problemas.push(
        `caixa [${nome}] passa da margem: ${inicio} a ${fim} (margens ${esquerda} e ${direita})`,
      );
    } else if (Math.abs(inicio - esquerda) > folga && Math.abs(fim - direita) > folga) {
      problemas.push(
        `caixa [${nome}] não encosta em margem: ${inicio} a ${fim} (margens ${esquerda} e ${direita})`,
      );
    }
  }
  return problemas;
}

test('ajustes: texto e caixas das sete páginas alinham em uma margem esquerda e uma direita, a 501 px', async (t) => {
  const { pagina, erros } = await abrirCelular(t);
  await visivel(pagina.locator('.painel-data'));
  await abrirAjustes(pagina);
  // Com um calendário na lista, a página de Agenda e clima mostra todas as linhas que ela tem.
  await naSecao(pagina, 'agenda', async () => {
    await pagina.getByLabel('Nome do calendário').fill('Faculdade');
    await pagina.getByLabel('Link iCal').fill(AGENDA);
    await botao(pagina, 'Adicionar calendário').tap();
    await visivel(pagina.getByText('Faculdade (calendar.google.com)'));
  });

  const problemas = [];
  for (const [id, nome] of SECOES) {
    await entrarNaSecao(pagina, id);
    assert.equal(await pagina.evaluate(() => window.innerWidth), 501);
    if (id === 'notificacoes') await visivel(pagina.getByRole('switch', { name: /Lembretes ligados/ }));
    for (const problema of await pagina.evaluate(medirAlinhamento)) problemas.push(`${nome}: ${problema}`);
    await voltarParaLista(pagina);
  }
  assert.deepEqual(problemas, []);
  await provarToque(pagina);
  assert.deepEqual(erros, []);
});
