// Alarmes com grupos, no app de verdade: o bloco do Painel, a tela "Alarmes" (grupos, alarmes,
// sequência, chaves), o "uma vez" que vence, o plano de notificações e o dado em v11 que passa a v12.
// O relógio fica no domingo, 13/12/2026, às 08:00 (fuso de São Paulo).

import { test } from 'node:test';
import assert from 'node:assert/strict';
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

const abrir = prepararNavegador();

const AGORA = new Date('2026-12-13T08:00:00-03:00');
const comRelogio = (contexto) => contexto.clock.install({ time: AGORA });

// O plugin de notificações de mentira: guarda o que o app agenda e cancela em
// window.sistemaDeLembretes, e deixa a pessoa "tocar" numa notificação (window.acoesDeLembretes).
// permissoes: a permissão de notificações no começo (inicial) e a que vale depois que o app pede (aoPedir).
const comRelogioELembretes = async (contexto, { inicial = 'granted', aoPedir = 'granted' } = {}) => {
  await comRelogio(contexto);
  await contexto.addInitScript(
    (permissoes) => {
      window.permissaoDeLembretes = permissoes.inicial;
      const sistema = { pendentes: [] };
      window.sistemaDeLembretes = sistema;
      const acoes = { ouvinte: null };
      acoes.tocar = (notification) => acoes.ouvinte({ actionId: 'tap', notification });
      window.acoesDeLembretes = acoes;
      window.Capacitor = {
        Plugins: {
          LocalNotifications: {
            registerActionTypes: () => Promise.resolve(),
            addListener: (_evento, ouvinte) => {
              acoes.ouvinte = ouvinte;
              return Promise.resolve({ remove: () => Promise.resolve() });
            },
            checkPermissions: () => Promise.resolve({ display: window.permissaoDeLembretes }),
            requestPermissions: () => {
              window.permissaoDeLembretes = permissoes.aoPedir;
              return Promise.resolve({ display: window.permissaoDeLembretes });
            },
            getPending: () => Promise.resolve({ notifications: sistema.pendentes.map(({ id }) => ({ id })) }),
            cancel: ({ notifications }) => {
              const ids = new Set(notifications.map((n) => n.id));
              sistema.pendentes = sistema.pendentes.filter((n) => !ids.has(n.id));
              return Promise.resolve();
            },
            schedule: ({ notifications }) => {
              sistema.pendentes.push(...notifications);
              return Promise.resolve({ notifications: notifications.map(({ id }) => ({ id })) });
            },
          },
        },
      };
    },
    { inicial, aoPedir },
  );
};

const painelVazio = JSON.stringify({ versao: 12, aba: 'painel' });
const salvo = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));

// ------------------------------------------------------------------ apoio

const blocoDoAlarme = (pagina) => pagina.locator('[data-bloco="alarme"]');
const tela = (pagina) => pagina.locator('dialog.tela-alarmes');
const folha = (pagina, titulo) =>
  pagina.locator('dialog.folha', { has: pagina.getByRole('heading', { name: titulo, exact: true }) });
// A chave pelo nome, que não traz o estado; com "ligada", só a que está nesse estado (aria-checked).
const chaveDe = (pagina, nome, ligada) =>
  pagina.getByRole('switch', {
    name: nome,
    exact: true,
    ...(ligada === undefined ? {} : { checked: ligada }),
  });

// Espera o texto exato de um elemento (o desenho acontece depois do toque, não na hora).
const textoDe = (pagina, seletor, esperado) =>
  pagina.waitForFunction(
    ([s, t]) => document.querySelector(s)?.textContent === t,
    [seletor, esperado],
    ESPERA,
  );

// O foco está no elemento de data-chave dado (os botões da tela marcam o ponto de retorno do foco).
const focoEm = (pagina, chaveDoFoco) =>
  pagina.waitForFunction((c) => document.activeElement?.dataset.chave === c, chaveDoFoco, ESPERA);

async function abrirATela(pagina) {
  await blocoDoAlarme(pagina).getByRole('button').click();
  await visivel(tela(pagina));
}

async function fecharATela(pagina) {
  await tela(pagina).getByRole('button', { name: 'Voltar', exact: true }).click();
  await pagina.waitForFunction(() => !document.querySelector('dialog.tela-alarmes'), null, ESPERA);
}

async function salvarFolha(pagina, titulo, rotulo = 'Salvar') {
  const aberta = folha(pagina, titulo);
  await aberta.getByRole('button', { name: rotulo, exact: true }).click();
  await aberta.waitFor({ state: 'detached', ...ESPERA });
}

async function novoGrupo(pagina, nome) {
  await botao(pagina, 'Novo grupo').click();
  await folha(pagina, 'Novo grupo').getByLabel('Nome').fill(nome);
  await salvarFolha(pagina, 'Novo grupo', 'Criar');
}

const cabecalhoDoGrupo = (pagina, nome) => pagina.locator('.alarmes-grupo-abrir', { hasText: nome });
const linhaDoAlarme = (pagina, hora) => pagina.locator('.alarmes-linha', { hasText: hora });

// Do grupo aberto: "Adicionar alarme" com hora, rótulo e o atalho de dias.
async function adicionarAlarme(pagina, { hora, rotulo = '', dias = null }) {
  const aberta = folha(pagina, 'Novo alarme');
  await aberta.getByLabel('Hora').fill(hora);
  if (rotulo) await aberta.getByLabel('Rótulo').fill(rotulo);
  if (dias) await aberta.getByRole('button', { name: dias, exact: true }).click();
  await salvarFolha(pagina, 'Novo alarme');
}

// ------------------------------------------------------------ grupos e Painel

test('grupos, alarmes e sequência: o Painel mostra o próximo, a chave do grupo cala e devolve, editar e excluir', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: painelVazio, preparar: comRelogio });

  // a. Sem alarme o Painel diz isso, e o toque no bloco abre a tela.
  await visivel(blocoDoAlarme(pagina));
  assert.equal(
    await blocoDoAlarme(pagina).locator('.painel-alarme-linha').textContent(),
    'Nenhum alarme ligado',
  );
  await abrirATela(pagina);
  assert.equal(await tela(pagina).locator('.alarmes-proximo').textContent(), 'Nenhum alarme ligado');
  assert.match(await tela(pagina).textContent(), /chega como notificação e pode atrasar alguns minutos/);

  // b. O grupo "Facul" com um alarme de segunda a sexta: o primeiro é amanhã (segunda), 18:30.
  await novoGrupo(pagina, 'Facul');
  await visivel(chaveDe(pagina, 'Grupo Facul', true));
  // O nome da chave é só o nome; o estado fica no aria-checked.
  assert.equal(await pagina.getByRole('switch', { name: /ligado|desligado/ }).count(), 0);
  assert.equal(await chaveDe(pagina, 'Grupo Facul').getAttribute('aria-checked'), 'true');
  await cabecalhoDoGrupo(pagina, 'Facul').click();
  await folha(pagina, 'Grupo').getByRole('button', { name: 'Adicionar alarme', exact: true }).click();
  assert.equal(
    await folha(pagina, 'Novo alarme')
      .getByLabel('Grupo')
      .evaluate((el) => el.selectedOptions[0].textContent),
    'Facul',
  );
  await adicionarAlarme(pagina, { hora: '18:30', rotulo: 'Aula', dias: 'Seg a sex' });
  await visivel(linhaDoAlarme(pagina, '18:30').getByText('Dias úteis'));
  assert.equal(await tela(pagina).locator('.alarmes-proximo').textContent(), 'Próximo: amanhã 18:30 · Aula');
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha b', 'amanhã, 18:30');
  assert.equal(await blocoDoAlarme(pagina).locator('.painel-alarme-linha small').textContent(), 'Facul');

  // c. Sequência 06:00, a cada 10 min, 3 vezes, no grupo "Trabalho": nascem 3 alarmes e a prévia mostra as horas.
  await novoGrupo(pagina, 'Trabalho');
  await cabecalhoDoGrupo(pagina, 'Trabalho').click();
  await folha(pagina, 'Grupo').getByRole('button', { name: 'Adicionar sequência', exact: true }).click();
  const sequencia = folha(pagina, 'Nova sequência');
  await sequencia.getByLabel('Primeira hora').fill('06:00');
  await sequencia.getByLabel('Rótulo').fill('Acordar');
  assert.equal(await sequencia.locator('.alarmes-previa').textContent(), '06:00 · 06:10 · 06:20');
  await salvarFolha(pagina, 'Nova sequência', 'Criar');
  const doTrabalho = pagina.locator('[data-grupo]', { has: cabecalhoDoGrupo(pagina, 'Trabalho') });
  assert.deepEqual(await doTrabalho.locator('.alarmes-hora').allTextContents(), ['06:00', '06:10', '06:20']);
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha b', 'amanhã, 06:00');
  assert.equal(
    await blocoDoAlarme(pagina).locator('.painel-alarme-depois').textContent(),
    'depois 06:10 · 06:20',
  );

  // d. Desligar um alarme e depois o grupo: o Painel passa ao outro grupo. Religar o grupo devolve cada
  // alarme como estava: o que estava desligado continua desligado.
  await chaveDe(pagina, 'Alarme 06:10 Acordar', true).click();
  await visivel(chaveDe(pagina, 'Alarme 06:10 Acordar', false));
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-depois', 'depois 06:20');
  await chaveDe(pagina, 'Grupo Trabalho', true).click();
  await visivel(chaveDe(pagina, 'Grupo Trabalho', false));
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha b', 'amanhã, 18:30');
  assert.equal(await blocoDoAlarme(pagina).locator('.painel-alarme-depois').count(), 0);
  // Com o grupo desligado, as chaves dos alarmes continuam mostrando o estado de cada um, mas
  // apagadas como o resto da linha; a chave do grupo e as dos outros grupos não mudam.
  assert.equal(await chaveDe(pagina, 'Alarme 06:00 Acordar', true).getAttribute('aria-checked'), 'true');
  assert.equal(await chaveDe(pagina, 'Alarme 06:10 Acordar', false).getAttribute('aria-checked'), 'false');
  const opacidade = (nome) => chaveDe(pagina, nome).evaluate((el) => getComputedStyle(el).opacity);
  assert.equal(await opacidade('Alarme 06:00 Acordar'), '0.5');
  assert.equal(await opacidade('Alarme 06:10 Acordar'), '0.5');
  assert.equal(await opacidade('Grupo Trabalho'), '1');
  assert.equal(await opacidade('Alarme 18:30 Aula'), '1');
  await chaveDe(pagina, 'Grupo Trabalho', false).click();
  await visivel(chaveDe(pagina, 'Grupo Trabalho', true));
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha b', 'amanhã, 06:00');
  assert.equal(await blocoDoAlarme(pagina).locator('.painel-alarme-depois').textContent(), 'depois 06:20');
  await visivel(chaveDe(pagina, 'Alarme 06:10 Acordar', false));
  assert.equal(
    await chaveDe(pagina, 'Alarme 06:00 Acordar').evaluate((el) => getComputedStyle(el).opacity),
    '1',
  );

  // e. Editar a hora de um alarme; excluir outro (com o desfazer); excluir o grupo mostra a contagem
  // e leva os alarmes dele.
  await linhaDoAlarme(pagina, '06:20').locator('.alarmes-linha-abrir').click();
  await folha(pagina, 'Editar alarme').getByLabel('Hora').fill('06:25');
  await salvarFolha(pagina, 'Editar alarme');
  await visivel(linhaDoAlarme(pagina, '06:25'));
  assert.equal(await linhaDoAlarme(pagina, '06:20').count(), 0);
  const excluirDas0600 = async () => {
    await linhaDoAlarme(pagina, '06:00').locator('.alarmes-linha-abrir').click();
    await folha(pagina, 'Editar alarme').getByRole('button', { name: 'Excluir', exact: true }).click();
    await folha(pagina, 'Editar alarme').waitFor({ state: 'detached', ...ESPERA });
    await visivel(pagina.locator('.aviso', { hasText: 'Alarme excluído' }));
    assert.equal(await linhaDoAlarme(pagina, '06:00').count(), 0);
  };
  const antesDeExcluir = (await salvo(pagina)).alarmes;
  const das0600 = antesDeExcluir.find((a) => a.hora === '06:00');
  await excluirDas0600();
  assert.equal((await salvo(pagina)).alarmes.length, 3);
  // Depois de excluir o foco não fica solto: vai para "Novo alarme".
  await focoEm(pagina, 'novo-alarme');
  // Desfazer devolve o alarme à posição de antes e leva o foco para a chave dele.
  await pagina.locator('.aviso').getByRole('button', { name: 'Desfazer', exact: true }).click();
  await visivel(linhaDoAlarme(pagina, '06:00'));
  await focoEm(pagina, `chave-alarme:${das0600.id}`);
  assert.deepEqual(
    (await salvo(pagina)).alarmes.map((a) => a.id),
    antesDeExcluir.map((a) => a.id),
  );
  await excluirDas0600();
  assert.equal((await salvo(pagina)).alarmes.length, 3);

  await cabecalhoDoGrupo(pagina, 'Trabalho').click();
  await folha(pagina, 'Grupo').getByRole('button', { name: 'Excluir grupo', exact: true }).click();
  await visivel(folha(pagina, 'Excluir o grupo "Trabalho" e os 2 alarmes dele?'));
  await folha(pagina, 'Excluir o grupo "Trabalho" e os 2 alarmes dele?')
    .getByRole('button', { name: 'Excluir', exact: true })
    .click();
  await pagina.waitForFunction(() => !document.querySelector('dialog.folha'), null, ESPERA);
  assert.equal(await cabecalhoDoGrupo(pagina, 'Trabalho').count(), 0);
  await focoEm(pagina, 'novo-grupo');
  const guardado = await salvo(pagina);
  assert.deepEqual(
    guardado.gruposDeAlarme.map((g) => g.nome),
    ['Facul'],
  );
  assert.deepEqual(
    guardado.alarmes.map((a) => [a.hora, a.rotulo, a.grupoId === guardado.gruposDeAlarme[0].id]),
    [['18:30', 'Aula', true]],
  );

  // g. Recarregar mantém os grupos e os alarmes.
  await fecharATela(pagina);
  await pagina.waitForFunction(() => window.history.state?.folha !== true, null, ESPERA);
  await pagina.reload();
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha b', 'amanhã, 18:30');
  await abrirATela(pagina);
  await visivel(cabecalhoDoGrupo(pagina, 'Facul'));
  await visivel(linhaDoAlarme(pagina, '18:30').getByText('Dias úteis'));
  assert.deepEqual(erros, []);
});

// ---------------------------------------------------------------- "uma vez"

test('"uma vez": hoje, vence e aparece desligado; mudar só o rótulo não religa; ligar de novo é amanhã', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: painelVazio, preparar: comRelogio });

  await abrirATela(pagina);
  await botao(pagina, 'Novo alarme').click();
  await adicionarAlarme(pagina, { hora: '09:00', rotulo: 'Remédio' });
  await visivel(linhaDoAlarme(pagina, '09:00').getByText('Hoje'));
  await visivel(chaveDe(pagina, 'Alarme 09:00 Remédio', true));
  await visivel(pagina.locator('.alarmes-grupo', { hasText: 'Sem grupo' }));
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha b', '09:00');

  // O relógio passa das 09:00: a tela se atualiza sozinha e a chave aparece desligada.
  await pagina.clock.fastForward('01:30:00');
  await visivel(chaveDe(pagina, 'Alarme 09:00 Remédio', false));
  await visivel(linhaDoAlarme(pagina, '09:00').getByText('Uma vez', { exact: true }));
  // O Painel, por baixo da tela, se atualiza quando ela fecha.
  await fecharATela(pagina);
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha', 'Nenhum alarme ligado');
  await abrirATela(pagina);

  // Mudar só o rótulo não o religa nem muda a data.
  const antes = (await salvo(pagina)).alarmes[0];
  await linhaDoAlarme(pagina, '09:00').locator('.alarmes-linha-abrir').click();
  await folha(pagina, 'Editar alarme').getByLabel('Rótulo').fill('Vitamina');
  await salvarFolha(pagina, 'Editar alarme');
  await visivel(chaveDe(pagina, 'Alarme 09:00 Vitamina', false));
  const depois = (await salvo(pagina)).alarmes[0];
  assert.deepEqual({ ...depois, rotulo: antes.rotulo }, antes);

  // Ligar de novo leva para amanhã.
  await chaveDe(pagina, 'Alarme 09:00 Vitamina', false).click();
  await visivel(chaveDe(pagina, 'Alarme 09:00 Vitamina', true));
  await visivel(linhaDoAlarme(pagina, '09:00').getByText('Amanhã', { exact: true }));
  await textoDe(pagina, '[data-bloco="alarme"] .painel-alarme-linha b', 'amanhã, 09:00');
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------- notificações

test('com o plugin de notificações: o alarme é agendado, o grupo desligado não, e a chave Lembretes avisa na tela', async (t) => {
  const seed = JSON.stringify({
    versao: 12,
    aba: 'painel',
    gruposDeAlarme: [{ id: 'g1', nome: 'Facul', ligado: true }],
    alarmes: [
      {
        id: 'a1',
        grupoId: 'g1',
        rotulo: 'Prova',
        hora: '18:30',
        dias: [1, 2, 3, 4, 5],
        data: null,
        ligado: true,
      },
      // Todos os dias às 09:00: a de hoje ainda vem (são 08:00); serve ao caso da hora editada.
      {
        id: 'a2',
        grupoId: null,
        rotulo: 'Remédio',
        hora: '09:00',
        dias: [0, 1, 2, 3, 4, 5, 6],
        data: null,
        ligado: true,
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo: seed, preparar: comRelogioELembretes });
  const semAvisoNoPainel = '[data-bloco="alarme"] .painel-alarme-sem-aviso';
  const horasDoRemedio = () =>
    pagina.evaluate(() =>
      window.sistemaDeLembretes.pendentes
        .filter((n) => n.title === 'Remédio')
        .map((n) => new Date(n.schedule.at).toISOString())
        .sort(),
    );

  const agendados = () =>
    pagina.evaluate(() =>
      window.sistemaDeLembretes.pendentes
        .filter((n) => n.title === 'Prova')
        .map((n) => [n.schedule.at, n.body, n.extra.tipo]),
    );
  const esperar = (quantos) =>
    pagina.waitForFunction(
      (n) => window.sistemaDeLembretes.pendentes.filter((x) => x.title === 'Prova').length === n,
      quantos,
      ESPERA,
    );

  // De segunda (14) a sexta (18) às 18:30 em São Paulo, com o grupo no corpo.
  await esperar(5);
  const lista = await agendados();
  assert.deepEqual(lista[0], [
    new Date('2026-12-14T18:30:00-03:00').toISOString(),
    '18:30 · Facul',
    'alarme',
  ]);
  assert.deepEqual(
    lista.map(([quando]) => quando).sort(),
    ['14', '15', '16', '17', '18'].map((dia) => new Date(`2026-12-${dia}T18:30:00-03:00`).toISOString()),
  );
  // O bloco do próximo aviso não mostra o alarme; com os lembretes ligados o bloco do alarme não avisa nada.
  assert.equal(
    (await pagina.locator('[data-bloco="aviso"]').allTextContents()).join('').includes('Prova'),
    false,
  );
  assert.equal(await pagina.locator(semAvisoNoPainel).count(), 0);

  // Grupo desligado: nada do alarme fica agendado.
  await abrirATela(pagina);
  assert.equal(await tela(pagina).locator('.alarmes-aviso').isVisible(), false);
  await chaveDe(pagina, 'Grupo Facul', true).click();
  await esperar(0);
  await chaveDe(pagina, 'Grupo Facul', false).click();
  await esperar(5);
  await fecharATela(pagina);

  // Lembretes desligados em Ajustes > Notificações: a tela, aberta pela linha "Alarmes", avisa.
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'notificacoes');
  await pagina.getByRole('switch', { name: 'Lembretes ligados' }).click();
  await visivel(pagina.getByRole('switch', { name: 'Lembretes desligados' }));
  await esperar(0);
  // O Painel, por baixo dos Ajustes, acompanha a chave na hora, sem passar pela tela "Alarmes" e sem
  // o relógio andar: desligada mostra a linha, religada tira.
  await fecharAjustes(pagina);
  await visivel(pagina.locator(semAvisoNoPainel));
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'notificacoes');
  await pagina.getByRole('switch', { name: 'Lembretes desligados' }).click();
  await visivel(pagina.getByRole('switch', { name: 'Lembretes ligados' }));
  await fecharAjustes(pagina);
  await pagina.locator(semAvisoNoPainel).waitFor({ state: 'detached', ...ESPERA });
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'notificacoes');
  await pagina.getByRole('switch', { name: 'Lembretes ligados' }).click();
  await visivel(pagina.getByRole('switch', { name: 'Lembretes desligados' }));
  await esperar(0);
  await pagina.locator('.ajuste-alarmes').click();
  await visivel(tela(pagina).getByText('Notificações desligadas: os alarmes não avisam'));
  // Ao fechar a tela o Painel se redesenha: o bloco do alarme diz que nada vai avisar.
  await fecharATela(pagina);
  await pagina.waitForFunction(
    (seletor) => document.querySelector(seletor)?.textContent === 'Notificações desligadas',
    semAvisoNoPainel,
    ESPERA,
  );
  await pagina.locator('.ajuste-alarmes').click();
  await visivel(tela(pagina).getByText('Notificações desligadas: os alarmes não avisam'));
  await tela(pagina).getByRole('button', { name: 'Ligar', exact: true }).click();
  await tela(pagina)
    .locator('.alarmes-aviso')
    .waitFor({ state: 'hidden', ...ESPERA });
  await esperar(5);

  // Mudar a hora de um alarme com dias para um horário de hoje que já passou cancela o aviso antigo
  // de hoje (o das 09:00) e agenda a hora nova a partir de amanhã.
  const hoje0900 = new Date('2026-12-13T09:00:00-03:00').toISOString();
  assert.ok((await horasDoRemedio()).includes(hoje0900));
  await linhaDoAlarme(pagina, '09:00').locator('.alarmes-linha-abrir').click();
  await folha(pagina, 'Editar alarme').getByLabel('Hora').fill('07:00');
  await salvarFolha(pagina, 'Editar alarme');
  await pagina.waitForFunction(
    (velho) =>
      !window.sistemaDeLembretes.pendentes.some(
        (n) => n.title === 'Remédio' && new Date(n.schedule.at).toISOString() === velho,
      ),
    hoje0900,
    ESPERA,
  );
  const depoisDeEditar = await horasDoRemedio();
  assert.ok(depoisDeEditar.includes(new Date('2026-12-14T07:00:00-03:00').toISOString()));
  assert.equal(depoisDeEditar.includes(new Date('2026-12-13T07:00:00-03:00').toISOString()), false);

  // Tocar na notificação do alarme abre o Painel.
  await fecharATela(pagina);
  await pagina.waitForFunction((seletor) => !document.querySelector(seletor), semAvisoNoPainel, ESPERA);
  await pagina.getByRole('button', { name: 'Voltar', exact: true }).click();
  await pagina.getByRole('button', { name: 'Voltar', exact: true }).click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  await botao(pagina, 'Tarefas').click();
  await pagina.waitForFunction(() => document.title === 'Tarefas - Foco', null, ESPERA);
  await pagina.evaluate(() =>
    window.acoesDeLembretes.tocar({ extra: { tipo: 'alarme', dia: '2026-12-14', habitoId: null } }),
  );
  await pagina.waitForFunction(() => document.title === 'Painel - Foco', null, ESPERA);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------ Ajustes e Alarmes, um por cima do outro

test('Ajustes e Alarmes nunca empilham; a tela acompanha o relógio pelos Ajustes e o aviso mantém o foco', async (t) => {
  const seed = JSON.stringify({
    versao: 12,
    aba: 'painel',
    alarmes: [
      {
        id: 'u1',
        grupoId: null,
        rotulo: 'Remédio',
        hora: '09:00',
        dias: [],
        data: '2026-12-13',
        ligado: true,
      },
    ],
  });
  const { pagina, erros } = await abrir(t, {
    salvo: seed,
    preparar: (contexto) => comRelogioELembretes(contexto, { inicial: 'prompt', aoPedir: 'denied' }),
  });
  const abertas = (seletor) => pagina.locator(seletor).count();
  // O maior número de telas de cada tipo abertas ao mesmo tempo, do início ao fim.
  await pagina.evaluate(() => {
    window.maximoDeTelas = { ajustes: 0, alarmes: 0 };
    new MutationObserver(() => {
      for (const [tipo, seletor] of [
        ['ajustes', 'dialog.tela-ajustes'],
        ['alarmes', 'dialog.tela-alarmes'],
      ]) {
        const n = document.querySelectorAll(seletor).length;
        window.maximoDeTelas[tipo] = Math.max(window.maximoDeTelas[tipo], n);
      }
    }).observe(document.body, { childList: true });
  });
  const semTela = (seletor) => pagina.waitForFunction((s) => !document.querySelector(s), seletor, ESPERA);

  // Ajustes > Notificações > Alarmes, com a permissão ainda por pedir: o aviso tem o botão "Permitir".
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'notificacoes');
  await pagina.locator('.ajuste-alarmes').click();
  await visivel(tela(pagina));
  await visivel(chaveDe(pagina, 'Alarme 09:00 Remédio', true));
  const permitir = tela(pagina).getByRole('button', { name: 'Permitir', exact: true });
  await visivel(permitir);

  // O relógio passa das 09:00 com a tela aberta por cima dos Ajustes: ela se atualiza. O redesenho
  // não recria a caixa do aviso nem o botão, e o foco fica nele.
  await permitir.focus();
  await pagina.evaluate(() => {
    window.antes = [
      document.querySelector('.alarmes-aviso'),
      document.querySelector('[data-chave="aviso-acao"]'),
    ];
  });
  await pagina.clock.fastForward('01:30:00');
  await visivel(chaveDe(pagina, 'Alarme 09:00 Remédio', false));
  assert.equal(
    await pagina.evaluate(
      () =>
        document.querySelector('.alarmes-aviso') === window.antes[0] &&
        document.querySelector('[data-chave="aviso-acao"]') === window.antes[1] &&
        document.activeElement === window.antes[1],
    ),
    true,
  );

  // Permitir e a permissão ser negada troca o botão por "Abrir Ajustes", que leva o foco.
  await permitir.click();
  const abrirAjustes = tela(pagina).getByRole('button', { name: 'Abrir Ajustes', exact: true });
  await visivel(abrirAjustes);
  await focoEm(pagina, 'aviso-acao');

  // Com os Ajustes por baixo, "Abrir Ajustes" fecha a tela e a pessoa cai em Ajustes > Notificações.
  await abrirAjustes.click();
  await semTela('dialog.tela-alarmes');
  await textoDe(pagina, 'dialog.tela-ajustes .tela-titulo', 'Notificações');
  assert.equal(await abertas('dialog[open]'), 1);
  await fecharAjustes(pagina);

  // Pelo Painel: "Abrir Ajustes" abre os Ajustes em Notificações por cima da tela, e a linha "Alarmes"
  // deles fecha os Ajustes e volta à tela que está por baixo.
  await abrirATela(pagina);
  await tela(pagina).getByRole('button', { name: 'Abrir Ajustes', exact: true }).click();
  await textoDe(pagina, 'dialog.tela-ajustes .tela-titulo', 'Notificações');
  assert.equal(await abertas('dialog[open]'), 2);
  await pagina.locator('.ajuste-alarmes').click();
  await semTela('dialog.tela-ajustes');
  assert.equal(await abertas('dialog.tela-alarmes'), 1);
  assert.equal(await abertas('dialog[open]'), 1);

  // O voltar (botão do Android e do navegador) desfaz na ordem em que as telas abriram.
  await tela(pagina).getByRole('button', { name: 'Abrir Ajustes', exact: true }).click();
  await textoDe(pagina, 'dialog.tela-ajustes .tela-titulo', 'Notificações');
  await pagina.goBack();
  await textoDe(pagina, 'dialog.tela-ajustes .tela-titulo', 'Ajustes');
  assert.equal(await abertas('dialog.tela-alarmes'), 1);
  await pagina.goBack();
  await semTela('dialog.tela-ajustes');
  assert.equal(await abertas('dialog.tela-alarmes'), 1);
  await pagina.goBack();
  await semTela('dialog.tela-alarmes');

  assert.deepEqual(await pagina.evaluate(() => window.maximoDeTelas), { ajustes: 1, alarmes: 1 });
  assert.deepEqual(erros, []);
});

// ------------------------------------------------ a resposta mais nova do aviso

test('o aviso de notificações só aceita a resposta do desenho mais novo', async (t) => {
  const seed = JSON.stringify({
    versao: 12,
    aba: 'painel',
    alarmes: [
      {
        id: 'u1',
        grupoId: null,
        rotulo: 'Remédio',
        hora: '09:00',
        dias: [],
        data: '2026-12-13',
        ligado: true,
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo: seed, preparar: comRelogioELembretes });
  await abrirATela(pagina);
  const caixa = tela(pagina).locator('.alarmes-aviso');
  const abrirAjustes = tela(pagina).getByRole('button', { name: 'Abrir Ajustes', exact: true });
  assert.equal(await caixa.isVisible(), false);

  // Primeiro desenho: a checagem da permissão fica pendurada e vai responder "concedida" tarde.
  await pagina.evaluate(() => {
    const plugin = window.Capacitor.Plugins.LocalNotifications;
    const checarDeVerdade = plugin.checkPermissions;
    let primeira = true;
    plugin.checkPermissions = () => {
      if (!primeira) return checarDeVerdade();
      primeira = false;
      return new Promise((resolve) => {
        window.responderTarde = () => resolve({ display: 'granted' });
      });
    };
    document.dispatchEvent(new Event('foco:redesenhar'));
  });

  // Antes de ela chegar, a permissão passa a "negada" e um desenho novo responde na hora.
  await pagina.evaluate(() => {
    window.permissaoDeLembretes = 'denied';
    document.dispatchEvent(new Event('foco:redesenhar'));
  });
  await visivel(abrirAjustes);

  // A resposta velha chega por último: o aviso da resposta nova continua na tela.
  await pagina.evaluate(() => window.responderTarde());
  assert.equal(await abrirAjustes.isVisible(), true);
  assert.equal(await caixa.isVisible(), true);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------------ formato

test('dado guardado em v11 abre sem erro, e o que é gravado depois sai em v12 com as duas listas', async (t) => {
  const antigo = JSON.stringify({ versao: 11, aba: 'painel' });
  const { pagina, erros } = await abrir(t, { salvo: antigo, preparar: comRelogio });

  await visivel(pagina.locator('.painel-data'));
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).versao, 11);

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Regar as plantas');
  await botao(pagina, 'Salvar').click();
  await visivel(pagina.getByText('Regar as plantas'));
  const guardado = await salvo(pagina);
  assert.equal(guardado.versao, 12);
  assert.deepEqual(guardado.gruposDeAlarme, []);
  assert.deepEqual(guardado.alarmes, []);
  assert.equal(guardado.tarefas.length, 1);
  assert.deepEqual(erros, []);
});
