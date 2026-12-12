// Ajustes em seções, a 501 px (Galaxy A36), com toque: a lista com o resumo de cada linha, abrir cada
// seção e voltar (pela seta e pelo botão voltar do Android) e o resumo mudando com o valor. Os
// controles de cada página têm os testes deles em app.test.js e sincronia-drive.test.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, entrarNaSecao, prepararNavegador, resumoDaSecao, visivel } from './apoio.js';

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

// A ponte do Android, de mentira: notificações, rede e conta Google. O Drive de mentira só
// responde que o arquivo ainda não existe e aceita a gravação; qualquer outro endereço falha.
const comAndroid = (contexto) =>
  contexto.addInitScript(() => {
    const ok = () => Promise.resolve();
    window.Capacitor = {
      Plugins: {
        LocalNotifications: {
          registerActionTypes: ok,
          addListener: () => Promise.resolve({ remove: ok }),
          checkPermissions: () => Promise.resolve({ display: 'granted' }),
          requestPermissions: () => Promise.resolve({ display: 'granted' }),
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
          request: ({ url }) => {
            if (!url.startsWith('https://www.googleapis.com/')) return Promise.reject(new Error('sem rede'));
            const busca = url.includes('/drive/v3/files?');
            return Promise.resolve({ status: 200, data: busca ? '{"files":[]}' : '{}' });
          },
        },
      },
    };
  });

const AGORA = new Date('2026-12-12T10:00:00-03:00');
const preparar = async (contexto) => {
  await contexto.clock.install({ time: AGORA });
  await comAndroid(contexto);
};

const salvo = JSON.stringify({
  versao: 5,
  aba: 'painel',
  pausas: [{ id: 'p', nome: 'Férias', de: '2026-12-21', ate: '2027-01-03' }],
});

// O botão voltar do Android: só existe depois que o app pôs a guarda no histórico.
async function voltarDoAndroid(pagina) {
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.goBack();
}

const emListaAberta = (pagina) => pagina.locator('.ajuste-lista').waitFor({ state: 'visible', ...ESPERA });
const semTelas = (pagina) => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
const titulo = (pagina) => pagina.locator('dialog[open] .tela-titulo').textContent();

test('ajustes: a lista traz as sete seções, cada uma com ícone, nome e o resumo, a 501 px', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo, celular: true, preparar });
  await visivel(pagina.locator('.painel-data'));
  await botao(pagina, 'Ajustes').click();
  await emListaAberta(pagina);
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
  assert.deepEqual(erros, []);
});

test('ajustes: cada seção abre com a seta de voltar e com o botão voltar do Android', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo, celular: true, preparar });
  await visivel(pagina.locator('.painel-data'));
  await botao(pagina, 'Ajustes').click();
  await emListaAberta(pagina);

  for (const [id, nome] of SECOES) {
    // A seta da barra volta para a lista.
    await entrarNaSecao(pagina, id);
    assert.equal(await titulo(pagina), nome);
    assert.equal(await pagina.locator('.ajuste-lista').count(), 0);
    await botao(pagina, 'Voltar').click();
    await emListaAberta(pagina);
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
  await botao(pagina, 'Voltar').click();
  await semTelas(pagina);
  await botao(pagina, 'Ajustes').click();
  await emListaAberta(pagina);
  await voltarDoAndroid(pagina);
  await semTelas(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: o voltar do Android fecha primeiro o que está por cima da seção', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo, celular: true, preparar });
  await visivel(pagina.locator('.painel-data'));
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'dados');
  await pagina.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await botao(pagina, 'Colar para restaurar').click();
  await visivel(pagina.getByLabel('Texto do backup'));
  // Colar para restaurar fecha os Ajustes (como sempre fez) e abre só a folha de restauração.
  assert.equal(await pagina.locator('dialog[open]').count(), 1);
  await voltarDoAndroid(pagina);
  await semTelas(pagina);
  assert.deepEqual(erros, []);
});

test('ajustes: o resumo de cada linha muda quando o valor muda', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo, celular: true, preparar });
  await visivel(pagina.locator('.painel-data'));
  await pagina.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await botao(pagina, 'Ajustes').click();
  await emListaAberta(pagina);
  const voltar = async () => {
    await botao(pagina, 'Voltar').click();
    await emListaAberta(pagina);
  };

  // Aparência: o tema escolhido.
  await entrarNaSecao(pagina, 'aparencia');
  await pagina.getByRole('radio', { name: 'Claro' }).click();
  await voltar();
  assert.equal(await resumoDaSecao(pagina, 'aparencia'), 'Claro');

  // Notificações: a conta acompanha cada interruptor, e desligar os lembretes desliga todas.
  assert.equal(await resumoDaSecao(pagina, 'notificacoes'), '4 ligadas');
  await entrarNaSecao(pagina, 'notificacoes');
  await pagina.getByRole('switch', { name: /Rotina no relógio/ }).click();
  await voltar();
  assert.equal(await resumoDaSecao(pagina, 'notificacoes'), '5 ligadas');
  await entrarNaSecao(pagina, 'notificacoes');
  await pagina.getByRole('switch', { name: /Resumo da manhã/ }).click();
  await voltar();
  assert.equal(await resumoDaSecao(pagina, 'notificacoes'), '4 ligadas');
  await entrarNaSecao(pagina, 'notificacoes');
  await pagina.getByRole('switch', { name: 'Lembretes ligados' }).click();
  await voltar();
  assert.equal(await resumoDaSecao(pagina, 'notificacoes'), 'Desligadas');

  // Pausas: a em curso passa a valer no lugar da próxima.
  await entrarNaSecao(pagina, 'pausas');
  await pagina.getByLabel('Nome', { exact: true }).fill('Feriado');
  await pagina.getByLabel('De', { exact: true }).fill('2026-12-12');
  await botao(pagina, 'Adicionar').click();
  await visivel(pagina.locator('dialog[open] .tarefa', { hasText: 'Feriado' }));
  await voltar();
  assert.equal(await resumoDaSecao(pagina, 'pausas'), 'Feriado hoje');

  // Agenda e clima: quantos calendários.
  await entrarNaSecao(pagina, 'agenda');
  await pagina.getByLabel('Nome do calendário').fill('Faculdade');
  await pagina.getByLabel('Link iCal').fill(AGENDA);
  await botao(pagina, 'Adicionar calendário').click();
  await visivel(pagina.getByText('Faculdade (calendar.google.com)'));
  await voltar();
  assert.equal(await resumoDaSecao(pagina, 'agenda'), '1 calendário');

  // Sincronia: entrar liga e mostra há quanto tempo sincronizou.
  await entrarNaSecao(pagina, 'sincronia');
  await botao(pagina, 'Entrar').click();
  await visivel(botao(pagina, 'Sincronizar agora'));
  await voltar();
  assert.equal(await resumoDaSecao(pagina, 'sincronia'), 'Sincronizou agora');
  await pagina.clock.fastForward('03:00:00');
  await entrarNaSecao(pagina, 'sincronia');
  await voltar();
  assert.match(await resumoDaSecao(pagina, 'sincronia'), /^Sincronizou há 3 h$|^Sem internet$/);

  // Dados: sem cópia, a linha fica só com o nome; copiar grava o dia.
  assert.equal(await resumoDaSecao(pagina, 'dados'), '');
  await entrarNaSecao(pagina, 'dados');
  await botao(pagina, 'Copiar dados').click();
  await visivel(pagina.getByText(/^Dados copiados:/));
  await voltar();
  assert.match(await resumoDaSecao(pagina, 'dados'), /^Copiado em \d{2}\/\d{2}\/\d{4}$/);
  // A data da cópia é do aparelho: não entra nos dados nem no backup.
  assert.equal(
    JSON.stringify(JSON.parse(await pagina.evaluate((c) => localStorage.getItem(c), CHAVE))).includes(
      'ultima-copia',
    ),
    false,
  );
  assert.deepEqual(erros, []);
});

test('ajustes: rótulos de até três palavras em todas as páginas', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo, celular: true, preparar });
  await visivel(pagina.locator('.painel-data'));
  await botao(pagina, 'Ajustes').click();
  await emListaAberta(pagina);

  const palavras = (texto) => texto.trim().split(/\s+/).length;
  for (const [id, nome] of SECOES) {
    await entrarNaSecao(pagina, id);
    const rotulos = await pagina
      .locator('dialog[open] .ajuste-nome, dialog[open] .botao, dialog[open] label, dialog[open] .segmento')
      .allTextContents();
    for (const rotulo of rotulos) {
      assert.ok(palavras(rotulo) <= 3, `${nome}: "${rotulo}" tem mais de três palavras`);
    }
    await botao(pagina, 'Voltar').click();
    await emListaAberta(pagina);
  }
  assert.deepEqual(erros, []);
});

test('ajustes: sem a ponte do Android, as seções que dependem dela dizem Indisponível', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  await visivel(pagina.locator('.painel-data'));
  await botao(pagina, 'Ajustes').click();
  await emListaAberta(pagina);
  for (const id of ['notificacoes', 'agenda', 'sincronia']) {
    assert.equal(await resumoDaSecao(pagina, id), 'Indisponível');
  }
  assert.equal(await resumoDaSecao(pagina, 'aparencia'), 'Escuro');
  assert.deepEqual(erros, []);
});
