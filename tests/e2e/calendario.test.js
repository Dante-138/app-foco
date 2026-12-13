import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, aviso, botao, lerSalvo, porCima, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

// Segunda-feira, 16/11/2026, 10h em São Paulo.
const AGORA = new Date('2026-11-16T10:00:00-03:00');
const CHAVE_REDE = 'foco:v1:rede';

const tarefa = (id, titulo, prazo, extra = {}) => ({
  id,
  listaId: 'l',
  titulo,
  notas: '',
  prazo,
  hora: null,
  estrela: false,
  feita: false,
  criadaEm: Number(id.slice(1)),
  feitaEm: null,
  ...extra,
});

// Rotina de dia útil e de fim de semana, dois hábitos com o que foi feito nos últimos dias e
// tarefas espalhadas pelo mês (uma já feita, uma em dezembro).
const salvo = JSON.stringify({
  versao: 5,
  aba: 'painel',
  rotinas: [
    {
      id: 'r1',
      nome: 'Semana',
      diasDaSemana: [1, 2, 3, 4, 5],
      itens: [{ id: 'i1', tipo: 'item', texto: 'Café', hora: null, habitoId: null }],
    },
    { id: 'r2', nome: 'Descanso', diasDaSemana: [0, 6], itens: [] },
  ],
  habitos: [
    { id: 'h1', nome: 'Ler', cor: 'azul', tipo: 'simnao' },
    { id: 'h2', nome: 'Correr', cor: 'verde', tipo: 'simnao' },
  ],
  registros: {
    h1: { '2026-11-15': 'feito', '2026-11-16': 'feito' },
    h2: { '2026-11-15': 'feito' },
  },
  listas: [{ id: 'l', nome: 'Minhas tarefas' }],
  tarefas: [
    tarefa('t1', 'Pagar a conta de luz', '2026-11-16', { hora: '14:30' }),
    tarefa('t2', 'Comprar presente', '2026-11-18'),
    tarefa('t3', 'Levar o carro', '2026-11-13', { feita: true, feitaEm: 5 }),
    tarefa('t4', 'Entrega de dezembro', '2026-12-02'),
    tarefa('t5', 'Sem data', null),
  ],
});

// Agenda guardada há pouco (nada venceu): o app não chama a rede, e o calendário lê daqui.
const rede = JSON.stringify({
  clima: false,
  calendarios: [
    { id: 'c1', nome: 'Pessoal', url: 'https://calendar.google.com/calendar/ical/exemplo/basic.ics' },
    { id: 'c2', nome: 'Faculdade', url: 'https://exemplo.blackboard.com/webapps/calendar/exemplo/learn.ics' },
  ],
  cache: {
    agenda: {
      em: AGORA.getTime(),
      eventos: [
        { calendarioId: 'c1', titulo: 'Dentista', dia: '2026-11-16', hora: '09:00' },
        { calendarioId: 'c2', titulo: 'Aula de cálculo', dia: '2026-11-16', hora: '19:30' },
        { calendarioId: 'c1', titulo: 'Feriado municipal', dia: '2026-11-16', hora: null },
        { calendarioId: 'c2', titulo: 'Entrega do trabalho', dia: '2026-11-17', hora: null },
      ],
    },
    clima: { em: 0, dados: null },
  },
});

// Plugin de HTTP de mentira: o app se comporta como no Android e cada chamada fica guardada.
const comAgenda = async (contexto) => {
  await contexto.clock.install({ time: AGORA });
  await contexto.addInitScript(
    ([chave, valor]) => {
      window.redeDeMentira = [];
      window.Capacitor = {
        Plugins: {
          CapacitorHttp: {
            get: (opcoes) => {
              window.redeDeMentira.push(opcoes.url);
              return Promise.reject(new Error('sem rede'));
            },
          },
        },
      };
      if (sessionStorage.getItem('teste:rede-semeada')) return;
      sessionStorage.setItem('teste:rede-semeada', '1');
      localStorage.setItem(chave, valor);
    },
    [CHAVE_REDE, rede],
  );
};

// Cada linha da lista do dia: [título, linha de baixo].
const listaDoDia = (pagina) =>
  pagina
    .locator('.cal-dia li')
    .evaluateAll((linhas) =>
      linhas.map((linha) => [
        linha.querySelector('.tarefa-titulo').textContent,
        linha.querySelector('.tarefa-sub').textContent,
      ]),
    );

test('calendário: a data do Painel abre o mês com hoje em destaque, as marcas de cada dia e a lista do dia', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo, celular: true, preparar: comAgenda });
  await pagina.getByRole('button', { name: /16 de novembro/i }).click();
  const folha = pagina.getByRole('dialog');
  await visivel(folha.getByRole('heading', { name: 'Calendário' }));

  // Mês de hoje, semana começando no domingo; 1/11/2026 é domingo e o mês fecha em 5/12.
  assert.equal(await pagina.locator('.cal-mes').textContent(), 'novembro de 2026');
  assert.deepEqual(await pagina.locator('.cal-semana').allTextContents(), [
    'D',
    'S',
    'T',
    'Q',
    'Q',
    'S',
    'S',
  ]);
  const rotulos = await pagina
    .locator('.cal-celula')
    .evaluateAll((celulas) => celulas.map((c) => c.getAttribute('aria-label')));
  assert.equal(rotulos.length, 35);
  assert.equal(rotulos[0], '1 de novembro, rotina Descanso, hábitos 0%');
  assert.equal(rotulos.at(-1), '5 de dezembro, rotina Descanso');

  // Passado: o que foi feito. Hoje: tudo. Futuro: o que está marcado, sem hábitos.
  assert.deepEqual(
    [12, 14, 15, 16, 17, 18, 31].map((i) => rotulos[i]),
    [
      '13 de novembro, 1 tarefa, rotina Semana, hábitos 0%',
      '15 de novembro, rotina Descanso, hábitos 100%',
      '16 de novembro, hoje, 3 eventos, 1 tarefa, rotina Semana, hábitos 50%',
      '17 de novembro, 1 evento, rotina Semana',
      '18 de novembro, 1 tarefa, rotina Semana',
      '19 de novembro, rotina Semana',
      '2 de dezembro, 1 tarefa, rotina Semana',
    ],
  );
  const hoje = pagina.locator('.cal-celula[aria-current="date"]');
  assert.equal(await hoje.count(), 1);
  assert.equal(await hoje.getAttribute('aria-pressed'), 'true');
  // As marcas de hoje: um ponto por evento na cor do calendário, o círculo da tarefa, o anel
  // dos hábitos e o nome da rotina.
  assert.deepEqual(
    await hoje.locator('.cal-evento').evaluateAll((pontos) => pontos.map((p) => p.style.color)),
    ['var(--cor-azul)', 'var(--cor-azul)', 'var(--cor-verde)'],
  );
  assert.equal(await hoje.locator('.cal-tarefa').count(), 1);
  assert.equal(await hoje.locator('.cal-anel').count(), 1);
  assert.equal(await hoje.locator('.cal-nome-rotina').textContent(), 'Semana');
  assert.equal(await pagina.locator('.cal-celula:not(.fora)').count(), 30);

  // A lista de hoje, embaixo do mês: eventos e tarefas pelo horário, a rotina e os hábitos.
  assert.deepEqual(await listaDoDia(pagina), [
    ['Feriado municipal', 'dia inteiro · Pessoal'],
    ['Dentista', '09:00 · Pessoal'],
    ['Pagar a conta de luz', '14:30 · tarefa'],
    ['Aula de cálculo', '19:30 · Faculdade'],
    ['Semana', 'rotina do dia'],
    ['Ler', 'hábito feito'],
    ['Correr', 'hábito não feito'],
  ]);

  // Tocar num dia passado: só o que foi feito nele.
  await pagina.getByRole('button', { name: /^15 de novembro/ }).click();
  await visivel(pagina.getByRole('heading', { name: /domingo, 15 de novembro/i }));
  assert.deepEqual(await listaDoDia(pagina), [
    ['Descanso', 'rotina do dia'],
    ['Ler', 'hábito feito'],
    ['Correr', 'hábito feito'],
  ]);
  assert.equal(
    await pagina.getByRole('button', { name: /^15 de novembro/ }).getAttribute('aria-pressed'),
    'true',
  );

  // Concluir uma tarefa pelo círculo, ali mesmo: grava, e a lista e a marca do dia acompanham.
  await pagina.getByRole('button', { name: /^18 de novembro/ }).click();
  await pagina.getByRole('checkbox', { name: 'Concluir: Comprar presente' }).click();
  await visivel(pagina.getByRole('checkbox', { name: 'Concluída: Comprar presente' }));
  const gravada = JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas.find((x) => x.id === 't2');
  assert.equal(gravada.feita, true);
  assert.equal(await pagina.locator('[aria-label^="18 de novembro"] .cal-tarefa.feita').count(), 1);

  // Tocar na tarefa abre a tela de detalhe dela por cima; voltar volta ao calendário.
  await pagina.getByRole('button', { name: /^Comprar presente/ }).click();
  await visivel(pagina.getByLabel('Título'));
  assert.equal(await pagina.getByLabel('Título').inputValue(), 'Comprar presente');
  await botao(pagina, 'Voltar').click();
  await pagina.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1);
  await visivel(pagina.getByRole('heading', { name: 'Calendário' }));

  // As setas trocam de mês; tocar num dia de fora do mês vai para o mês dele.
  await botao(pagina, 'Próximo mês').click();
  await pagina.waitForFunction(() => document.querySelector('.cal-mes').textContent === 'dezembro de 2026');
  assert.equal(
    await pagina.locator('.cal-celula').first().getAttribute('aria-label'),
    '29 de novembro, rotina Descanso',
  );
  await pagina.getByRole('button', { name: /^2 de dezembro/ }).click();
  assert.deepEqual((await listaDoDia(pagina))[0], ['Entrega de dezembro', 'tarefa']);
  await pagina.getByRole('button', { name: /^29 de novembro/ }).click();
  await pagina.waitForFunction(() => document.querySelector('.cal-mes').textContent === 'novembro de 2026');
  await botao(pagina, 'Mês anterior').click();
  await pagina.waitForFunction(() => document.querySelector('.cal-mes').textContent === 'outubro de 2026');
  assert.equal(await pagina.locator('.cal-celula[aria-current="date"]').count(), 0);

  // Tudo veio do que estava guardado: nenhuma chamada de rede.
  assert.deepEqual(await pagina.evaluate(() => window.redeDeMentira), []);
  assert.deepEqual(erros, []);
});

test('calendário: no navegador, sem o plugin, tarefas, rotina e hábitos aparecem e a agenda explica', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: (contexto) => contexto.clock.install({ time: AGORA }),
  });
  await pagina.getByRole('button', { name: /16 de novembro/i }).click();
  await visivel(pagina.getByText('A agenda e o clima funcionam no app Android.'));
  assert.equal(
    await pagina.locator('.cal-celula[aria-current="date"]').getAttribute('aria-label'),
    '16 de novembro, hoje, 1 tarefa, rotina Semana, hábitos 50%',
  );
  assert.deepEqual(await listaDoDia(pagina), [
    ['Pagar a conta de luz', '14:30 · tarefa'],
    ['Semana', 'rotina do dia'],
    ['Ler', 'hábito feito'],
    ['Correr', 'hábito não feito'],
  ]);
  assert.equal(await pagina.locator('.cal-evento').count(), 0);

  assert.equal(await lerSalvo(pagina, CHAVE_REDE), null);
  assert.deepEqual(erros, []);
});

test('calendário: o "Desfazer" de uma tarefa concluída ali fica na folha e volta para a página ao fechar', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: (contexto) => contexto.clock.install({ time: AGORA }),
  });
  await pagina.getByRole('button', { name: /16 de novembro/i }).click();
  const folha = pagina.getByRole('dialog');
  await pagina.getByRole('button', { name: /^18 de novembro/ }).click();
  const concluir = pagina.getByRole('checkbox', { name: 'Concluir: Comprar presente' });
  const feita = async () =>
    JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas.find((x) => x.id === 't2').feita;

  // Com a folha modal aberta, o resto da página fica inerte: o aviso tem de estar dentro dela.
  await concluir.click();
  assert.equal(await feita(), true);
  await botao(folha, 'Desfazer').click();
  await visivel(concluir);
  assert.equal(await feita(), false);

  // Fechar a folha com o aviso na tela: ele volta para a página e o "Desfazer" segue valendo.
  await concluir.click();
  await visivel(botao(folha, 'Desfazer'));
  await pagina.keyboard.press('Escape');
  await pagina.waitForFunction(() => !document.querySelector('dialog'));
  await botao(pagina, 'Desfazer').click();
  await pagina.waitForFunction(
    (chave) => JSON.parse(localStorage.getItem(chave)).tarefas.find((x) => x.id === 't2').feita === false,
    CHAVE,
  );
  assert.deepEqual(erros, []);
});

test('calendário: excluir a tarefa pelo detalhe deixa o "Desfazer" por cima da folha, e ele devolve a tarefa', async (t) => {
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: (contexto) => contexto.clock.install({ time: AGORA }),
  });
  await pagina.getByRole('button', { name: /16 de novembro/i }).click();
  await pagina.getByRole('button', { name: /^18 de novembro/ }).click();
  const concluir = pagina.getByRole('checkbox', { name: 'Concluir: Comprar presente' });
  const existe = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas.some((x) => x.id === 't2');
  await visivel(concluir);

  // Detalhe, "Mais opções", "Excluir": o detalhe e a folha de opções fecham, o Calendário fica.
  await pagina.getByRole('button', { name: /^Comprar presente/ }).click();
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Excluir').click();
  await pagina.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1);
  assert.equal(await existe(), false);

  // O aviso nasceu dentro da folha do Calendário: está por cima e o toque chega nele.
  await porCima(aviso(pagina).filter({ hasText: 'Tarefa excluída' }));
  assert.equal(await pagina.locator('dialog[open]').count(), 1);
  await botao(pagina.getByRole('dialog'), 'Desfazer').click();

  await visivel(concluir);
  assert.equal(await existe(), true);
  assert.equal(await aviso(pagina).count(), 0);
  assert.equal(await pagina.locator('dialog[open]').count(), 1);
  assert.deepEqual(erros, []);
});
