// Testes de ponta a ponta: o app de verdade, servido pelo servidor do projeto,
// aberto em um Chrome real (o que estiver instalado na máquina; não baixa navegador).
// Cada teste usa um contexto novo, com armazenamento vazio, e falha se a página
// registrar qualquer erro de console ou exceção que o teste não esperava.

import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { iniciarServidor } from '../../tools/serve.mjs';
import { abrirComRedeEstavel, TENTATIVAS } from '../../tools/rede-dos-testes.mjs';
import { entrarNaSecao, fecharAjustes, marcarCelula, porCima, recarregar, resumoDaSecao } from './apoio.js';

const CHAVE = 'foco:v1';
const CHAVE_COPIA = 'foco:v1:copia';
const ESPERA = { timeout: 5000 };

let servidor;
let url;
let navegador;

before(async () => {
  const iniciado = await iniciarServidor(0);
  servidor = iniciado.servidor;
  url = iniciado.url;
  navegador = await chromium.launch({ channel: 'chrome' });
});

after(async () => {
  await navegador?.close();
  servidor?.close();
});

// Abre o app em um contexto isolado. "salvo" é o texto gravado no
// armazenamento antes de o app carregar (undefined = nada salvo). "toque" liga a
// tela de toque no navegador, para os testes de gesto.
async function abrir(t, { salvo, esquemaDeCor = 'dark', toque = false, celular = false, preparar } = {}) {
  // Uma tentativa é a abertura inteira. Se a rede da máquina muda no meio da carga, abre de novo
  // do zero (contexto novo), até TENTATIVAS vezes; qualquer outro erro segue como antes.
  const tentar = async () => {
    const contexto = await navegador.newContext({
      viewport: { width: 500, height: 1000 },
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      colorScheme: esquemaDeCor,
      hasTouch: toque || celular,
      // celular: tela do Galaxy A36 com a regra de janela do Chrome do Android (meta viewport).
      ...(celular
        ? { isMobile: true, viewport: { width: 501, height: 1085 }, deviceScaleFactor: 2.15625 }
        : {}),
    });
    try {
      await preparar?.(contexto); // para o teste instalar algo antes de o app carregar

      const erros = [];
      const falhas = [];
      const novaPagina = async () => {
        const pagina = await contexto.newPage();
        pagina.on('pageerror', (erro) => erros.push(`exceção: ${erro.message}`));
        pagina.on('console', (mensagem) => {
          if (mensagem.type() === 'error') erros.push(`console: ${mensagem.text()}`);
        });
        return pagina;
      };

      if (salvo !== undefined) {
        // Grava o armazenamento antes de qualquer script do app, só na primeira
        // abertura da aba: o sessionStorage marca que já foi feito, então recarregar
        // a página não repõe o valor original.
        await contexto.addInitScript(
          ([chave, valor]) => {
            if (sessionStorage.getItem('teste:semeado')) return;
            sessionStorage.setItem('teste:semeado', '1');
            localStorage.setItem(chave, valor);
          },
          [CHAVE, salvo],
        );
      }

      const pagina = await novaPagina();
      pagina.on('requestfailed', (requisicao) => falhas.push(requisicao.failure()?.errorText ?? ''));
      await pagina.goto(url);
      return { contexto, pagina, erros, falhas, novaPagina };
    } catch (erro) {
      await contexto.close();
      throw erro;
    }
  };

  const { contexto, pagina, erros, novaPagina } = await abrirComRedeEstavel(tentar, {
    desfazer: (aberto) => aberto.contexto.close(),
    avisar: (n) =>
      t.diagnostic(`rede mudou durante a carga: abrindo de novo (tentativa ${n + 1} de ${TENTATIVAS})`),
  });
  t.after(() => contexto.close());
  return { pagina, erros, novaPagina };
}

const visivel = (alvo) => alvo.waitFor({ state: 'visible', ...ESPERA });
const botao = (pagina, nome) => pagina.getByRole('button', { name: nome, exact: true });
const tema = (pagina) => pagina.evaluate(() => document.documentElement.dataset.tema);
const lerSalvo = (pagina, chave) => pagina.evaluate((k) => localStorage.getItem(k), chave);

// Volta uma entrada do histórico, depois de conferir que a guarda da folha aberta existe.
async function voltar(pagina) {
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.goBack();
}

// Na aba Hábitos, como no Loop, não há o botão de Ajustes: o ⋮ do topo leva a eles.
async function abrirAjustesDosHabitos(pagina) {
  await botao(pagina, 'Mais opções').click();
  await pagina.getByRole('menuitem', { name: 'Ajustes' }).click();
}

// Edição de um hábito como no Loop: o toque no nome abre a tela do hábito, e o lápis, a edição.
async function editarHabitoPelaTela(pagina, nome) {
  await botao(pagina, nome).click();
  await botao(pagina, 'Editar').click();
}

async function esperarTema(pagina, esperado) {
  await pagina.waitForFunction((valor) => document.documentElement.dataset.tema === valor, esperado, ESPERA);
}

// Põe no lugar do plugin de notificações do Android um sistema de mentira, que guarda o
// que o app agenda e cancela em window.sistemaDeLembretes. "permissao" é a resposta inicial.
// window.acoesDeLembretes guarda os tipos de notificação com botão que o app registrou e
// tocar(notificacao, actionId), que faz o papel da pessoa tocando numa notificação.
const comLembretes = (permissao) => (contexto) =>
  contexto.addInitScript((inicial) => {
    const sistema = { permissao: inicial, pedidos: 0, pendentes: [] };
    window.sistemaDeLembretes = sistema;
    const acoes = { tipos: [], ouvinte: null };
    acoes.tocar = (notification, actionId = 'tap') => acoes.ouvinte({ actionId, notification });
    window.acoesDeLembretes = acoes;
    window.Capacitor = {
      Plugins: {
        LocalNotifications: {
          registerActionTypes: ({ types }) => {
            acoes.tipos = types;
            return Promise.resolve();
          },
          addListener: (_evento, ouvinte) => {
            acoes.ouvinte = ouvinte;
            return Promise.resolve({ remove: () => Promise.resolve() });
          },
          checkPermissions: () => Promise.resolve({ display: sistema.permissao }),
          requestPermissions: () => {
            sistema.pedidos += 1;
            sistema.permissao = 'granted';
            return Promise.resolve({ display: 'granted' });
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
  }, permissao);

async function esperarTitulo(pagina, esperado) {
  await pagina.waitForFunction((valor) => document.title === valor, esperado, ESPERA);
}

// Um dedo de verdade na tela (pela interface de depuração do Chrome), de um ponto a outro.
// Precisa do contexto aberto com toque: true.
async function deslizar(pagina, de, para) {
  const cdp = await pagina.context().newCDPSession(pagina);
  const dedo = ([x, y]) => [{ x, y }];
  const meio = [(de[0] + para[0]) / 2, (de[1] + para[1]) / 2];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: dedo(de) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedo(meio) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: dedo(para) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

// ------------------------------------------------------------------ abertura

test('abre sem erros, no tema escuro, com as três abas e nada salvo', async (t) => {
  const { pagina, erros } = await abrir(t);

  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));
  assert.equal(await pagina.title(), 'Rotinas - Foco');
  assert.equal(await tema(pagina), 'escuro');
  for (const nome of ['Rotinas', 'Hábitos', 'Tarefas']) await visivel(botao(pagina, nome));

  // Abrir o app sem tocar em nada não grava nada.
  assert.equal(await lerSalvo(pagina, CHAVE), null);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------------- rotinas

// Cada rotina é uma nota de lista, como no Google Keep: o cartão abre a nota, e cada linha dela é
// um campo de texto.
async function abrirNota(pagina, nome) {
  await botao(pagina, nome).click();
  await visivel(pagina.getByRole('textbox', { name: 'Título' }));
}

// Cria uma rotina pelo + e pelo "Editar como texto" do menu da nota. A nota fica aberta.
async function criarRotinaPeloTexto(pagina, nome, texto) {
  await botao(pagina, 'Nova rotina').click();
  await pagina.getByRole('textbox', { name: 'Título' }).fill(nome);
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Editar como texto').click();
  await pagina.getByLabel('Itens').fill(texto);
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
}

// Espera a nota assentar com "n" itens marcados (a linha marcada sai com animação).
const marcados = (pagina, n) =>
  pagina.waitForFunction(
    (quantos) =>
      !document.querySelector('.mudando-de-area') &&
      document.querySelectorAll('.nota-linha.item .nota-caixa[aria-checked="true"]').length === quantos,
    n,
    ESPERA,
  );

// Textos de uma área da nota (".nota-pendentes" ou ".nota-lista-marcados"): dos itens ou, com
// tipo "secao", dos itens principais.
const textosDaNota = (pagina, area, tipo = 'item') =>
  pagina.locator(`${area} .nota-linha.${tipo} .nota-texto`).evaluateAll((els) => els.map((el) => el.value));

// Arrasta a linha da nota pela alça só para o lado (dx px): muda o recuo.
async function arrastarParaOLado(pagina, linha, dx) {
  const caixa = await linha.locator('.alca').boundingBox();
  const [x, y] = [caixa.x + caixa.width / 2, caixa.y + caixa.height / 2];
  await pagina.mouse.move(x, y);
  await pagina.mouse.down();
  await pagina.mouse.move(x + dx, y, { steps: 8 });
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
}

test('rotina: cria pelo texto, marca um item e mantém depois de recarregar', async (t) => {
  const { pagina, erros } = await abrir(t);

  await criarRotinaPeloTexto(pagina, 'Manhã', '# ACORDAR\n- [ ] 06:30 Levantar\nArrumar a cama');
  await visivel(pagina.getByRole('checkbox', { name: 'Marcar a seção ACORDAR' }));

  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  await marcados(pagina, 1);

  await botao(pagina, 'Voltar').click();
  await recarregar(pagina);
  await abrirNota(pagina, 'Manhã');
  assert.equal(await pagina.getByRole('checkbox', { name: /Levantar/ }).getAttribute('aria-checked'), 'true');
  assert.equal(await pagina.getByRole('checkbox', { name: /Arrumar/ }).getAttribute('aria-checked'), 'false');

  const salvo = JSON.parse(await lerSalvo(pagina, CHAVE));
  assert.equal(salvo.versao, 12);
  assert.deepEqual(
    salvo.rotinas[0].itens.map((i) => [i.tipo, i.hora, i.texto]),
    [
      ['secao', null, 'ACORDAR'],
      ['item', '06:30', 'Levantar'],
      ['item', null, 'Arrumar a cama'],
    ],
  );
  assert.deepEqual(erros, []);
});

test('rotina: sair da edição como texto com texto alterado pede confirmação', async (t) => {
  const { pagina, erros } = await abrir(t);

  await botao(pagina, 'Nova rotina').click();
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Editar como texto').click();
  await pagina.getByLabel('Itens').fill('texto que não foi salvo');
  await botao(pagina, 'Cancelar').click();
  await visivel(pagina.getByText('Descartar as alterações?'));

  await botao(pagina, 'Descartar').click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  // A nota nova continua em branco: o voltar a descarta, como no Keep.
  await botao(pagina, 'Voltar').click();
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.deepEqual(erros, []);
});

test('rotina: editar no lugar mantém a marca e a ligação; Enter cria item e "Adicionar item" põe no fim', async (t) => {
  const salvo = JSON.stringify({
    versao: 5,
    habitos: [{ id: 'cama', nome: 'Arrumar a cama', cor: 'azul', tipo: 'simnao' }],
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          { id: 's1', tipo: 'secao', texto: 'ACORDAR', hora: null, habitoId: null },
          { id: 'i1', tipo: 'item', texto: 'Levantar', hora: '06:30', habitoId: null },
          { id: 'i2', tipo: 'item', texto: 'Arrumar a cama', hora: null, habitoId: 'cama' },
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const textos = () => pagina.locator('.nota-tela .nota-texto').evaluateAll((els) => els.map((e) => e.value));
  const salvos = async () => JSON.parse(await lerSalvo(pagina, CHAVE));
  const campo = (id) => pagina.locator(`.nota-tela textarea[data-id="${id}"]`);
  await abrirNota(pagina, 'Manhã');

  // Marca o item ligado: o hábito fica feito, e o item desce para os marcados (com o principal).
  await pagina.getByRole('checkbox', { name: /Arrumar a cama/ }).click();
  await marcados(pagina, 1);

  // Toda linha é um campo, sempre: trocar o texto não perde a marca nem a ligação.
  assert.deepEqual(await textos(), ['ACORDAR', '06:30 Levantar', 'ACORDAR', 'Arrumar a cama']);
  assert.equal(await botao(pagina, 'Editar itens').count(), 0);
  await campo('i2').fill('Arrumar a cama e o quarto');

  // Enter cria um item logo abaixo, já com o foco; o horário se edita no próprio texto.
  await campo('i2').press('End');
  await campo('i2').press('Enter');
  await pagina.keyboard.type('Abrir a janela');
  await campo('i1').fill('06:45 Levantar');

  // Item principal novo, puxando a linha para a esquerda, e um subitem nele; uma linha vazia
  // some com o apagar.
  await botao(pagina, 'Item da lista').click();
  await pagina.keyboard.type('SAIR');
  await arrastarParaOLado(pagina, pagina.locator('.nota-pendentes > li[data-linha]').last(), -60);
  await pagina.locator('.nota-pendentes .nota-linha.secao .nota-texto').last().click();
  await pagina.keyboard.press('End');
  await pagina.keyboard.press('Enter');
  await pagina.keyboard.type('Pegar a chave');
  await pagina.keyboard.press('Enter');
  await pagina.keyboard.press('Backspace');
  assert.deepEqual(await textos(), [
    'ACORDAR',
    '06:45 Levantar',
    'Abrir a janela',
    'SAIR',
    'Pegar a chave',
    'ACORDAR',
    'Arrumar a cama e o quarto',
  ]);

  await botao(pagina, 'Voltar').click();
  await visivel(botao(pagina, 'Manhã'));
  const rotina = (await salvos()).rotinas[0];
  assert.deepEqual(
    rotina.itens.map((i) => [i.tipo, i.texto, i.hora, i.habitoId]),
    [
      ['secao', 'ACORDAR', null, null],
      ['item', 'Levantar', '06:45', null],
      ['item', 'Arrumar a cama e o quarto', null, 'cama'],
      ['item', 'Abrir a janela', null, null],
      ['secao', 'SAIR', null, null],
      ['item', 'Pegar a chave', null, null],
    ],
  );
  assert.equal(rotina.itens[2].id, 'i2'); // mesmo id: a marca do dia continua
  await abrirNota(pagina, 'Manhã');
  assert.equal(
    await pagina.getByRole('checkbox', { name: /Arrumar a cama e o quarto/ }).getAttribute('aria-checked'),
    'true',
  );

  // "Adicionar item", na barra de baixo, põe um item no fim; deixado em branco, ele não fica.
  await botao(pagina, 'Adicionar item').click();
  await pagina.keyboard.type('Trancar a porta');
  await botao(pagina, 'Adicionar item').click();
  await botao(pagina, 'Voltar').click();
  await visivel(botao(pagina, 'Manhã'));
  assert.deepEqual(
    (await salvos()).rotinas[0].itens.slice(-2).map((i) => i.texto),
    ['Pegar a chave', 'Trancar a porta'],
  );

  // Desfazer e refazer, na barra de baixo: tirar uma linha e trazer de volta.
  await abrirNota(pagina, 'Manhã');
  const chave = pagina.locator('.nota-pendentes .nota-linha', {
    has: pagina.getByRole('checkbox', { name: 'Pegar a chave' }),
  });
  await chave.locator('.nota-texto').click();
  await chave.getByRole('button', { name: 'Excluir item' }).click();
  assert.equal((await textos()).includes('Pegar a chave'), false);
  await botao(pagina, 'Desfazer mudança').click();
  assert.equal((await textos()).includes('Pegar a chave'), true);
  await botao(pagina, 'Refazer mudança').click();
  assert.equal((await textos()).includes('Pegar a chave'), false);
  await botao(pagina, 'Desfazer mudança').click();

  // Excluir um item marcado tira a marca dele, mas o hábito ligado continua feito.
  await campo('i2').click();
  await pagina.locator('.nota-linha[data-linha="i2"]').getByRole('button', { name: 'Excluir item' }).click();
  await botao(pagina, 'Voltar').click();
  await visivel(botao(pagina, 'Manhã'));
  assert.deepEqual((await salvos()).marcasRotina.porRotina, {});
  assert.deepEqual(Object.values((await salvos()).registros.cama), ['feito']);
  assert.deepEqual(erros, []);
});

test('rotina: o que foi digitado na nota é gravado na hora em que o app vai para o fundo', async (t) => {
  const salvo = JSON.stringify({
    versao: 5,
    rotinas: [{ id: 'r', nome: 'Manhã', itens: [{ id: 'i1', tipo: 'item', texto: 'Levantar' }] }],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  await abrirNota(pagina, 'Manhã');
  const campo = pagina.locator('.nota-tela .nota-texto').first();

  // App para o fundo (a aba deixa de ser visível): grava antes da espera de meio segundo.
  await campo.fill('Levantar cedo');
  const aoEsconder = await pagina.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    return JSON.parse(localStorage.getItem('foco:v1')).rotinas[0].itens[0].texto;
  });
  assert.equal(aoEsconder, 'Levantar cedo');

  // Página saindo (pagehide): mesma coisa.
  await campo.fill('Levantar às 6');
  const aoSair = await pagina.evaluate(() => {
    window.dispatchEvent(new Event('pagehide'));
    return JSON.parse(localStorage.getItem('foco:v1')).rotinas[0].itens[0].texto;
  });
  assert.equal(aoSair, 'Levantar às 6');
  assert.deepEqual(erros, []);
});

test('rotina: ao marcar, o item fica marcado no lugar um instante e depois vai para os marcados', async (t) => {
  const { pagina, erros } = await abrir(t);

  await criarRotinaDaManha(pagina);

  // O toque e a leitura no mesmo passo, para ver a tela logo depois do toque.
  const logoDepois = await pagina.evaluate((chave) => {
    const caixa = [...document.querySelectorAll('.nota-pendentes .nota-caixa')].find(
      (b) => b.getAttribute('aria-label') === 'Levantar',
    );
    caixa.click();
    const linha = caixa.closest('li');
    return {
      naAreaDeCima: Boolean(linha.closest('.nota-pendentes')),
      classes: [...caixa.classList],
      marcado: caixa.getAttribute('aria-checked'),
      saindo: linha.classList.contains('mudando-de-area'),
      gravado: Object.values(JSON.parse(localStorage.getItem(chave)).marcasRotina.porRotina)[0]?.length,
    };
  }, CHAVE);
  assert.deepEqual(logoDepois, {
    naAreaDeCima: true,
    classes: ['nota-caixa', 'feito', 'marcando'],
    marcado: 'true',
    saindo: true,
    gravado: 1,
  });

  // Depois da animação, o item chega na área de marcados, e o contador reage.
  await marcados(pagina, 1);
  const chegada = pagina.locator('.nota-lista-marcados .nota-linha.item');
  assert.equal(await chegada.getByRole('checkbox').getAttribute('aria-label'), 'Levantar');
  assert.ok((await chegada.evaluate((el) => [...el.classList])).includes('chegou'));
  assert.ok(
    (await pagina.locator('.nota-marcados-topo').evaluate((el) => [...el.classList])).includes('pulsa'),
  );

  // Desmarcar lá embaixo faz o caminho de volta.
  await chegada.getByRole('checkbox').click();
  await marcados(pagina, 0);
  await visivel(
    pagina.locator('.nota-pendentes .nota-linha.chegou', {
      has: pagina.getByRole('checkbox', { name: 'Levantar' }),
    }),
  );
  assert.equal(await pagina.locator('.nota-marcados').count(), 0);
  assert.deepEqual(erros, []);
});

test('resposta tátil: no app Android vai pelos efeitos do sistema; marcar, concluir, desmarcar e rajada', async (t) => {
  const comMotor = (contexto) =>
    contexto.addInitScript(() => {
      window.hapticas = [];
      window.Capacitor = {
        Plugins: {
          Haptica: {
            tocar: ({ tipo }) => {
              window.hapticas.push(tipo);
              return Promise.resolve();
            },
          },
        },
      };
    });
  const salvo = JSON.stringify({
    versao: 5,
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          { id: 'i1', tipo: 'item', texto: 'Levantar' },
          { id: 'i2', tipo: 'item', texto: 'Beber água' },
        ],
      },
    ],
    habitos: [{ id: 'h', nome: 'Leitura', cor: 'azul', tipo: 'simnao' }],
  });
  const { pagina, erros } = await abrir(t, { salvo, preparar: comMotor });
  const hapticas = () => pagina.evaluate(() => window.hapticas.splice(0));
  await abrirNota(pagina, 'Manhã');

  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  await marcados(pagina, 1);
  assert.deepEqual(await hapticas(), ['marcar']);

  // O último item fecha a rotina do dia: efeito de concluir.
  await pagina.getByRole('checkbox', { name: /Beber água/ }).click();
  await marcados(pagina, 2);
  assert.deepEqual(await hapticas(), ['concluido']);

  // Desmarcar tem efeito próprio.
  await pagina.locator('.nota-lista-marcados').getByRole('checkbox', { name: 'Beber água' }).click();
  await marcados(pagina, 1);
  assert.deepEqual(await hapticas(), ['desmarcar']);
  await botao(pagina, 'Voltar').click();

  // Hábito: cumprir dá o efeito de concluir; desmarcar, o de desmarcar. A espera é maior que o
  // intervalo mínimo entre duas vibrações.
  await botao(pagina, 'Hábitos').click();
  await marcarCelula(botao(pagina, 'Leitura, hoje: não feito'));
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  await pagina.waitForTimeout(120);
  await marcarCelula(botao(pagina, 'Leitura, hoje: feito'));
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));
  assert.deepEqual(await hapticas(), ['concluido', 'desmarcar']);

  // Em rajada (menos de 80 ms entre uma chamada e outra), só a primeira vibra.
  await pagina.waitForTimeout(120);
  const emRajada = await pagina.evaluate(async () => {
    const { vibrar } = await import('./js/ui.js');
    vibrar('marcar');
    vibrar('desmarcar');
    vibrar('concluido');
    return window.hapticas.splice(0);
  });
  assert.deepEqual(emRajada, ['marcar']);
  assert.deepEqual(erros, []);
});

test('rotina ligada a hábito: marcar o item marca o hábito; desfazer e desmarcar tudo desfazem', async (t) => {
  const habito = (id, nome, extra) => ({
    id,
    nome,
    cor: 'azul',
    tipo: 'simnao',
    unidade: null,
    meta: null,
    arquivado: false,
    ...extra,
  });
  const item = (id, texto) => ({ id, tipo: 'item', texto, hora: null, habitoId: null });
  const salvo = JSON.stringify({
    versao: 4,
    habitos: [
      habito('cama', 'Arrumar a cama - <8h'),
      habito('agua', 'Beber água', { tipo: 'numero', unidade: 'copos', meta: 2 }),
      habito('ler', 'Leitura'),
    ],
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          item('1', 'Arrumar a cama'),
          item('2', 'Beber água'),
          item('3', 'Beber água'),
          item('4', 'Escovar os dentes'),
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  // Registro de hoje de cada hábito que tem algum: { idDoHabito: valor }
  const registros = async () => {
    const e = JSON.parse(await lerSalvo(pagina, CHAVE));
    return Object.fromEntries(Object.entries(e.registros).map(([id, r]) => [id, Object.values(r)[0]]));
  };

  // A sugestão pelo nome liga "Arrumar a cama" e os dois "Beber água"; "Escovar os dentes" fica sem.
  await abrirNota(pagina, 'Manhã');
  await botao(pagina, 'Opções da rotina').click();
  await botao(pagina, 'Ligar itens a hábitos').click();
  await botao(pagina, 'Sugerir pelo nome').click();
  await porCima(pagina.locator('.aviso').filter({ hasText: /^3 sugestões$/ }));
  assert.deepEqual(
    await pagina.locator('.ligacao select').evaluateAll((lista) => lista.map((s) => s.value)),
    ['cama', 'agua', 'agua', ''],
  );
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('.nota-linha .elo').length === 3,
    null,
    ESPERA,
  );

  // Marcar o item marca o hábito: sim ou não vira "feito", numérico soma 1 por item.
  await pagina.getByRole('checkbox', { name: /Arrumar a cama/ }).click();
  await pagina
    .getByRole('checkbox', { name: /Beber água/ })
    .first()
    .click();
  await marcados(pagina, 2);
  assert.deepEqual(await registros(), { cama: 'feito', agua: 1 });
  await pagina
    .getByRole('checkbox', { name: /Beber água/ })
    .first()
    .click();
  await marcados(pagina, 3);
  assert.deepEqual(await registros(), { cama: 'feito', agua: 2 });

  await botao(pagina, 'Voltar').click();
  await botao(pagina, 'Hábitos').click();
  await visivel(botao(pagina, 'Arrumar a cama - <8h, hoje: feito'));
  await visivel(botao(pagina, 'Beber água, hoje: 2 copos'));
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));

  // O desfazer do Painel volta a última marca (um "Beber água"); desmarcar tudo, na nota, zera o resto.
  await botao(pagina, 'Painel').click();
  await botao(pagina, 'Desfazer a última marca').click();
  await pagina.waitForFunction(
    (chave) => JSON.parse(localStorage.getItem(chave)).marcasRotina.porRotina.r.length === 2,
    CHAVE,
    ESPERA,
  );
  assert.deepEqual(await registros(), { cama: 'feito', agua: 1 });

  await botao(pagina, 'Rotinas').click();
  await abrirNota(pagina, 'Manhã');
  await botao(pagina, 'Opções da rotina').click();
  await botao(pagina, 'Desmarcar todos').click();
  await marcados(pagina, 0);
  assert.deepEqual(await registros(), {});
  assert.deepEqual(erros, []);
});

// Cria a rotina usada nos testes abaixo: dois itens principais, quatro subitens. A nota fica aberta.

async function criarRotinaDaManha(pagina) {
  await criarRotinaPeloTexto(
    pagina,
    'Manhã',
    '# ACORDAR\nLevantar\nBeber água\nArrumar a cama\n# SAIR\nPegar a chave',
  );
  await pagina.waitForFunction(
    () => document.querySelectorAll('.nota-pendentes .nota-linha').length === 6,
    null,
    ESPERA,
  );
}

test('rotina: item marcado vai para a área de marcados, com a seção repetida, e o desfazer fica embaixo', async (t) => {
  const { pagina, erros } = await abrir(t);
  const itens = (area) => textosDaNota(pagina, area);
  const secoes = (area) => textosDaNota(pagina, area, 'secao');
  const desfazer = botao(pagina, 'Desfazer mudança');

  await criarRotinaDaManha(pagina);
  assert.equal(await pagina.locator('.nota-marcados').count(), 0);

  // O item marcado sai do item principal e vai para a área de baixo, que repete o principal.
  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  await marcados(pagina, 1);
  assert.deepEqual(await itens('.nota-pendentes'), ['Beber água', 'Arrumar a cama', 'Pegar a chave']);
  assert.deepEqual(await itens('.nota-lista-marcados'), ['Levantar']);
  assert.deepEqual(await secoes('.nota-pendentes'), ['ACORDAR', 'SAIR']);
  assert.deepEqual(await secoes('.nota-lista-marcados'), ['ACORDAR']);

  // Principal sem subitem pendente some da área de cima.
  await pagina.getByRole('checkbox', { name: /Pegar a chave/ }).click();
  await marcados(pagina, 2);
  assert.deepEqual(await secoes('.nota-pendentes'), ['ACORDAR']);
  assert.deepEqual(await secoes('.nota-lista-marcados'), ['ACORDAR', 'SAIR']);

  // O desfazer fica na barra de baixo, presa ao pé da tela, como no Keep: volta a última marca.
  assert.equal(await pagina.locator('.nota-barra').evaluate((el) => getComputedStyle(el).position), 'sticky');
  await desfazer.click();
  await marcados(pagina, 1);
  assert.deepEqual(await secoes('.nota-pendentes'), ['ACORDAR', 'SAIR']);

  // A área de marcados recolhe e abre.
  await botao(pagina, '1 item marcado').click();
  assert.deepEqual(await itens('.nota-lista-marcados'), []);
  await botao(pagina, '1 item marcado').click();
  assert.deepEqual(await itens('.nota-lista-marcados'), ['Levantar']);

  // Com a opção desligada, os itens ficam onde foram escritos e não há área de marcados.
  await botao(pagina, 'Opções da rotina').click();
  await pagina.getByRole('switch', { name: 'Marcados no fim' }).click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  assert.deepEqual(await itens('.nota-pendentes'), [
    'Levantar',
    'Beber água',
    'Arrumar a cama',
    'Pegar a chave',
  ]);
  assert.equal(await pagina.locator('.nota-marcados').count(), 0);
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).marcadosNoFim, false);
  assert.deepEqual(erros, []);
});

test('rotina: "Excluir itens marcados" e "Desmarcar todos" no menu, como no Keep', async (t) => {
  const { pagina, erros } = await abrir(t);
  const textos = (area) => textosDaNota(pagina, area);

  await criarRotinaDaManha(pagina);
  await botao(pagina, 'Opções da rotina').click();
  assert.equal(await botao(pagina, 'Excluir itens marcados').isDisabled(), true); // nada marcado
  assert.equal(await botao(pagina, 'Desmarcar todos').isDisabled(), true);
  await pagina.keyboard.press('Escape');
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);

  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  await pagina.getByRole('checkbox', { name: /Pegar a chave/ }).click();
  await visivel(botao(pagina, '2 itens marcados'));

  // Como no Keep, exclui sem perguntar; o aviso oferece o Desfazer.
  await botao(pagina, 'Opções da rotina').click();
  await botao(pagina, 'Excluir itens marcados').click();
  await visivel(pagina.getByText('2 itens excluídos'));
  await marcados(pagina, 0);
  assert.deepEqual(await textos('.nota-pendentes'), ['Beber água', 'Arrumar a cama']);
  assert.equal(await pagina.locator('.nota-marcados').count(), 0);
  assert.deepEqual(erros, []);
});

test('rotina: depois de "Excluir itens marcados", o Desfazer devolve os itens no lugar e marcados', async (t) => {
  const { pagina, erros } = await abrir(t);
  const textos = (area) => textosDaNota(pagina, area);
  const rotinaSalva = async () => {
    const salvo = JSON.parse(await lerSalvo(pagina, CHAVE));
    return {
      itens: salvo.rotinas[0].itens.map((i) => i.texto),
      marcas: Object.values(salvo.marcasRotina.porRotina)[0]?.length ?? 0,
    };
  };
  const excluirMarcados = async () => {
    await botao(pagina, 'Opções da rotina').click();
    await botao(pagina, 'Excluir itens marcados').click();
    await visivel(pagina.getByText('2 itens excluídos'));
  };

  await criarRotinaDaManha(pagina);
  const antes = await rotinaSalva();
  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  await pagina.getByRole('checkbox', { name: /Pegar a chave/ }).click();
  await visivel(botao(pagina, '2 itens marcados'));

  await excluirMarcados();
  await marcados(pagina, 0);
  assert.deepEqual(await rotinaSalva(), {
    itens: ['ACORDAR', 'Beber água', 'Arrumar a cama', 'SAIR'],
    marcas: 0,
  });

  // Desfazer: os dois voltam para a seção de antes, marcados como estavam, e o aviso sai.
  await botao(pagina, 'Desfazer').click();
  await marcados(pagina, 2);
  assert.deepEqual(await textos('.nota-lista-marcados'), ['Levantar', 'Pegar a chave']);
  assert.deepEqual(await textos('.nota-pendentes'), ['Beber água', 'Arrumar a cama']);
  assert.deepEqual(await rotinaSalva(), { itens: antes.itens, marcas: 2 });
  assert.equal(await pagina.locator('.aviso').count(), 0);

  // Sem tocar em Desfazer, o aviso some sozinho em uns 5 segundos e a exclusão fica.
  await excluirMarcados();
  await pagina.waitForFunction(() => !document.querySelector('.aviso'), null, { timeout: 9000 });
  assert.equal(await botao(pagina, 'Desfazer').count(), 0);
  assert.deepEqual(await rotinaSalva(), {
    itens: ['ACORDAR', 'Beber água', 'Arrumar a cama', 'SAIR'],
    marcas: 0,
  });
  assert.deepEqual(erros, []);
});

test('rotina: na nota, a alça arrasta um item para outra seção e uma seção com o bloco inteiro', async (t) => {
  const item = (id, texto) => ({ id, tipo: 'item', texto, hora: null, habitoId: null });
  const secao = (id, texto) => ({ id, tipo: 'secao', texto, hora: null, habitoId: null });
  const salvo = JSON.stringify({
    versao: 5,
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          secao('s1', 'ACORDAR'),
          item('i1', 'Levantar'),
          item('i2', 'Beber água'),
          secao('s2', 'SAIR'),
          item('i3', 'Pegar a chave'),
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const linha = (id) => pagina.locator(`.nota-pendentes li[data-linha="${id}"]`);
  const centro = async (alvo) => {
    const caixa = await alvo.boundingBox();
    return [caixa.x + caixa.width / 2, caixa.y + caixa.height / 2];
  };
  // Pega a alça da linha "de" e solta um pouco acima do meio da linha "ate".
  const arrastar = async (de, ate) => {
    const [x, y] = await centro(linha(de).locator('.alca'));
    const caixa = await linha(ate).boundingBox();
    await pagina.mouse.move(x, y);
    await pagina.mouse.down();
    await pagina.mouse.move(x, caixa.y + caixa.height * 0.3, { steps: 12 });
    await pagina.mouse.up();
  };
  const ordem = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).rotinas[0].itens.map((i) => i.texto);

  await abrirNota(pagina, 'Manhã');

  // Item de SAIR para dentro de ACORDAR, antes de "Levantar".
  await arrastar('i3', 'i1'); // Pegar a chave, para antes de Levantar
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
  assert.deepEqual(await ordem(), ['ACORDAR', 'Pegar a chave', 'Levantar', 'Beber água', 'SAIR']);

  // Seção SAIR (agora vazia) para cima de ACORDAR: o bloco de ACORDAR vem junto atrás dela.
  await arrastar('s2', 's1'); // SAIR, para antes de ACORDAR
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
  assert.deepEqual(await ordem(), ['SAIR', 'ACORDAR', 'Pegar a chave', 'Levantar', 'Beber água']);

  // O desfazer da barra de baixo volta o último arraste.
  await botao(pagina, 'Desfazer mudança').click();
  assert.deepEqual(await ordem(), ['ACORDAR', 'Pegar a chave', 'Levantar', 'Beber água', 'SAIR']);

  await botao(pagina, 'Voltar').click();
  await abrirNota(pagina, 'Manhã');
  assert.deepEqual(await textosDaNota(pagina, '.nota-pendentes'), [
    'Pegar a chave',
    'Levantar',
    'Beber água',
  ]);
  assert.deepEqual(erros, []);
});

test('rotina: o voltar fecha a nota, sem sair do app, e a tela não mostra "null"', async (t) => {
  const item = (id, texto) => ({ id, tipo: 'item', texto, hora: null, habitoId: null });
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'rotinas',
    rotinas: [{ id: 'r', nome: 'Home Office', itens: [item('i1', 'Levantar'), item('i2', '')] }],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const textosSoltos = () =>
    pagina.evaluate(() =>
      [...document.getElementById('conteudo').childNodes]
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent),
    );
  const endereco = pagina.url();
  const busca = pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' });

  await abrirNota(pagina, 'Home Office');
  assert.deepEqual(await textosSoltos(), []); // nada de "null" na tela
  await pagina.getByRole('textbox', { name: 'Item da lista' }).first().fill('Levantar cedo');

  // Voltar fecha a nota como a seta: grava, tira a linha vazia e fica no app.
  await voltar(pagina);
  await visivel(busca);
  assert.equal(await pagina.getByRole('textbox', { name: 'Título' }).count(), 0);
  assert.equal(pagina.url(), endereco);
  assert.deepEqual(
    JSON.parse(await lerSalvo(pagina, CHAVE)).rotinas[0].itens.map((i) => i.texto),
    ['Levantar cedo'],
  );
  await pagina.waitForFunction(() => window.history.state?.folha !== true, null, ESPERA);

  // Pela seta, a guarda do voltar também sai.
  await abrirNota(pagina, 'Home Office');
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await botao(pagina, 'Voltar').click();
  await pagina.waitForFunction(() => window.history.state?.folha !== true, null, ESPERA);

  // Ir para outra aba com a nota aberta (um aviso tocado, o Painel) também fecha: o voltar não
  // fica preso a uma nota fora da tela.
  await abrirNota(pagina, 'Home Office');
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.evaluate(() =>
    document.dispatchEvent(new CustomEvent('foco:ir-para-aba', { detail: 'tarefas' })),
  );
  await pagina.waitForFunction(() => window.history.state?.folha !== true, null, ESPERA);
  await pagina.locator('#abas button', { hasText: 'Rotinas' }).click();
  await visivel(busca);
  assert.equal(await pagina.getByRole('textbox', { name: 'Título' }).count(), 0);
  assert.deepEqual(erros, []);
});

test('rotina: fazer uma cópia (sem as marcas do dia) e arrastar o cartão para mudar a ordem', async (t) => {
  const { pagina, erros } = await abrir(t);
  const nomes = () => pagina.locator('.notas .nota-cartao-titulo').allTextContents();

  await criarRotinaDaManha(pagina);
  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  await marcados(pagina, 1);

  // A cópia entra logo depois da original e já abre.
  await botao(pagina, 'Opções da rotina').click();
  await botao(pagina, 'Fazer uma cópia').click();
  await pagina.waitForFunction(() => document.querySelector('.nota-titulo')?.value === 'Manhã (cópia)');
  await marcados(pagina, 0); // a cópia nasce sem marcas
  const [original, copia] = JSON.parse(await lerSalvo(pagina, CHAVE)).rotinas;
  assert.deepEqual(
    copia.itens.map((i) => [i.tipo, i.texto]),
    original.itens.map((i) => [i.tipo, i.texto]),
  );
  assert.equal(
    copia.itens.some((i) => original.itens.some((o) => o.id === i.id)),
    false,
  );

  // Segurar e arrastar o cartão muda a ordem das rotinas.
  await botao(pagina, 'Voltar').click();
  assert.deepEqual(await nomes(), ['Manhã', 'Manhã (cópia)']);
  const de = await botao(pagina, 'Manhã (cópia)').boundingBox();
  const para = await botao(pagina, 'Manhã').boundingBox();
  await pagina.mouse.move(de.x + de.width / 2, de.y + de.height / 2);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.move(de.x + de.width / 2, para.y + para.height * 0.3, { steps: 12 });
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
  assert.deepEqual(await nomes(), ['Manhã (cópia)', 'Manhã']);
  await botao(pagina, 'Cancelar a seleção').click(); // segurar também selecionou o cartão

  // A original continua com a marca de hoje.
  await abrirNota(pagina, 'Manhã');
  assert.equal(await pagina.getByRole('checkbox', { name: /Levantar/ }).getAttribute('aria-checked'), 'true');
  assert.deepEqual(erros, []);
});

test('rotina do dia: os dias escolhidos no menu; ao virar o dia ela vai para o Painel e para o alto', async (t) => {
  // Dados da versão 5, sem dias: nada muda sozinho. O relógio começa na sexta, 13/11/2026.
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'rotinas',
    rotinas: [
      { id: 'semana', nome: 'Semana', itens: [{ id: 'a', tipo: 'item', texto: 'Bater o ponto' }] },
      { id: 'folga', nome: 'Folga', itens: [{ id: 'b', tipo: 'item', texto: 'Dormir até tarde' }] },
    ],
    rotinaAtiva: 'folga',
  });
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: (contexto) => contexto.clock.install({ time: new Date('2026-11-13T12:00:00-03:00') }),
  });
  const ativa = (id) =>
    pagina.waitForFunction(
      ([chave, esperada]) => JSON.parse(localStorage.getItem(chave)).rotinaAtiva === esperada,
      [CHAVE, id],
      ESPERA,
    );
  const primeira = (nome) =>
    pagina.waitForFunction(
      (esperado) => document.querySelector('.notas .nota-cartao-titulo')?.textContent === esperado,
      nome,
      ESPERA,
    );
  const rotinasSalvas = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).rotinas;
  const abrirDias = async (rotulo) => {
    await botao(pagina, 'Opções da rotina').click();
    await botao(pagina, rotulo).click();
  };
  const salvarDias = async () => {
    await botao(pagina, 'Salvar').click();
    await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  };

  // Sem dias, a rotina do Painel continua a mesma, e abrir o app não regrava os dados.
  await visivel(botao(pagina, 'Folga'));
  assert.equal(await lerSalvo(pagina, CHAVE), salvo);

  // Folga: sábado e domingo, pelo atalho.
  await abrirNota(pagina, 'Folga');
  await abrirDias('Dias da semana');
  await botao(pagina, 'Sáb e dom').click();
  assert.equal(await botao(pagina, 'Sábado').getAttribute('aria-pressed'), 'true');
  assert.equal(await botao(pagina, 'Segunda').getAttribute('aria-pressed'), 'false');
  await salvarDias();
  await botao(pagina, 'Opções da rotina').click();
  await visivel(botao(pagina, 'Dias da semana: sáb e dom'));
  await pagina.keyboard.press('Escape');
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  await botao(pagina, 'Voltar').click();

  // Semana: de segunda a sexta e mais o sábado, que sai da Folga.
  await abrirNota(pagina, 'Semana');
  await abrirDias('Dias da semana');
  await botao(pagina, 'Seg a sex').click();
  await botao(pagina, 'Sábado').click();
  await salvarDias();
  assert.deepEqual(
    (await rotinasSalvas()).map((r) => r.diasDaSemana),
    [[1, 2, 3, 4, 5, 6], [0]],
  );
  await botao(pagina, 'Opções da rotina').click();
  await visivel(botao(pagina, 'Dias da semana: seg, ter, qua, qui, sex e sáb'));
  await pagina.keyboard.press('Escape');
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  await botao(pagina, 'Voltar').click();
  await primeira('Semana'); // sexta: a rotina do dia vem primeiro na lista

  // Abrir a Folga na sexta faz dela a do Painel; recarregar no mesmo dia não volta para a do dia.
  await abrirNota(pagina, 'Folga');
  await botao(pagina, 'Voltar').click();
  await ativa('folga');
  await recarregar(pagina);
  await visivel(botao(pagina, 'Folga'));
  await ativa('folga');

  // Virou para sábado com o app aberto: a Semana vai para o Painel e fica no alto. No domingo, a Folga.
  await pagina.clock.fastForward('24:00:00');
  await ativa('semana');
  await primeira('Semana');
  await pagina.clock.fastForward('24:00:00');
  await ativa('folga');
  await primeira('Folga');
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).rotinaDoDiaEm, '2026-11-15');

  // A cópia nasce sem dias: o domingo continua só com a Folga.
  await abrirNota(pagina, 'Folga');
  await abrirDias('Fazer uma cópia');
  await pagina.waitForFunction(() => document.querySelector('.nota-titulo')?.value === 'Folga (cópia)');
  assert.deepEqual(
    (await rotinasSalvas()).map((r) => r.diasDaSemana),
    [[1, 2, 3, 4, 5, 6], [0], []],
  );
  assert.deepEqual(erros, []);
});

test('rotina: a caixa da seção marca e desmarca o bloco inteiro, e o desfazer volta o bloco de uma vez', async (t) => {
  const { pagina, erros } = await abrir(t);
  const itens = (area) => textosDaNota(pagina, area);
  const secoes = (area) => textosDaNota(pagina, area, 'secao');
  const desfazer = botao(pagina, 'Desfazer mudança');

  await criarRotinaDaManha(pagina);
  await pagina.getByRole('checkbox', { name: /Beber água/ }).click();
  await marcados(pagina, 1);

  // Marcar a seção leva de uma vez os dois itens que faltavam nela.
  await pagina.getByRole('checkbox', { name: 'Marcar a seção ACORDAR', exact: true }).click();
  await marcados(pagina, 3);
  assert.deepEqual(await secoes('.nota-pendentes'), ['SAIR']);
  assert.deepEqual(await itens('.nota-lista-marcados'), ['Levantar', 'Beber água', 'Arrumar a cama']);

  // Um desfazer volta o bloco marcado de uma vez; o seguinte volta o item marcado antes.
  await desfazer.click();
  await marcados(pagina, 1);
  assert.deepEqual(await itens('.nota-lista-marcados'), ['Beber água']);
  await desfazer.click();
  await marcados(pagina, 0);
  assert.equal(await pagina.locator('.nota-marcados').count(), 0);

  // Na área de marcados, a caixa da seção devolve o bloco inteiro.
  await pagina.getByRole('checkbox', { name: 'Marcar a seção ACORDAR', exact: true }).click();
  await marcados(pagina, 3);
  await pagina.getByRole('checkbox', { name: 'Desmarcar a seção ACORDAR' }).click();
  await marcados(pagina, 0);
  assert.deepEqual(await itens('.nota-pendentes'), [
    'Levantar',
    'Beber água',
    'Arrumar a cama',
    'Pegar a chave',
  ]);

  // Tudo marcado: na área de cima fica só "Item da lista", como no Keep.
  await pagina.getByRole('checkbox', { name: 'Marcar a seção ACORDAR', exact: true }).click();
  await pagina.getByRole('checkbox', { name: 'Marcar a seção SAIR', exact: true }).click();
  await marcados(pagina, 4);
  assert.equal(await pagina.locator('.nota-pendentes .nota-linha').count(), 0);
  await visivel(botao(pagina, 'Item da lista'));
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------------- hábitos

test('hábito de sim ou não: segurar a célula marca e desmarca, como no Loop', async (t) => {
  const { pagina, erros } = await abrir(t);

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  await botao(pagina, 'Salvar').click();

  for (const [antes, depois] of [
    ['não feito', 'feito'],
    ['feito', 'não feito'],
  ]) {
    await marcarCelula(botao(pagina, `Leitura, hoje: ${antes}`));
    await visivel(botao(pagina, `Leitura, hoje: ${depois}`));
  }
  assert.deepEqual(erros, []);
});

test('hábito numérico: aceita milhar no costume brasileiro e recusa texto que não é número', async (t) => {
  const { pagina, erros } = await abrir(t);

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Mensurável').click();
  await pagina.getByLabel('Nome').fill('Passos');
  await pagina.getByLabel('Unidade').fill('passos');
  await pagina.getByLabel('Meta').fill('10.000');
  await botao(pagina, 'Salvar').click();

  await botao(pagina, 'Passos, hoje: 0 passos').click();
  const quantidade = pagina.getByLabel('Quantidade (passos)');
  await quantidade.fill('2abc');
  await botao(pagina, 'Salvar').click();
  assert.equal(await pagina.locator('dialog[open]').count(), 1, 'valor inválido não fecha a janela');

  await quantidade.fill('12.500');
  await botao(pagina, 'Salvar').click();
  await visivel(botao(pagina, 'Passos, hoje: 12500 passos'));

  const salvo = JSON.parse(await lerSalvo(pagina, CHAVE));
  assert.equal(salvo.habitos[0].meta, 10000);
  assert.deepEqual(Object.values(salvo.registros[salvo.habitos[0].id]), [12500]);
  assert.deepEqual(erros, []);
});

test('hábito: cumprir destaca a célula e o anel; as outras marcas só dão o pulo curto', async (t) => {
  const { pagina, erros } = await abrir(t);
  const classes = (alvo) => alvo.evaluate((el) => [...el.classList]);

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  await botao(pagina, 'Salvar').click();

  await marcarCelula(botao(pagina, 'Leitura, hoje: não feito'));
  const feita = botao(pagina, 'Leitura, hoje: feito');
  await visivel(feita);
  assert.ok((await classes(feita)).includes('concluiu'));
  assert.equal(await pagina.locator('.anel.pulsa').count(), 1);

  await marcarCelula(feita);
  const desmarcada = botao(pagina, 'Leitura, hoje: não feito');
  await visivel(desmarcada);
  assert.ok((await classes(desmarcada)).includes('marcou'));
  assert.ok(!(await classes(desmarcada)).includes('concluiu'));
  assert.equal(await pagina.locator('.anel.pulsa').count(), 0);

  // Um redesenho que não veio de um toque (aqui, a largura da tela mudou) não repete a animação.
  await pagina.setViewportSize({ width: 640, height: 1000 });
  await pagina.waitForFunction(() => !document.querySelector('.cel.marcou, .cel.concluiu'), null, ESPERA);
  await visivel(desmarcada);
  assert.deepEqual(erros, []);
});

test('hábito: a tela do hábito mostra a pontuação e as correntes, e o anel acompanha', async (t) => {
  const { pagina, erros } = await abrir(t);
  const tracoDoAnel = () =>
    pagina.evaluate(() =>
      Number(
        document.querySelector('.anel circle:last-child').getAttribute('stroke-dasharray').split(' ')[0],
      ),
    );

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  await botao(pagina, 'Salvar').click();
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));
  assert.equal(await tracoDoAnel(), 0);

  // Hoje, ontem e anteontem feitos: três dias seguidos.
  for (const coluna of [0, 1, 2]) await marcarCelula(pagina.locator('.habito .cel').nth(coluna));
  await pagina.waitForFunction(
    () => document.querySelectorAll('.habito .cel:not(.vazio)').length === 3,
    null,
    ESPERA,
  );
  assert.ok((await tracoDoAnel()) > 0);

  // Como no Loop, o toque no nome abre a tela do hábito: visão geral e correntes mais longas.
  const numeros = () => pagina.locator('.visao-numero b').allTextContents();
  const correntes = () => pagina.locator('.corrente-barra').allTextContents();
  await botao(pagina, 'Leitura').click();
  await visivel(pagina.getByRole('dialog', { name: 'Leitura' }));
  assert.deepEqual(await numeros(), ['15%', '+15%', '+15%', '3']);
  assert.deepEqual(await correntes(), ['3']);
  await botao(pagina, 'Voltar').click();

  // Ontem volta para "não feito" (segurar desmarca): a corrente se parte em duas.
  await marcarCelula(pagina.locator('.habito .cel').nth(1));
  await pagina.waitForFunction(
    () => document.querySelectorAll('.habito .cel.vazio').length >= 1,
    null,
    ESPERA,
  );
  await botao(pagina, 'Leitura').click();
  await visivel(pagina.getByRole('dialog', { name: 'Leitura' }));
  assert.deepEqual(await numeros(), ['10%', '+10%', '+10%', '2']);
  assert.deepEqual(await correntes(), ['1', '1']);
  assert.deepEqual(erros, []);
});

test('hábito: a janela do dia grava o estado e a nota juntos (feito, folga, não feito e quantidade)', async (t) => {
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'habitos',
    habitos: [
      { id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao' },
      { id: 'h2', nome: 'Água', cor: 'verde', tipo: 'numero', unidade: 'copos', meta: 8 },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const janela = (nome) => pagina.getByRole('dialog', { name: nome });
  const fechada = () => pagina.waitForFunction(() => !document.querySelector('dialog[open]'), null, ESPERA);
  const registros = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).registros;

  // Como no Loop: o toque abre a janela; escrever a nota e tocar em Feito grava os dois e fecha.
  await botao(pagina, 'Leitura, hoje: não feito').click();
  await visivel(janela('Leitura (hoje)'));
  await pagina.getByLabel('Nota do dia').fill('Li no ônibus');
  await botao(pagina, 'Feito').click();
  await fechada();
  const feita = botao(pagina, 'Leitura, hoje: feito, com nota');
  await visivel(feita);
  assert.ok((await feita.evaluate((el) => [...el.classList])).includes('com-nota'));

  // Folga, mantendo a nota.
  await feita.click();
  await botao(pagina, 'Folga').click();
  await visivel(botao(pagina, 'Leitura, hoje: folga, com nota'));

  // Não feito apaga o registro do dia; a nota fica.
  await botao(pagina, 'Leitura, hoje: folga, com nota').click();
  await botao(pagina, 'Não feito').click();
  await visivel(botao(pagina, 'Leitura, hoje: não feito, com nota'));
  assert.deepEqual(Object.keys((await registros()).h1 ?? {}), []);

  // Hábito numérico: o valor no lugar dos estados. Texto que não é número não salva nem perde a
  // nota já escrita; o valor certo grava os dois.
  await botao(pagina, 'Água, hoje: 0 copos').click();
  await visivel(janela('Água (hoje)'));
  await pagina.getByLabel('Nota do dia').fill('Garrafa nova');
  await pagina.getByLabel('Quantidade (copos)').fill('muitos');
  await botao(pagina, 'Salvar').click();
  await visivel(janela('Água (hoje)'));
  assert.equal(await pagina.getByLabel('Nota do dia').inputValue(), 'Garrafa nova');
  await pagina.getByLabel('Quantidade (copos)').fill('8');
  await botao(pagina, 'Salvar').click();
  await visivel(botao(pagina, 'Água, hoje: 8 copos, com nota'));
  assert.deepEqual(Object.values((await registros()).h2), [8]);
  assert.deepEqual(Object.values(JSON.parse(await lerSalvo(pagina, CHAVE)).notasHabito.h2), ['Garrafa nova']);

  // Folga no numérico: um toque na janela.
  await botao(pagina, 'Água, hoje: 8 copos, com nota').click();
  await botao(pagina, 'Folga').click();
  await visivel(botao(pagina, 'Água, hoje: folga, com nota'));
  assert.deepEqual(Object.values((await registros()).h2), ['pulado']);
  assert.deepEqual(erros, []);
});

test('hábito: o toque abre a nota do dia; fechar grava a nota sem mudar a marca; o ponto mostra que há nota', async (t) => {
  const { pagina, erros } = await abrir(t);

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  await botao(pagina, 'Salvar').click();

  // Como no Loop: tocar fora da janela grava só a nota.
  await botao(pagina, 'Leitura, hoje: não feito').click();
  await visivel(pagina.getByRole('dialog', { name: 'Leitura (hoje)' }));
  await pagina.getByLabel('Nota do dia').fill('  Dia de viagem  ');
  await pagina.mouse.click(5, 5);

  // A marca continua a mesma; a célula ganha o ponto e diz que tem nota.
  const comNota = botao(pagina, 'Leitura, hoje: não feito, com nota');
  await visivel(comNota);
  assert.ok((await comNota.evaluate((el) => [...el.classList])).includes('com-nota'));
  const salvo = JSON.parse(await lerSalvo(pagina, CHAVE));
  assert.deepEqual(Object.values(salvo.notasHabito[salvo.habitos[0].id]), ['Dia de viagem']);
  assert.equal(salvo.registros[salvo.habitos[0].id], undefined);

  // Segurar marca, e a nota fica.
  await marcarCelula(comNota);
  await visivel(botao(pagina, 'Leitura, hoje: feito, com nota'));

  // Depois de recarregar, a nota volta; apagar o texto e voltar apaga a nota e tira o ponto.
  await recarregar(pagina);
  await botao(pagina, 'Leitura, hoje: feito, com nota').click();
  assert.equal(await pagina.getByLabel('Nota do dia').inputValue(), 'Dia de viagem');
  await pagina.getByLabel('Nota do dia').fill('');
  await pagina.keyboard.press('Escape');
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  assert.deepEqual(JSON.parse(await lerSalvo(pagina, CHAVE)).notasHabito, {});
  assert.deepEqual(erros, []);
});

test('hábitos: ocultar marcado esconde o que já foi resolvido hoje, e o filtro traz de volta', async (t) => {
  const habito = (id, nome) => ({
    id,
    nome,
    cor: 'azul',
    tipo: 'simnao',
    unidade: null,
    meta: null,
    arquivado: false,
  });
  const salvo = JSON.stringify({
    versao: 3,
    aba: 'habitos',
    habitos: [habito('a', 'Leitura'), habito('b', 'Água')],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  // O filtro do Loop: menu com caixas de marcar; a linha "Filtro: N ocultos" não existe mais.
  const ocultarMarcado = async () => {
    await botao(pagina, 'Filtro').click();
    return pagina.getByRole('menuitemcheckbox', { name: 'Ocultar marcado' });
  };
  const sumiu = (nome) =>
    pagina.waitForFunction((n) => !document.querySelector(`[aria-label^="${n}, hoje"]`), nome, ESPERA);

  await (await ocultarMarcado()).click();
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).ocultarConcluidos, true);

  // Marcado como feito, o hábito ainda mostra a resposta ao toque e só depois sai da grade.
  await marcarCelula(botao(pagina, 'Leitura, hoje: não feito'));
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  await sumiu('Leitura');
  await visivel(botao(pagina, 'Água, hoje: não feito'));

  // Com todos resolvidos, a grade avisa e o filtro continua ao alcance.
  await marcarCelula(botao(pagina, 'Água, hoje: não feito'));
  await sumiu('Água');
  await visivel(pagina.getByText('Tudo feito hoje', { exact: true }));

  // Desmarcar traz os dois de volta, e a escolha fica salva.
  const caixa = await ocultarMarcado();
  assert.equal(await caixa.getAttribute('aria-checked'), 'true');
  await caixa.click();
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  await visivel(botao(pagina, 'Água, hoje: feito'));
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).ocultarConcluidos, false);
  assert.deepEqual(erros, []);
});

test('hábitos: arquivar tira da grade sem apagar; o filtro mostra e dá para desarquivar', async (t) => {
  const { pagina, erros } = await abrir(t);
  // Como no Loop: segurar o nome seleciona, e o ⋮ da barra de ação arquiva ou desarquiva.
  const pelaSelecao = async (acao) => {
    await pagina.locator('.habito-nome', { hasText: 'Leitura' }).click({ delay: 800 });
    await botao(pagina, 'Mais opções').click();
    await pagina.getByRole('menuitem', { name: acao }).click();
  };

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  await botao(pagina, 'Salvar').click();
  await marcarCelula(botao(pagina, 'Leitura, hoje: não feito'));
  await visivel(botao(pagina, 'Leitura, hoje: feito'));

  await pelaSelecao('Arquivar');
  await visivel(pagina.getByText('Nenhum hábito ativo'));
  await porCima(pagina.locator('.aviso').filter({ hasText: /^Hábito arquivado$/ }));
  const salvo = JSON.parse(await lerSalvo(pagina, CHAVE));
  assert.equal(salvo.habitos[0].arquivado, true);
  assert.deepEqual(Object.values(salvo.registros[salvo.habitos[0].id]), ['feito']); // o histórico fica

  await botao(pagina, 'Filtro').click();
  await pagina.getByRole('menuitemcheckbox', { name: 'Ocultar arquivado' }).click();
  await visivel(pagina.locator('.habito.arquivado'));

  await pelaSelecao('Desarquivar');
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  assert.equal(await pagina.locator('.habito.arquivado').count(), 0);
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).habitos[0].arquivado, false);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------------- tarefas

test('tarefas: ordenar por Minha ordem, data, estrela e título; a escolha vale para todas as listas', async (t) => {
  const tarefa = (id, titulo, extra) => ({
    id,
    listaId: 'l',
    titulo,
    notas: '',
    prazo: null,
    estrela: false,
    feita: false,
    feitaEm: null,
    ...extra,
  });
  const salvo = JSON.stringify({
    versao: 3,
    aba: 'tarefas',
    listas: [
      { id: 'l', nome: 'Faculdade' },
      { id: 'outra', nome: 'Outra' },
    ],
    listaAtiva: 'l',
    tarefas: [
      tarefa('1', 'Zebra', { criadaEm: 1, prazo: '2030-01-10' }),
      tarefa('2', 'abacaxi', { criadaEm: 2, estrela: true }),
      tarefa('3', 'Maçã', { criadaEm: 3, prazo: '2030-01-05' }),
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const titulos = () => pagina.locator('.tarefa-titulo').allTextContents();
  const ordenarPor = async (rotulo) => {
    await botao(pagina, 'Mudar ordem de classificação').click();
    await botao(pagina, rotulo).click();
    await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  };

  // Padrão: por data, em grupos, com as sem data no fim.
  await visivel(pagina.getByRole('heading', { name: 'Sem data' }));
  assert.deepEqual(await titulos(), ['Maçã', 'Zebra', 'abacaxi']);

  await ordenarPor('Título');
  assert.deepEqual(await titulos(), ['abacaxi', 'Maçã', 'Zebra']);
  assert.equal(await pagina.getByRole('heading', { name: 'Sem data' }).count(), 0); // lista única, sem grupos
  await visivel(pagina.getByText('5 de jan. de 2030', { exact: true })); // o chip da data, com o ano

  await ordenarPor('Marcadas com estrela recentemente');
  assert.deepEqual(await titulos(), ['abacaxi', 'Maçã', 'Zebra']);
  await ordenarPor('Minha ordem');
  assert.deepEqual(await titulos(), ['Zebra', 'abacaxi', 'Maçã']); // a ordem guardada

  // A opção escolhida aparece marcada no menu e fica salva.
  await botao(pagina, 'Mudar ordem de classificação').click();
  assert.equal(await botao(pagina, 'Minha ordem').getAttribute('aria-current'), 'true');
  assert.equal(await botao(pagina, 'Data').getAttribute('aria-current'), null);
  await botao(pagina, 'Data').click();
  await visivel(pagina.getByRole('heading', { name: 'Sem data' }));
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).ordemTarefas, 'data');

  // A visão "com estrela" tem o mesmo menu de ordem.
  await botao(pagina, 'Com estrela').click();
  await botao(pagina, 'Mudar ordem de classificação').click();
  await visivel(botao(pagina, 'Título'));
  assert.deepEqual(erros, []);
});

test('tarefas: lista só com concluídas mostra a mensagem no alto, com folga até as concluídas', async (t) => {
  const salvo = JSON.stringify({
    versao: 2,
    aba: 'tarefas',
    listas: [
      { id: 'feitas', nome: 'Feitas' },
      { id: 'vazia', nome: 'Vazia' },
    ],
    listaAtiva: 'feitas',
    tarefas: [
      {
        id: 't1',
        listaId: 'feitas',
        titulo: 'Pagar o boleto',
        notas: '',
        prazo: null,
        estrela: false,
        feita: true,
        criadaEm: 1,
        feitaEm: 2,
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });

  await visivel(pagina.getByText('Tudo concluído'));
  await visivel(botao(pagina, 'Concluídas (1)'));
  const medidas = await pagina.evaluate(() => {
    const mensagem = document.querySelector('.sem-conteudo.compacto p:last-child').getBoundingClientRect();
    const concluidas = document.querySelector('.concluidas-topo').getBoundingClientRect();
    return {
      folga: concluidas.top - mensagem.bottom,
      topoDaMensagem: mensagem.top,
      alturaDaTela: window.innerHeight,
    };
  });
  assert.ok(medidas.folga >= 24, `folga de ${medidas.folga}px entre a mensagem e as concluídas`);
  assert.ok(medidas.topoDaMensagem < medidas.alturaDaTela * 0.4, 'a mensagem não vai para o meio da tela');

  // Lista sem nenhuma tarefa: não há nada abaixo, então a mensagem continua no meio da tela.
  await botao(pagina, 'Vazia').click();
  await visivel(pagina.getByText('Nenhuma tarefa', { exact: true }));
  assert.equal(await pagina.locator('.sem-conteudo.compacto').count(), 0);
  assert.deepEqual(erros, []);
});

test('tarefa com horário: aparece na linha, ordena o dia pelo relógio e vale para hoje se faltar a data', async (t) => {
  const { pagina, erros } = await abrir(t);
  const criar = async (titulo, { hoje = false, hora } = {}) => {
    await botao(pagina, 'Nova tarefa').click();
    await pagina.getByLabel('Título').fill(titulo);
    await botao(pagina, 'Definir data/hora').click();
    if (hoje) await botao(pagina, 'Hoje').click();
    if (hora) await pagina.locator('dialog[open] input[type=time]').fill(hora);
    await botao(pagina, 'Concluído').click();
    await botao(pagina, 'Salvar').click();
    await visivel(pagina.getByText(titulo));
  };

  await botao(pagina, 'Tarefas').click();
  await criar('Sem horário', { hoje: true });
  await criar('Reunião da tarde', { hoje: true, hora: '14:30' });
  await criar('Café da manhã', { hora: '07:15' }); // só o horário: a data vira hoje

  await visivel(pagina.getByRole('heading', { name: 'Hoje', exact: true }));
  assert.equal(await pagina.getByRole('heading', { name: 'Sem data' }).count(), 0);
  assert.deepEqual(await pagina.locator('.tarefa-titulo').allTextContents(), [
    'Café da manhã',
    'Reunião da tarde',
    'Sem horário',
  ]);
  await visivel(pagina.getByText('Hoje, 07:15', { exact: true }));
  await visivel(pagina.getByText('Hoje, 14:30', { exact: true }));

  const salvas = JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas;
  assert.deepEqual(
    salvas.map((x) => [x.titulo, x.hora, x.prazo === salvas[0].prazo]),
    [
      ['Sem horário', null, true],
      ['Reunião da tarde', '14:30', true],
      ['Café da manhã', '07:15', true],
    ],
  );

  // Tirar a data na tarefa aberta tira também o horário.
  await pagina.locator('.tarefa-corpo', { hasText: 'Reunião da tarde' }).click();
  await botao(pagina, 'Remover data/hora').click();
  await botao(pagina, 'Voltar').click();
  await visivel(pagina.getByRole('heading', { name: 'Sem data' }));
  const reuniao = JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas.find(
    (x) => x.titulo === 'Reunião da tarde',
  );
  assert.deepEqual([reuniao.prazo, reuniao.hora], [null, null]);
  assert.deepEqual(erros, []);
});

test('tarefa que se repete: ao concluir, a próxima ocorrência aparece na data seguinte', async (t) => {
  const { pagina, erros } = await abrir(t);
  const salvas = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas;
  const dias = (de, ate) => Math.round((new Date(ate) - new Date(de)) / 86_400_000);

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Regar as plantas');
  await botao(pagina, 'Definir data/hora').click();
  assert.equal(await pagina.getByLabel('A cada').isVisible(), false); // só aparece quando repete
  await pagina.getByLabel('Repetir').selectOption('semana');
  await pagina.getByLabel('A cada').fill('2');
  await botao(pagina, 'Concluído').click();
  await botao(pagina, 'Salvar').click();

  // Repetição sem data começa hoje; o chip da data leva o ícone da repetição.
  await visivel(pagina.getByRole('heading', { name: 'Hoje', exact: true }));
  assert.equal(await pagina.locator('.tarefa-data .icone').count(), 1);
  const [original] = await salvas();
  assert.deepEqual(original.repeticao, { cada: 2, unidade: 'semana' });

  await pagina.getByRole('checkbox', { name: 'Concluir: Regar as plantas' }).click();
  await visivel(botao(pagina, 'Concluídas (1)'));
  await pagina.waitForFunction(
    () => document.querySelectorAll('.tasks li.tarefa:not(.feita)').length === 1,
    null,
    ESPERA,
  );
  assert.equal(await pagina.getByRole('heading', { name: 'Hoje', exact: true }).count(), 0);

  const depois = await salvas();
  assert.equal(depois.length, 2);
  const feita = depois.find((x) => x.feita);
  const proxima = depois.find((x) => !x.feita);
  assert.equal(feita.repeticao, null); // a série segue só na ocorrência nova
  assert.deepEqual(proxima.repeticao, { cada: 2, unidade: 'semana' });
  assert.equal(proxima.titulo, 'Regar as plantas');
  assert.equal(dias(original.prazo, proxima.prazo), 14);
  assert.notEqual(proxima.id, feita.id);

  // Na tarefa aberta a repetição aparece por extenso; tirar a data tira também a repetição.
  await pagina.locator('.tarefa-corpo', { hasText: 'Regar as plantas' }).first().click();
  await visivel(pagina.getByText('Repete a cada 2 semanas'));
  await botao(pagina, 'Remover data/hora').click();
  await botao(pagina, 'Voltar').click();
  await visivel(pagina.getByRole('heading', { name: 'Sem data' }));
  assert.equal((await salvas()).find((x) => !x.feita).repeticao, null);
  assert.deepEqual(erros, []);
});

test('tarefas: segurar a aba e mover a lista para os lados muda a ordem das abas', async (t) => {
  const salvo = JSON.stringify({
    versao: 4,
    aba: 'tarefas',
    listas: [
      { id: 'a', nome: 'Trabalho' },
      { id: 'b', nome: 'Faculdade' },
      { id: 'c', nome: 'Contas' },
    ],
    listaAtiva: 'b',
  });
  const { pagina, erros } = await abrir(t, { salvo });
  // As abas do meio são as listas: a primeira é a estrela e a última é "Nova lista".
  const ordem = () => pagina.locator('.tasks-aba:not(.estrela, .nova) .tasks-aba-nome').allTextContents();
  const segurar = (lista) => botao(pagina, lista).click({ delay: 800 });
  const mover = async (rotulo) => {
    await segurar('Faculdade');
    await botao(pagina, rotulo).click();
    await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  };

  assert.deepEqual(await ordem(), ['Trabalho', 'Faculdade', 'Contas']);
  await mover('Mover para a esquerda');
  assert.deepEqual(await ordem(), ['Faculdade', 'Trabalho', 'Contas']);

  // Na ponta, a opção daquele lado fica desativada.
  await segurar('Faculdade');
  assert.equal(await botao(pagina, 'Mover para a esquerda').isDisabled(), true);
  await botao(pagina, 'Mover para a direita').click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  await mover('Mover para a direita');
  assert.deepEqual(await ordem(), ['Trabalho', 'Contas', 'Faculdade']);
  await segurar('Faculdade');
  assert.equal(await botao(pagina, 'Mover para a direita').isDisabled(), true);

  assert.deepEqual(
    JSON.parse(await lerSalvo(pagina, CHAVE)).listas.map((l) => l.nome),
    ['Trabalho', 'Contas', 'Faculdade'],
  );
  assert.deepEqual(erros, []);
});

test('ajustes: mostra a versão; fora de um build, diz que é desenvolvimento', async (t) => {
  const { pagina, erros } = await abrir(t);
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'sobre');
  await visivel(pagina.getByText(/^Versão \d+\.\d+\.\d+ · desenvolvimento$/));
  assert.deepEqual(erros, []);
});

test('tarefas: segurar o nome de uma lista abre o menu dela, sem trocar de lista', async (t) => {
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'tarefas',
    listas: [
      { id: 'a', nome: 'Trabalho' },
      { id: 'b', nome: 'Faculdade' },
      { id: 'c', nome: 'Contas' },
    ],
    listaAtiva: 'a',
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const ordem = () => pagina.locator('.tasks-aba:not(.estrela, .nova) .tasks-aba-nome').allTextContents();
  const chip = (nome) => pagina.locator('.tasks-aba', { hasText: nome });
  const menuFechado = () => pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);

  // Segurar "Contas", que não é a lista aberta: o menu é o dela.
  await chip('Contas').click({ delay: 800 });
  await visivel(pagina.getByRole('heading', { name: 'Contas' }));
  await botao(pagina, 'Mover para a esquerda').click();
  await menuFechado();
  assert.deepEqual(await ordem(), ['Trabalho', 'Contas', 'Faculdade']);

  // A lista aberta continua a mesma: segurar não é abrir.
  await visivel(pagina.getByRole('heading', { name: 'Trabalho' }));
  assert.equal(await chip('Trabalho').getAttribute('class'), 'tasks-aba ativa');

  // O toque curto continua só abrindo a lista, sem menu.
  await chip('Faculdade').click();
  await visivel(pagina.getByRole('heading', { name: 'Faculdade' }));
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.deepEqual(
    JSON.parse(await lerSalvo(pagina, CHAVE)).listas.map((l) => l.nome),
    ['Trabalho', 'Contas', 'Faculdade'],
  );
  assert.deepEqual(erros, []);
});

test('tarefas: excluir concluídas apaga só as concluídas da lista, depois de confirmar', async (t) => {
  const tarefa = (id, listaId, titulo, feita) => ({
    id,
    listaId,
    titulo,
    notas: '',
    prazo: null,
    estrela: false,
    feita,
    criadaEm: 1,
    feitaEm: feita ? 2 : null,
  });
  const salvo = JSON.stringify({
    versao: 3,
    aba: 'tarefas',
    listas: [
      { id: 'a', nome: 'Faculdade' },
      { id: 'b', nome: 'Pessoal' },
    ],
    listaAtiva: 'a',
    tarefas: [
      tarefa('1', 'a', 'Pendente da faculdade', false),
      tarefa('2', 'a', 'Feita da faculdade', true),
      tarefa('3', 'a', 'Outra feita da faculdade', true),
      tarefa('4', 'b', 'Feita pessoal', true),
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const titulosSalvos = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas.map((x) => x.titulo);

  // Cancelar não apaga nada.
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Excluir todas as tarefas concluídas').click();
  await visivel(pagina.getByText('Excluir as 2 tarefas concluídas da lista "Faculdade"?'));
  await botao(pagina, 'Cancelar').click();
  await visivel(botao(pagina, 'Concluídas (2)'));

  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Excluir todas as tarefas concluídas').click();
  await botao(pagina, 'Excluir').click();
  await pagina.waitForFunction(() => !document.querySelector('.concluidas-topo'), null, ESPERA);
  assert.deepEqual(await titulosSalvos(), ['Pendente da faculdade', 'Feita pessoal']);

  // Sem concluídas na lista, a opção fica desativada.
  await botao(pagina, 'Mais opções').click();
  assert.equal(await botao(pagina, 'Excluir todas as tarefas concluídas').isDisabled(), true);
  assert.deepEqual(erros, []);
});

test('tarefa: cria com prazo de hoje, marca estrela, conclui e reabre', async (t) => {
  const { pagina, erros } = await abrir(t);

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Estudar para a prova');
  await botao(pagina, 'Definir data/hora').click();
  await botao(pagina, 'Hoje').click();
  await botao(pagina, 'Concluído').click();
  await botao(pagina, 'Salvar').click();

  await visivel(pagina.getByRole('heading', { name: 'Hoje', exact: true }));

  await botao(pagina, 'Estrela: Estudar para a prova').click();
  await botao(pagina, 'Com estrela').click();
  await visivel(pagina.getByText('Estudar para a prova'));
  await botao(pagina, 'Minhas tarefas').click();

  await pagina.getByRole('checkbox', { name: 'Concluir: Estudar para a prova' }).click();
  await visivel(pagina.getByText('Tudo concluído'));
  await botao(pagina, 'Concluídas (1)').click();

  await pagina.getByRole('checkbox', { name: 'Reabrir: Estudar para a prova' }).click();
  await visivel(pagina.getByRole('heading', { name: 'Hoje', exact: true }));
  assert.equal(await pagina.getByText('Tudo concluído').count(), 0);
  assert.deepEqual(erros, []);
});

test('tarefa: ao concluir, a linha mostra a marca e o risco antes de sair da lista', async (t) => {
  const { pagina, erros } = await abrir(t);

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Pagar o boleto');
  await botao(pagina, 'Salvar').click();
  await visivel(pagina.getByText('Pagar o boleto'));

  // O toque e a leitura acontecem no mesmo passo, para ver a tela logo depois do toque.
  const logoDepois = await pagina.evaluate((chave) => {
    const check = document.querySelector('.tarefa-check');
    check.click();
    const linha = check.closest('.tarefa');
    return {
      naTela: linha.isConnected,
      classes: [...linha.classList],
      marcado: check.getAttribute('aria-checked'),
      salvaComoFeita: JSON.parse(localStorage.getItem(chave)).tarefas[0].feita,
    };
  }, CHAVE);
  assert.deepEqual(logoDepois, {
    naTela: true,
    classes: ['tarefa', 'concluindo'],
    marcado: 'true',
    salvaComoFeita: true,
  });

  // Depois da animação a lista é redesenhada e a tarefa passa para as concluídas.
  await visivel(pagina.getByText('Tudo concluído'));
  await visivel(botao(pagina, 'Concluídas (1)'));
  assert.equal(await pagina.locator('.tarefa.concluindo').count(), 0);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------------- painel

test('painel: rotina de agora, hábitos que faltam e tarefas de hoje; marca e conclui ali e leva às abas', async (t) => {
  const dia = '2026-11-13'; // o relógio começa nesse dia, às 07:10
  const item = (id, texto, hora = null) => ({ id, tipo: 'item', texto, hora, habitoId: null });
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
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'painel',
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          item('i1', 'Levantar', '06:30'),
          item('i2', 'Beber água'),
          item('i3', 'Arrumar a cama'),
          item('i4', 'Sair'),
        ],
      },
    ],
    habitos: [
      { id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao' },
      { id: 'h2', nome: 'Água', cor: 'azul', tipo: 'simnao' },
      { id: 'h3', nome: 'Antigo', cor: 'azul', tipo: 'simnao', arquivado: true },
    ],
    registros: { h1: { [dia]: 'feito' } },
    listas: [{ id: 'l', nome: 'Faculdade' }],
    tarefas: [
      tarefa('t1', 'Entregar o relatório', '2020-01-02'),
      tarefa('t2', 'Prova', dia, { hora: '19:30' }),
      tarefa('t3', 'Coisa do futuro', '2099-01-01'),
      tarefa('t4', 'Já feita', dia, { feita: true, feitaEm: 5 }),
    ],
  });
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: (contexto) => contexto.clock.install({ time: new Date('2026-11-13T07:10:00-03:00') }),
  });
  const meta = (bloco) => pagina.locator(`[data-bloco="${bloco}"] .painel-titulo small`);
  const barras = () => pagina.locator('[data-bloco="barras"] .painel-barra b').allTextContents();
  const textosDaRotina = () => pagina.locator('[data-bloco="rotina"] .rotina-texto').allTextContents();

  assert.equal(await pagina.title(), 'Painel - Foco');
  await visivel(pagina.locator('.painel-data'));
  assert.equal(await meta('habitos').textContent(), '1 de 2');
  assert.equal(await meta('rotina').textContent(), '0 de 4');
  assert.deepEqual(await barras(), ['1/2', '0/4', '0/2']); // Disciplina, Execução, Entrega
  assert.equal(await meta('tarefas').textContent(), '2');
  assert.deepEqual(await pagina.locator('[data-bloco="tarefas"] .tarefa-titulo').allTextContents(), [
    'Entregar o relatório',
    'Prova',
  ]);
  // A atrasada vem primeiro e mostra a data dela em destaque; a de hoje mostra só a hora.
  assert.deepEqual(await pagina.locator('[data-bloco="tarefas"] .tarefa-sub').allTextContents(), [
    '2 de jan. de 2020',
    '19:30',
  ]);
  assert.deepEqual(await pagina.locator('[data-bloco="tarefas"] .tarefa-sub.atrasada').allTextContents(), [
    '2 de jan. de 2020',
  ]);
  assert.equal(
    await pagina.locator('[data-bloco="tarefas"] .tarefa').first().locator('.tarefa-sub.atrasada').count(),
    1,
  );
  assert.deepEqual(await textosDaRotina(), ['Levantar', 'Beber água', 'Arrumar a cama', 'Sair']);

  // Marcar o item de agora ali mesmo conta na rotina e vale na aba Rotinas.
  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  await visivel(pagina.getByText('1 de 4'));
  assert.equal(await meta('rotina').textContent(), '1 de 4');
  assert.deepEqual(await barras(), ['1/2', '1/4', '0/2']);
  assert.deepEqual(await textosDaRotina(), ['Levantar', 'Beber água', 'Arrumar a cama', 'Sair']);
  assert.equal(await pagina.getByRole('checkbox', { name: /Levantar/ }).getAttribute('aria-checked'), 'true');

  // Concluir uma tarefa ali mesmo.
  await pagina.getByRole('checkbox', { name: 'Concluir: Prova' }).click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('[data-bloco="tarefas"] .tarefa').length === 1,
    null,
    ESPERA,
  );
  assert.equal(await meta('tarefas').textContent(), '1');

  // O + do painel cria tarefa; o título do bloco da rotina leva à aba Rotinas.
  assert.equal(await pagina.locator('#fab').getAttribute('aria-label'), 'Nova tarefa');
  await pagina.locator('[data-bloco="rotina"] .painel-titulo').click();
  await esperarTitulo(pagina, 'Rotinas - Foco');
  assert.deepEqual(JSON.parse(await lerSalvo(pagina, CHAVE)).marcasRotina.porRotina.r, ['i1']);
  // E a marca feita no Painel aparece na tela da aba: a nota aberta mostra o item marcado.
  await visivel(pagina.getByText('Mais 1 item marcado'));
  await pagina.getByRole('button', { name: 'Manhã' }).click();
  await visivel(pagina.getByRole('checkbox', { name: /Levantar/ }));
  assert.equal(await pagina.getByRole('checkbox', { name: /Levantar/ }).getAttribute('aria-checked'), 'true');
  assert.deepEqual(erros, []);
});

test('subtarefas: criar, marcar, editar e remover na tarefa aberta; na lista ficam recuadas; a repetição leva todas por fazer', async (t) => {
  const { pagina, erros } = await abrir(t);
  const tarefas = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas;
  const resumo = (tarefa) => tarefa.subtarefas.map((s) => [s.titulo, s.feita]);
  const nova = pagina.getByLabel('Nova subtarefa');
  const abrirTarefa = () =>
    pagina.locator('li.tarefa:not(.subtarefa) .tarefa-corpo', { hasText: 'Viagem' }).first().click();
  const voltarParaALista = async () => {
    await botao(pagina, 'Voltar').click();
    await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  };
  const naLista = () => pagina.locator('.tasks li.subtarefa .tarefa-titulo').allTextContents();

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Viagem');
  await botao(pagina, 'Salvar').click();

  // Enter acrescenta e deixa o campo pronto para a próxima; o texto ainda no campo entra ao voltar.
  await abrirTarefa();
  await botao(pagina, 'Adicionar subtarefas').click();
  await nova.fill('Comprar passagem');
  await nova.press('Enter');
  await nova.fill('Reservar hotel');
  await nova.press('Enter');
  await nova.fill('  Fazer a mala  ');
  await voltarParaALista();
  assert.deepEqual(await naLista(), ['Comprar passagem', 'Reservar hotel', 'Fazer a mala']);
  assert.deepEqual(resumo((await tarefas())[0]), [
    ['Comprar passagem', false],
    ['Reservar hotel', false],
    ['Fazer a mala', false],
  ]);

  // Na tarefa aberta: marcar uma, corrigir o texto de outra e remover a terceira. Vale na hora.
  await abrirTarefa();
  await pagina.getByRole('checkbox', { name: 'Subtarefa feita: Comprar passagem' }).click();
  await pagina.locator('dialog[open] input[aria-label="Subtarefa"]').nth(1).fill('Reservar o hotel');
  await botao(pagina, 'Remover a subtarefa Fazer a mala').click();
  await voltarParaALista();
  assert.deepEqual(resumo((await tarefas())[0]), [
    ['Comprar passagem', true],
    ['Reservar o hotel', false],
  ]);
  // A feita sai da lista; a por fazer fica recuada sob a mãe.
  assert.deepEqual(await naLista(), ['Reservar o hotel']);

  // Tarefa que repete: ao concluir, a próxima ocorrência leva as subtarefas, todas por fazer.
  await abrirTarefa();
  await botao(pagina, 'Adicionar data/hora').click();
  await pagina.getByLabel('Repetir').selectOption('dia');
  await botao(pagina, 'Concluído').click();
  await voltarParaALista();
  await pagina.getByRole('checkbox', { name: 'Concluir: Viagem' }).click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('.tasks li.subtarefa').length === 2,
    null,
    ESPERA,
  );
  const [concluida, proxima] = await tarefas();
  assert.deepEqual([concluida.feita, proxima.feita], [true, false]);
  assert.deepEqual(resumo(concluida), [
    ['Comprar passagem', true],
    ['Reservar o hotel', false],
  ]);
  assert.deepEqual(resumo(proxima), [
    ['Comprar passagem', false],
    ['Reservar o hotel', false],
  ]);
  const idsDaConcluida = new Set(concluida.subtarefas.map((s) => s.id));
  assert.equal(
    proxima.subtarefas.some((s) => idsDaConcluida.has(s.id)),
    false,
  );

  // Concluir a subtarefa pela lista: sai das pendentes e fica marcada na tarefa.
  await pagina.getByRole('checkbox', { name: 'Concluir: Reservar o hotel' }).click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('.tasks li.subtarefa').length === 1,
    null,
    ESPERA,
  );
  assert.deepEqual(resumo((await tarefas())[1]), [
    ['Comprar passagem', false],
    ['Reservar o hotel', true],
  ]);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------ férias e feriados

test('pausas: férias e feriados deixam os hábitos de folga e a pontuação não cai', async (t) => {
  // O relógio começa no sábado, 14/11/2026. A Leitura foi feita de 08 a 12; a sexta 13 ficou em branco.
  const feitos = Object.fromEntries(['08', '09', '10', '11', '12'].map((d) => [`2026-11-${d}`, 'feito']));
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'habitos',
    habitos: [{ id: 'h', nome: 'Leitura', cor: 'azul', tipo: 'simnao' }],
    registros: { h: feitos },
  });
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: (contexto) => contexto.clock.install({ time: new Date('2026-11-14T10:00:00-03:00') }),
  });
  const pausasSalvas = async () =>
    JSON.parse(await lerSalvo(pagina, CHAVE)).pausas.map((p) => [p.nome, p.de, p.ate]);
  // Estabilidade da Leitura, na visão geral da tela do hábito (como no Loop): o dia em branco que o
  // hábito pedia faz a pontuação cair; dia de pausa, não.
  const estabilidadeDaLeitura = async () => {
    await botao(pagina, 'Leitura').click();
    const texto = await pagina.locator('dialog[open] .visao-numero b').first().textContent();
    await botao(pagina, 'Voltar').click();
    await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
    return texto;
  };
  // A linha de Pausas na lista mostra a pausa em curso ou a próxima; sem nenhuma das duas, nada.
  // nomes: as pausas mostradas na página, na ordem em que aparecem (a mais recente primeiro).
  const abrirPausas = async (resumo, nomes) => {
    await abrirAjustesDosHabitos(pagina);
    assert.equal(await resumoDaSecao(pagina, 'pausas'), resumo);
    await entrarNaSecao(pagina, 'pausas');
    await visivel(pagina.getByRole('heading', { name: 'Pausas' }));
    assert.deepEqual(await pagina.locator('dialog[open] .tarefa-titulo').allTextContents(), nomes);
  };
  const fecharPausas = async () => {
    await fecharAjustes(pagina);
    await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  };
  const sexta = pagina.getByRole('button', { name: /^Leitura, sex\., dia 13/ });

  // Sem pausa, a sexta em branco pesou na pontuação.
  assert.equal(await estabilidadeDaLeitura(), '22%');
  assert.equal(await sexta.getAttribute('aria-label'), 'Leitura, sex., dia 13: não feito');

  // Feriado na sexta (sem a data final, vale um dia só): a sequência volta e nada é gravado no dia.
  await abrirPausas('', []);
  await visivel(pagina.getByText('Nenhuma pausa cadastrada.'));
  await pagina.getByLabel('Nome', { exact: true }).fill('Feriado');
  await pagina.getByLabel('De', { exact: true }).fill('2026-11-13');
  await botao(pagina, 'Adicionar').click();
  await visivel(pagina.locator('dialog[open] .tarefa', { hasText: 'Feriado' }).getByText('sex., 13 de nov.'));
  await fecharPausas();
  assert.deepEqual(await pausasSalvas(), [['Feriado', '2026-11-13', '2026-11-13']]);
  assert.equal(await sexta.getAttribute('aria-label'), 'Leitura, sex., dia 13: folga');
  assert.match(await sexta.getAttribute('class'), /folga-auto/);
  assert.equal(await estabilidadeDaLeitura(), '23%');
  assert.equal(Object.hasOwn(JSON.parse(await lerSalvo(pagina, CHAVE)).registros.h, '2026-11-13'), false);

  // Férias com as datas trocadas entram em ordem; cobrindo hoje, o Painel tira o hábito da conta.
  await abrirPausas('', ['Feriado']);
  await pagina.getByLabel('De', { exact: true }).fill('2026-11-16');
  await pagina.getByLabel('Até (opcional)').fill('2026-11-14');
  await botao(pagina, 'Adicionar').click();
  await visivel(
    pagina.locator('dialog[open] .tarefa', { hasText: 'Pausa' }).getByText(/14 de nov\. a .*16 de nov\./),
  );
  await fecharPausas();
  assert.deepEqual(await pausasSalvas(), [
    ['Feriado', '2026-11-13', '2026-11-13'],
    ['Pausa', '2026-11-14', '2026-11-16'],
  ]);
  await botao(pagina, 'Painel').click();
  await visivel(pagina.locator('.painel-data'));
  assert.equal(await pagina.locator('[data-bloco="habitos"]').count(), 0);

  // Excluir o feriado: a sexta volta a ser um dia em branco e a sequência quebra de novo.
  await botao(pagina, 'Hábitos').click();
  await abrirPausas('Pausa até seg., 16 de nov.', ['Pausa', 'Feriado']);
  await botao(pagina, 'Excluir a pausa Feriado').click();
  await fecharPausas();
  assert.deepEqual(await pausasSalvas(), [['Pausa', '2026-11-14', '2026-11-16']]);
  assert.equal(await sexta.getAttribute('aria-label'), 'Leitura, sex., dia 13: não feito');
  assert.equal(await estabilidadeDaLeitura(), '22%');
  assert.deepEqual(erros, []);
});

test('painel: o item do horário atual, quanto falta para o próximo e as sequências em risco', async (t) => {
  // O relógio começa na sexta, 13/11/2026, às 07:10.
  const item = (id, texto, hora = null) => ({ id, tipo: 'item', texto, hora, habitoId: null });
  const seguidos = (n, valor) =>
    Object.fromEntries(
      Array.from({ length: n }, (_, i) => [`2026-11-${String(12 - i).padStart(2, '0')}`, valor]),
    );
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'painel',
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          item('i1', 'Levantar', '06:30'),
          item('i2', 'Arrumar a cama'),
          item('i3', 'Café', '07:00'),
          item('i4', 'Mochila'),
          item('i5', 'Chave'),
          item('i6', 'Ônibus'),
          item('i7', 'Bater o ponto', '09:00'),
        ],
      },
    ],
    marcasRotina: { data: '2026-11-13', porRotina: { r: ['i2'] } },
    habitos: [
      { id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao' },
      { id: 'h2', nome: 'Água', cor: 'azul', tipo: 'numero', unidade: 'copos', meta: 8 },
      { id: 'h3', nome: 'Alongar', cor: 'azul', tipo: 'simnao' },
      { id: 'h4', nome: 'Já feito', cor: 'azul', tipo: 'simnao' },
    ],
    registros: {
      h1: seguidos(5, 'feito'),
      h2: seguidos(3, 8),
      h3: { '2026-11-12': 'feito' }, // um dia só não é sequência
      h4: { ...seguidos(9, 'feito'), '2026-11-13': 'feito' },
    },
  });
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: (contexto) => contexto.clock.install({ time: new Date('2026-11-13T07:10:00-03:00') }),
  });
  const linhas = () => pagina.locator('[data-bloco="rotina"] .rotina-item').allTextContents();
  const destaque = (seletor = '') =>
    pagina.locator(`[data-bloco="rotina"] .painel-agora${seletor}`).allTextContents();
  const emRisco = () => pagina.locator('[data-bloco="habitos"] .painel-risco').allTextContents();

  // Bloco vazio não deixa texto solto na tela: o Painel só tem elementos, nunca a palavra "null".
  const soElementos = () =>
    pagina.evaluate(() => {
      const conteudo = document.querySelector('#conteudo');
      return (
        [...conteudo.childNodes].every((no) => no.nodeType === 1) && !conteudo.textContent.includes('null')
      );
    });

  // 07:10: o item das 07:00 é o de agora; o das 06:30 ficou para trás; o das 09:00 aparece com a contagem.
  await visivel(pagina.getByText('1 de 7 · 1 atrasado'));
  assert.deepEqual(await linhas(), [
    '07:00Café',
    'Mochila',
    'Chave',
    'Ônibus',
    '09:00Bater o pontoem 1 h 50',
  ]);
  // O destaque é a linha das 07:00, e só ela; ainda não está feita.
  assert.deepEqual(await destaque(), ['07:00Café']);
  assert.deepEqual(await destaque('.feito'), []);
  assert.equal(await soElementos(), true, 'sem tarefa para hoje'); // o bloco das tarefas está vazio

  // Marcar o item de agora: ele continua ali, marcado, para o toque seguinte desmarcar.
  await pagina.getByRole('checkbox', { name: /Café/ }).click();
  await visivel(pagina.getByText('2 de 7 · 1 atrasado'));
  assert.equal(await pagina.getByRole('checkbox', { name: /Café/ }).getAttribute('aria-checked'), 'true');
  assert.deepEqual(await linhas(), [
    '07:00Café',
    'Mochila',
    'Chave',
    'Ônibus',
    '09:00Bater o pontoem 1 h 50',
  ]);
  // Marcado, o item de agora continua no destaque, como feito.
  assert.deepEqual(await destaque('.feito'), ['07:00Café']);

  // O relógio anda com o Painel aberto: às 09:00 o item do ponto vira o de agora.
  await pagina.clock.fastForward('01:50:00');
  await visivel(pagina.locator('.painel-agora', { hasText: 'Bater o ponto' }));
  assert.deepEqual(await linhas(), ['09:00Bater o ponto', '06:30Levantar', 'Mochila', 'Chave']);
  assert.deepEqual(await destaque(), ['09:00Bater o ponto']);
  await visivel(pagina.getByText('2 de 7 · 1 atrasado')); // só item com horário conta como atrasado

  // Sequências em risco: na linha do hábito; feito hoje e sequência de um dia ficam fora.
  assert.deepEqual(await emRisco(), ['5 dias seguidos', '3 dias seguidos']);
  assert.deepEqual(
    await pagina.locator('[data-bloco="habitos"] .painel-habito-nome span').allTextContents(),
    ['Leitura', 'Água', 'Alongar'],
  );

  // Marcar ali mesmo: sim ou não vira feito na hora; o numérico abre a quantidade.
  await botao(pagina, 'Leitura, hoje: não feito').click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('[data-bloco="habitos"] .painel-habito').length === 2,
    null,
    ESPERA,
  );
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).registros.h1['2026-11-13'], 'feito');
  await pagina.getByRole('button', { name: /^Água, hoje/ }).click();
  await pagina.getByLabel(/Quantidade/).fill('8');
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('[data-bloco="habitos"] .painel-habito').length === 1,
    null,
    ESPERA,
  );
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).registros.h2['2026-11-13'], 8);
  assert.deepEqual(await emRisco(), []); // nenhuma sequência em risco sobrou
  assert.equal(await soElementos(), true, 'sem sequência em risco e sem tarefa'); // só elementos, nunca "null"
  assert.deepEqual(erros, []);
});

// ----------------------------------------------------------------- lembretes

test('lembretes: a primeira tarefa com data pede a permissão e agenda o aviso; concluir cancela', async (t) => {
  const { pagina, erros } = await abrir(t, { preparar: comLembretes('prompt') });
  const pendentes = (n) =>
    pagina.waitForFunction(
      (esperado) =>
        window.sistemaDeLembretes.pendentes.filter((x) => x.extra.tipo === 'tarefa').length === esperado,
      n,
      ESPERA,
    );

  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Reunião');
  await botao(pagina, 'Definir data/hora').click();
  await botao(pagina, 'Amanhã').click();
  await pagina.locator('dialog[open] input[type=time]').fill('14:30');
  await botao(pagina, 'Concluído').click();
  await botao(pagina, 'Salvar').click();
  await pendentes(1);

  const sistema = await pagina.evaluate(() => window.sistemaDeLembretes);
  assert.equal(sistema.pedidos, 1);
  const [aviso] = sistema.pendentes.filter((x) => x.extra.tipo === 'tarefa');
  assert.equal(aviso.title, 'Reunião');
  assert.equal(aviso.body, 'Minhas tarefas');
  assert.equal(aviso.isExactNotification, false); // nunca abre a tela de "Alarmes e lembretes"
  assert.equal(aviso.schedule.allowWhileIdle, true);
  assert.ok(Number.isInteger(aviso.id) && aviso.id > 0);
  const quando = await pagina.evaluate((iso) => {
    const data = new Date(iso);
    const amanha = new Date();
    amanha.setDate(amanha.getDate() + 1);
    return [data.getHours(), data.getMinutes(), data.getDate() === amanha.getDate()];
  }, aviso.schedule.at);
  assert.deepEqual(quando, [14, 30, true]);

  // Tarefa sem data não avisa, e a permissão não é pedida de novo.
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Sem data');
  await botao(pagina, 'Salvar').click();
  await visivel(pagina.locator('.tarefa-titulo', { hasText: 'Sem data' }));

  await pagina.getByRole('checkbox', { name: 'Concluir: Reunião' }).click();
  await pendentes(0);
  assert.equal(await pagina.evaluate(() => window.sistemaDeLembretes.pedidos), 1);
  assert.deepEqual(erros, []);
});

test('prazos: conta mensal com aviso antecipado, contagem regressiva e atrasada sem mudar de data', async (t) => {
  // O relógio começa no sábado, 14/11/2026, às 10:00. A tarefa atrasada venceu na terça, dia 10.
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'tarefas',
    listas: [{ id: 'l', nome: 'Casa' }],
    tarefas: [
      { id: 'velha', listaId: 'l', titulo: 'Devolver o livro', prazo: '2026-11-10', criadaEm: 1 },
      { id: 'longe', listaId: 'l', titulo: 'Renovar a matrícula', prazo: '2026-11-26', criadaEm: 2 },
    ],
  });
  const lembretes = comLembretes('granted');
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: async (contexto) => {
      await contexto.clock.install({ time: new Date('2026-11-14T10:00:00-03:00') });
      await lembretes(contexto);
    },
  });
  const tarefas = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas;
  // Espera o sistema ter, para uma tarefa, exatamente estes momentos agendados (relógio local).
  // O app agenda um instante depois de salvar, então conferir na hora pegaria o plano antigo.
  const agendados = (titulo, esperado) =>
    pagina.waitForFunction(
      ([nome, momentos]) => {
        const p = (v) => String(v).padStart(2, '0');
        const dela = window.sistemaDeLembretes.pendentes
          .filter((x) => x.title === nome)
          .map((x) => new Date(x.schedule.at))
          .map((d) => `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`)
          .sort();
        return dela.join() === momentos.join();
      },
      [titulo, esperado],
      ESPERA,
    );
  const linha = (titulo) => pagina.locator('.tarefa', { hasText: titulo });

  // Na linha, a data em um chip, como no Google Tasks; a atrasada fica em vermelho, sem mudar de data.
  await visivel(linha('Renovar a matrícula').locator('.tarefa-data', { hasText: 'qui., 26 de nov.' }));
  const atrasada = linha('Devolver o livro').locator('.tarefa-data.atrasada');
  assert.equal(await atrasada.textContent(), 'ter., 10 de nov.');
  assert.equal((await tarefas()).find((x) => x.id === 'velha').prazo, '2026-11-10');

  // Conta mensal pelo menu da lista.
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Nova conta mensal').click();
  await visivel(pagina.getByRole('heading', { name: 'Nova conta mensal' }));
  await pagina.getByLabel('Nome').fill('Luz');
  assert.equal(await pagina.getByLabel('Dia do vencimento').inputValue(), '14'); // o dia de hoje
  await pagina.getByLabel('Valor (opcional)').fill('cento e vinte');
  await botao(pagina, 'Salvar').click();
  await visivel(pagina.getByRole('heading', { name: 'Nova conta mensal' })); // valor que não é número não passa
  await pagina.getByLabel('Valor (opcional)').fill('120');
  await pagina.getByLabel('Dia do vencimento').fill('20');
  await botao(pagina, 'Salvar').click();

  const titulo = 'Luz - R$ 120,00';
  await visivel(linha(titulo).locator('.tarefa-data', { hasText: 'sex., 20 de nov.' }).locator('.icone'));
  const conta = (await tarefas()).find((x) => x.titulo === titulo);
  assert.deepEqual(
    [conta.prazo, conta.repeticao, conta.avisos, conta.listaId],
    ['2026-11-20', { cada: 1, unidade: 'mes' }, [1, 3], 'l'],
  );
  // A conta nasce com a lista de subtarefas vazia: sem ela, a linha da tarefa quebraria.
  assert.deepEqual(conta.subtarefas, []);
  // Avisa 3 dias antes, 1 dia antes, no dia e, se ficar pendente, na manhã seguinte.
  await agendados(titulo, ['17/11 09:00', '19/11 09:00', '20/11 09:00', '21/11 09:00']);

  // Pagar a conta: a do mês seguinte já fica alocada, com os mesmos avisos.
  await pagina.getByRole('checkbox', { name: `Concluir: ${titulo}` }).click();
  await agendados(titulo, ['17/12 09:00', '19/12 09:00', '20/12 09:00', '21/12 09:00']);
  const proxima = (await tarefas()).find((x) => x.titulo === titulo && !x.feita);
  assert.deepEqual([proxima.prazo, proxima.avisos], ['2026-12-20', [1, 3]]);

  // Aviso antecipado em qualquer tarefa, na data/hora da tarefa aberta; tirar a data tira os avisos.
  await linha('Renovar a matrícula').locator('.tarefa-corpo').click();
  await botao(pagina, 'Mudar data/hora').click();
  await botao(pagina, 'Avisar 7 dias antes').click();
  await botao(pagina, 'Avisar 1 dia antes').click();
  assert.equal(await botao(pagina, 'Avisar 7 dias antes').getAttribute('aria-pressed'), 'true');
  await botao(pagina, 'Concluído').click();
  await visivel(pagina.getByText('Avisa 1 e 7 dias antes'));
  await botao(pagina, 'Voltar').click();
  await agendados('Renovar a matrícula', ['19/11 09:00', '25/11 09:00', '26/11 09:00', '27/11 09:00']);
  assert.deepEqual((await tarefas()).find((x) => x.id === 'longe').avisos, [1, 7]);

  await linha('Renovar a matrícula').locator('.tarefa-corpo').click();
  await botao(pagina, 'Remover data/hora').click();
  await visivel(botao(pagina, 'Adicionar data/hora'));
  await botao(pagina, 'Voltar').click();
  await agendados('Renovar a matrícula', []);
  const semData = (await tarefas()).find((x) => x.id === 'longe');
  assert.deepEqual([semData.prazo, semData.avisos], [null, []]);

  // Outra conta, sem valor no título.
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Nova conta mensal').click();
  await pagina.getByLabel('Nome').fill('Internet');
  await pagina.getByLabel('Dia do vencimento').fill('5');
  await botao(pagina, 'Salvar').click();
  await visivel(linha('Internet').locator('.tarefa-data', { hasText: 'sáb., 5 de dez.' })); // 05/12
  assert.deepEqual(erros, []);
});

test('lembretes: só com data avisa às 9h, e desligar em Ajustes cancela tudo', async (t) => {
  const salvo = JSON.stringify({
    versao: 4,
    aba: 'tarefas',
    listas: [{ id: 'l', nome: 'Faculdade' }],
    tarefas: [
      {
        id: 't',
        listaId: 'l',
        titulo: 'Prova',
        notas: 'Levar o certificado',
        prazo: '2099-01-01',
        hora: null,
        estrela: false,
        feita: false,
        criadaEm: 1,
        feitaEm: null,
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo, preparar: comLembretes('granted') });
  const pendentes = (n) =>
    pagina.waitForFunction(
      (esperado) =>
        window.sistemaDeLembretes.pendentes.filter((x) => x.extra.tipo === 'tarefa').length === esperado,
      n,
      ESPERA,
    );

  await pendentes(1);
  const [aviso] = await pagina.evaluate(() =>
    window.sistemaDeLembretes.pendentes.filter((x) => x.extra.tipo === 'tarefa'),
  );
  assert.equal(aviso.body, 'Faculdade · Levar o certificado');
  assert.deepEqual(
    await pagina.evaluate((iso) => [new Date(iso).getHours(), new Date(iso).getMinutes()], aviso.schedule.at),
    [9, 0],
  );

  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'notificacoes');
  await visivel(pagina.getByText('Tarefa com horário avisa na hora; só com data, às 9h.'));
  await pagina.getByRole('switch', { name: 'Lembretes ligados' }).click();
  await visivel(pagina.getByRole('switch', { name: 'Lembretes desligados' }));
  await visivel(pagina.getByText('Nenhuma tarefa avisa.'));
  // Desligado, nada avisa: nem as tarefas, nem os avisos do dia.
  await pagina.waitForFunction(() => window.sistemaDeLembretes.pendentes.length === 0, null, ESPERA);
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).lembretes, false);

  // Ligar de novo agenda outra vez.
  await pagina.getByRole('switch', { name: 'Lembretes desligados' }).click();
  await pendentes(1);
  assert.deepEqual(erros, []);
});

test('lembretes: com 60 tarefas atrasadas, o lembrete que só passou da hora não é cancelado', async (t) => {
  // O relógio começa no sábado, 14/11/2026, às 10:00. Sessenta tarefas venceram ontem (é o
  // limite de lembretes agendados) e uma reunião avisa às 10:01.
  const atrasadas = Array.from({ length: 60 }, (_, i) => ({
    id: `a${i}`,
    listaId: 'l',
    titulo: `Atrasada ${i}`,
    prazo: '2026-11-13',
    criadaEm: i + 1,
  }));
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'tarefas',
    listas: [{ id: 'l', nome: 'Casa' }],
    tarefas: [
      ...atrasadas,
      { id: 'r', listaId: 'l', titulo: 'Reunião', prazo: '2026-11-14', hora: '10:01', criadaEm: 100 },
    ],
    avisosDoDia: { manha: false, noite: false, rotina: false, habitos: false },
  });
  const lembretes = comLembretes('granted');
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: async (contexto) => {
      await contexto.clock.install({ time: new Date('2026-11-14T10:00:00-03:00') });
      await lembretes(contexto);
    },
  });
  const agendado = (titulo) =>
    pagina.waitForFunction(
      (nome) => window.sistemaDeLembretes.pendentes.some((x) => x.title === nome),
      titulo,
      ESPERA,
    );
  const titulos = () => pagina.evaluate(() => window.sistemaDeLembretes.pendentes.map((x) => x.title));

  await agendado('Reunião');
  assert.deepEqual(await titulos(), ['Reunião']); // as atrasadas já passaram da hora: não agendam

  // Passa das 10:01: a notificação da reunião foi entregue e está na tela do celular.
  await pagina.clock.fastForward('00:02:00');

  // Qualquer gravação refaz o plano. A reunião continua pendente, então o aviso dela fica:
  // sumir da tela só quando a tarefa for concluída.
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Comprar pão');
  await botao(pagina, 'Definir data/hora').click();
  await botao(pagina, 'Amanhã').click();
  await botao(pagina, 'Concluído').click();
  await botao(pagina, 'Salvar').click();
  await agendado('Comprar pão');
  assert.deepEqual((await titulos()).sort(), ['Comprar pão', 'Reunião']);

  // Concluir a reunião cancela o aviso dela.
  await pagina.getByRole('checkbox', { name: 'Concluir: Reunião' }).click();
  await pagina.waitForFunction(
    () => !window.sistemaDeLembretes.pendentes.some((x) => x.title === 'Reunião'),
    null,
    ESPERA,
  );
  assert.deepEqual(await titulos(), ['Comprar pão']);
  assert.deepEqual(erros, []);
});

test('lembretes: com a notificação bloqueada nada é agendado nem pedido; no navegador a seção explica', async (t) => {
  const tarefa = { id: 't', listaId: 'l', titulo: 'Prova', prazo: '2099-01-01', criadaEm: 1 };
  const salvo = JSON.stringify({ versao: 4, listas: [{ id: 'l', nome: 'Faculdade' }], tarefas: [tarefa] });

  const bloqueado = await abrir(t, { salvo, preparar: comLembretes('denied') });
  await botao(bloqueado.pagina, 'Ajustes').click();
  await entrarNaSecao(bloqueado.pagina, 'notificacoes');
  await visivel(
    bloqueado.pagina.getByText('As notificações do Foco estão bloqueadas nas configurações do Android.'),
  );
  await bloqueado.pagina.waitForTimeout(2000); // mais que a espera da sincronização
  assert.deepEqual(await bloqueado.pagina.evaluate(() => window.sistemaDeLembretes), {
    permissao: 'denied',
    pedidos: 0,
    pendentes: [],
  });

  const semPlugin = await abrir(t, { salvo });
  await botao(semPlugin.pagina, 'Ajustes').click();
  await entrarNaSecao(semPlugin.pagina, 'notificacoes');
  await visivel(semPlugin.pagina.getByText('Os lembretes das tarefas funcionam no app Android.'));
  assert.deepEqual([...bloqueado.erros, ...semPlugin.erros], []);
});

test('avisos do dia: resumo, revisão, rotina no relógio e lembrete do hábito com o botão Feito', async (t) => {
  // O relógio começa no sábado, 14/11/2026, às 06:00.
  const item = (id, texto, hora, habitoId = null) => ({ id, tipo: 'item', texto, hora, habitoId });
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'habitos',
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          item('i1', 'Levantar', '06:30'),
          item('i2', 'Ler um capítulo', '07:15', 'ler'),
          item('i3', 'Bater o ponto', '09:00'),
        ],
      },
      // Rotina do domingo (o dia seguinte ao do relógio): os avisos de amanhã vêm dela.
      { id: 'd', nome: 'Domingo', diasDaSemana: [0], itens: [item('j1', 'Passear', '10:00')] },
    ],
    habitos: [
      { id: 'ler', nome: 'Leitura', cor: 'azul', tipo: 'simnao' },
      { id: 'alongar', nome: 'Alongar', cor: 'verde', tipo: 'simnao' },
      { id: 'meditar', nome: 'Meditar', cor: 'lilas', tipo: 'simnao', arquivado: true },
    ],
    registros: { meditar: { '2026-11-14': 'pulado' } }, // folga marcada à mão; arquivado, fora das contas
  });
  const lembretes = comLembretes('granted');
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: async (contexto) => {
      await contexto.clock.install({ time: new Date('2026-11-14T06:00:00-03:00') });
      await lembretes(contexto);
    },
  });
  // Espera o sistema ter esta quantidade de avisos de cada tipo e devolve os de um tipo, em ordem.
  const avisos = async (tipo, quantos) => {
    const resultado = await pagina.waitForFunction(
      ([qual, n]) => {
        const deles = window.sistemaDeLembretes.pendentes
          .filter((x) => x.extra.tipo === qual)
          .sort((a, b) => a.schedule.at.localeCompare(b.schedule.at));
        return deles.length === n ? deles : null;
      },
      [tipo, quantos],
      ESPERA,
    );
    return resultado.jsonValue();
  };
  const corpoDe = async (tipo, quantos, corpo) => {
    await pagina.waitForFunction(
      ([qual, texto]) =>
        window.sistemaDeLembretes.pendentes.some((x) => x.extra.tipo === qual && x.body === texto),
      [tipo, corpo],
      ESPERA,
    );
    return avisos(tipo, quantos);
  };
  const tocar = (notificacao, acao) =>
    pagina.evaluate(([n, a]) => window.acoesDeLembretes.tocar(n, a), [notificacao, acao]);
  const horaLocal = (aviso) =>
    pagina.evaluate((iso) => {
      const d = new Date(iso);
      return `${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }, aviso.schedule.at);

  // Ao abrir: sete resumos e sete revisões. A rotina no relógio nasce desligada.
  const [manha] = await avisos('manha', 7);
  assert.deepEqual([manha.title, manha.body], ['Hoje, sáb., 14 de nov.', 'Rotina Manhã · 2 hábitos']);
  assert.equal(await horaLocal(manha), '14 07:00');
  const [noite] = await avisos('noite', 7);
  assert.deepEqual([noite.title, noite.body], ['Revisão do dia', 'Faltam: 2 hábitos e 3 itens da rotina.']);
  assert.equal(await horaLocal(noite), '14 22:00');
  await avisos('rotina', 0);

  // Ligada em Ajustes, a rotina de hoje e de amanhã passa a avisar no relógio.
  await abrirAjustesDosHabitos(pagina);
  await entrarNaSecao(pagina, 'notificacoes');
  const rotinaNoRelogio = pagina.getByRole('switch', { name: /Rotina no relógio/ });
  assert.equal(await rotinaNoRelogio.getAttribute('aria-checked'), 'false');
  await rotinaNoRelogio.click();
  assert.equal(await rotinaNoRelogio.getAttribute('aria-checked'), 'true');
  await fecharAjustes(pagina);
  // Três de hoje, da rotina aberta, e um de amanhã, da rotina do domingo.
  const daRotina = await avisos('rotina', 4);
  assert.deepEqual([daRotina[3].title, daRotina[3].body], ['Passear', '10:00 · Domingo']);
  assert.equal(await horaLocal(daRotina[3]), '15 10:00');
  const resumos = await avisos('manha', 7);
  assert.equal(resumos[1].body, 'Rotina Domingo · 2 hábitos');
  assert.deepEqual(
    daRotina.slice(0, 3).map((x) => [x.title, x.body]),
    [
      ['Levantar', '06:30 · Manhã'],
      ['Ler um capítulo', '07:15 · Manhã'],
      ['Bater o ponto', '09:00 · Manhã'],
    ],
  );
  assert.equal(daRotina[0].isExactNotification, false);
  await avisos('habito', 0);
  assert.deepEqual(await pagina.evaluate(() => window.acoesDeLembretes.tipos), [
    { id: 'habito-feito', actions: [{ id: 'feito', title: 'Feito' }] },
  ]);

  // Lembrete num hábito: avisa hoje e amanhã, com o botão "Feito".
  await editarHabitoPelaTela(pagina, 'Alongar');
  await pagina.getByLabel('Lembrete').fill('08:00');
  await botao(pagina, 'Salvar').click();
  await botao(pagina, 'Voltar').click();
  const [deHoje, deAmanha] = await avisos('habito', 2);
  assert.deepEqual(
    [deHoje.title, deHoje.body, deHoje.actionTypeId],
    ['Alongar', 'Hábito de hoje', 'habito-feito'],
  );
  assert.deepEqual([await horaLocal(deHoje), await horaLocal(deAmanha)], ['14 08:00', '15 08:00']);
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).habitos[1].lembrete, '08:00');

  // Hábito ligado a item com horário é avisado pela rotina: o lembrete dele não duplica.
  await editarHabitoPelaTela(pagina, 'Leitura');
  await pagina.getByLabel('Lembrete').fill('21:00');
  await botao(pagina, 'Salvar').click();
  await botao(pagina, 'Voltar').click();
  await pagina.waitForFunction(
    (chave) => JSON.parse(localStorage.getItem(chave)).habitos[0].lembrete === '21:00',
    CHAVE,
    ESPERA,
  );
  // Hoje a rotina aberta avisa pela Leitura; amanhã a rotina do domingo não tem esse item, e vale o lembrete dela.
  const comAmanha = await avisos('habito', 3);
  assert.deepEqual(
    comAmanha.map((x) => x.title),
    ['Alongar', 'Alongar', 'Leitura'],
  );

  // Tocar em "Feito": o hábito é marcado no dia do aviso, o aviso de hoje sai e a revisão acompanha.
  await tocar(deHoje, 'feito');
  await pagina.waitForFunction(
    (chave) => JSON.parse(localStorage.getItem(chave)).registros.alongar?.['2026-11-14'] === 'feito',
    CHAVE,
    ESPERA,
  );
  await esperarTitulo(pagina, 'Hábitos - Foco');
  const [soAmanha] = await avisos('habito', 2);
  assert.equal(await horaLocal(soAmanha), '15 08:00');
  await corpoDe('noite', 7, 'Faltam: 1 hábito e 3 itens da rotina.');

  // Tocar de novo no mesmo aviso não muda nada.
  await tocar(deHoje, 'feito');
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).registros.alongar['2026-11-14'], 'feito');

  // O botão "Feito" nunca passa por cima do que já está no dia: a folga marcada antes de a
  // notificação ser tocada continua folga. Também não marca dia futuro nem hábito que não existe.
  const feitoEm = (habitoId, dia) => tocar({ extra: { tipo: 'habito', dia, habitoId } }, 'feito');
  const registros = async () => JSON.parse(await lerSalvo(pagina, CHAVE)).registros;
  await feitoEm('meditar', '2026-11-14');
  assert.equal((await registros()).meditar['2026-11-14'], 'pulado');
  await feitoEm('meditar', '2026-11-15');
  await feitoEm('nao-existe', '2026-11-14');
  await feitoEm('meditar', 'amanhã');
  assert.deepEqual((await registros()).meditar, { '2026-11-14': 'pulado' });
  // Num dia em branco que já passou, marca: é o aviso de ontem tocado hoje.
  await feitoEm('meditar', '2026-11-13');
  await pagina.waitForFunction(
    (chave) => JSON.parse(localStorage.getItem(chave)).registros.meditar['2026-11-13'] === 'feito',
    CHAVE,
    ESPERA,
  );
  assert.equal((await registros()).meditar['2026-11-14'], 'pulado');

  // Tocar num aviso da rotina leva ao Painel; marcar o item tira o aviso dele.
  await tocar(daRotina[0]);
  await esperarTitulo(pagina, 'Painel - Foco');
  await pagina.getByRole('checkbox', { name: /Levantar/ }).click();
  const restantes = await avisos('rotina', 3);
  assert.equal(restantes[0].title, 'Ler um capítulo');
  await corpoDe('noite', 7, 'Faltam: 1 hábito e 2 itens da rotina.');

  // Ajustes: cada aviso do dia tem o seu interruptor. Sem a rotina no relógio, o lembrete da Leitura volta.
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'notificacoes');
  const interruptor = pagina.getByRole('switch', { name: /Rotina no relógio/ });
  assert.equal(await interruptor.getAttribute('aria-checked'), 'true');
  await interruptor.click();
  assert.equal(await interruptor.getAttribute('aria-checked'), 'false');
  await avisos('rotina', 0);
  const comLeitura = await avisos('habito', 3);
  assert.deepEqual(
    comLeitura.map((x) => x.title),
    ['Leitura', 'Alongar', 'Leitura'],
  );
  await pagina.getByRole('switch', { name: /Resumo da manhã/ }).click();
  await avisos('manha', 0);
  assert.deepEqual(JSON.parse(await lerSalvo(pagina, CHAVE)).avisosDoDia, {
    manha: false,
    noite: true,
    rotina: false,
    habitos: true,
  });

  // Desligar os lembretes cancela tudo e esconde os interruptores.
  await pagina.getByRole('switch', { name: 'Lembretes ligados' }).click();
  await pagina.waitForFunction(() => window.sistemaDeLembretes.pendentes.length === 0, null, ESPERA);
  assert.equal(await pagina.getByRole('switch', { name: /Revisão da noite/ }).isVisible(), false);
  assert.deepEqual(erros, []);
});

// ------------------------------------------------------------ agenda e clima

const CHAVE_REDE = 'foco:v1:rede';
// Segunda-feira, 16/11/2026, 10h em São Paulo.
const AGORA = new Date('2026-11-16T10:00:00-03:00');
const HORA_MS = 60 * 60 * 1000;
const AGENDA_GOOGLE = 'https://calendar.google.com/calendar/ical/exemplo/basic.ics';
const AGENDA_BLACKBOARD = 'https://exemplo.blackboard.com/webapps/calendar/calendarFeed/exemplo/learn.ics';
const ROTULO_DO_LINK = 'Link iCal';

const ical = (...eventos) =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    ...eventos.flatMap((linhas) => ['BEGIN:VEVENT', ...linhas, 'END:VEVENT']),
    'END:VCALENDAR',
  ].join('\r\n');

// O que cada endereço (host e caminho) responde. O clima vem como objeto, como o plugin
// entrega uma resposta JSON; o calendário, como texto.
const ROTAS = {
  'api.open-meteo.com/v1/forecast': {
    status: 200,
    data: {
      current: { time: '2026-11-16T10:00', temperature_2m: 24.3 },
      daily: {
        time: ['2026-11-16', '2026-11-17'],
        temperature_2m_max: [27.4, 25.1],
        temperature_2m_min: [18.4, 17.6],
        precipitation_probability_max: [60, 14],
      },
    },
  },
  'calendar.google.com/calendar/ical/exemplo/basic.ics': {
    status: 200,
    data: ical(
      ['UID:1', 'SUMMARY:Dentista', 'DTSTART;TZID=America/Sao_Paulo:20261116T140000'],
      // Toda segunda e terça desde o começo do mês: hoje e amanhã.
      ['UID:2', 'SUMMARY:Aula de cálculo', 'DTSTART:20261102T193000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU'],
      ['UID:3', 'SUMMARY:Feriado', 'DTSTART;VALUE=DATE:20261116'],
      ['UID:4', 'SUMMARY:Reunião em UTC', 'DTSTART:20261116T110000Z'], // 8h em São Paulo
      ['UID:5', 'SUMMARY:Semana que vem', 'DTSTART:20261125T100000'],
      // Daqui a 20 dias: fora do Painel (só hoje e amanhã), mas no calendário do mês.
      ['UID:7', 'SUMMARY:Prova final', 'DTSTART;VALUE=DATE:20261206'],
    ),
  },
  // O Blackboard manda para outro caminho do mesmo host: o app segue.
  'exemplo.blackboard.com/webapps/calendar/calendarFeed/exemplo/learn.ics': {
    status: 302,
    headers: { Location: '/webapps/calendar/calendarFeed/exemplo/novo.ics' },
    data: '',
  },
  'exemplo.blackboard.com/webapps/calendar/calendarFeed/exemplo/novo.ics': {
    status: 200,
    data: ical(['UID:6', 'SUMMARY:Entrega do trabalho', 'DTSTART;VALUE=DATE:20261117']),
  },
  // Este manda para fora da lista de destinos: o app não segue.
  'outro.blackboard.com/sair.ics': {
    status: 302,
    headers: { Location: 'https://example.com/entrar' },
    data: '',
  },
};

// Põe no lugar do plugin de HTTP do Android uma rede de mentira, que responde pela tabela
// acima e guarda cada chamada em window.redeDeMentira. Com 'teste:sem-rede' no
// sessionStorage, toda chamada falha, como no aparelho sem conexão.
const comRede = (contexto) =>
  contexto.addInitScript((rotas) => {
    const chamadas = [];
    window.redeDeMentira = chamadas;
    window.Capacitor = {
      Plugins: {
        CapacitorHttp: {
          get: (opcoes) => {
            chamadas.push(opcoes);
            if (sessionStorage.getItem('teste:sem-rede')) return Promise.reject(new Error('sem rede'));
            const { hostname, pathname } = new URL(opcoes.url);
            const resposta = rotas[hostname + pathname] ?? { status: 404, data: 'Não encontrado' };
            return Promise.resolve({ headers: {}, url: opcoes.url, ...resposta });
          },
        },
      },
    };
  }, ROTAS);

const chamadasDeRede = (pagina) => pagina.evaluate(() => window.redeDeMentira.map((opcoes) => opcoes.url));
const esperarChamadas = (pagina, n) =>
  pagina.waitForFunction((esperado) => window.redeDeMentira.length === esperado, n, ESPERA);
// Cada linha da agenda do Painel: [hora, título, calendário].
const agendaNaTela = (pagina) =>
  pagina
    .locator('.painel-evento')
    .evaluateAll((linhas) =>
      linhas.map((linha) => [
        linha.querySelector('.hora').textContent,
        linha.querySelector('div').firstChild.textContent,
        linha.querySelector('.tarefa-sub').textContent,
      ]),
    );
const adicionarCalendario = async (pagina, nome, link) => {
  await pagina.getByLabel('Nome do calendário').fill(nome);
  await pagina.getByLabel(ROTULO_DO_LINK).fill(link);
  await botao(pagina, 'Adicionar calendário').click();
};

test('agenda e clima: nada é pedido à rede até ligar; clima e calendário aparecem no Painel e ficam fora dos dados do app', async (t) => {
  const salvo = JSON.stringify({ versao: 5, aba: 'painel' });
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: async (contexto) => {
      await contexto.clock.install({ time: AGORA });
      await comRede(contexto);
    },
  });

  // Quem só atualizou o app: clima desligado, nenhum calendário, nenhuma chamada, nada gravado.
  await visivel(pagina.locator('.painel-data'));
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'agenda');
  await visivel(pagina.getByRole('switch', { name: 'Clima desligado' }));
  assert.deepEqual(await chamadasDeRede(pagina), []);
  assert.equal(await lerSalvo(pagina, CHAVE_REDE), null);

  // Ligar o clima faz a primeira chamada, só para o Open-Meteo e sem seguir redirecionamento.
  await pagina.getByRole('switch', { name: 'Clima desligado' }).click();
  await visivel(pagina.getByRole('switch', { name: 'Clima ligado' }));
  await esperarChamadas(pagina, 1);
  const [primeira] = await pagina.evaluate(() => window.redeDeMentira);
  assert.equal(new URL(primeira.url).origin, 'https://api.open-meteo.com');
  assert.equal(primeira.disableRedirects, true);

  // Link fora da lista de destinos, ou sem https, é recusado com mensagem e não gera chamada.
  for (const recusado of ['https://example.com/agenda.ics', AGENDA_GOOGLE.replace('https:', 'http:')]) {
    await adicionarCalendario(pagina, 'Faculdade', recusado);
    await visivel(pagina.getByRole('alert').filter({ hasText: 'Link recusado.' }));
    assert.equal(await pagina.getByRole('list', { name: 'Calendários' }).isVisible(), false);
  }
  await adicionarCalendario(pagina, '  ', AGENDA_GOOGLE);
  await visivel(pagina.getByText('Dê um nome ao calendário.'));
  assert.equal((await chamadasDeRede(pagina)).length, 1);

  // Link aceito: entra na lista só com o host; o endereço não volta para a tela.
  await adicionarCalendario(pagina, 'Pessoal', AGENDA_GOOGLE);
  await visivel(pagina.getByText('Pessoal (calendar.google.com)'));
  assert.equal(await pagina.getByLabel(ROTULO_DO_LINK).inputValue(), '');
  assert.equal(await pagina.getByRole('alert').isVisible(), false);
  assert.equal((await pagina.locator('dialog[open]').textContent()).includes('basic.ics'), false);
  await esperarChamadas(pagina, 2);

  await adicionarCalendario(pagina, 'De novo', AGENDA_GOOGLE);
  await visivel(pagina.getByText('Este link já está na lista.'));

  // O Blackboard redireciona dentro do próprio host: uma chamada para cada endereço.
  await adicionarCalendario(pagina, 'Faculdade', AGENDA_BLACKBOARD);
  await visivel(pagina.getByText('Faculdade (exemplo.blackboard.com)'));
  await esperarChamadas(pagina, 5);
  assert.deepEqual((await chamadasDeRede(pagina)).slice(2), [
    AGENDA_GOOGLE,
    AGENDA_BLACKBOARD,
    AGENDA_BLACKBOARD.replace('learn.ics', 'novo.ics'),
  ]);

  // No Painel: a linha do clima logo abaixo da data e a agenda de hoje e de amanhã, em ordem.
  await fecharAjustes(pagina);
  await visivel(pagina.getByText('24° agora · 18° a 27° · chuva 60%'));
  assert.deepEqual(await pagina.locator('[data-bloco="agenda"] .painel-dia').allTextContents(), [
    'Hoje',
    'Amanhã',
  ]);
  assert.deepEqual(await agendaNaTela(pagina), [
    ['dia inteiro', 'Feriado', 'Pessoal'],
    ['08:00', 'Reunião em UTC', 'Pessoal'],
    ['14:00', 'Dentista', 'Pessoal'],
    ['19:30', 'Aula de cálculo', 'Pessoal'],
    ['dia inteiro', 'Entrega do trabalho', 'Faculdade'],
    ['19:30', 'Aula de cálculo', 'Pessoal'],
  ]);
  assert.equal((await pagina.locator('#conteudo').textContent()).includes('null'), false);

  // Os links e o cache ficam na chave própria; os dados do app (e o backup, que é o mesmo
  // texto) não levam nada disso, nem depois de o app salvar.
  await botao(pagina, 'Tarefas').click();
  await botao(pagina, 'Painel').click();
  const dados = await lerSalvo(pagina, CHAVE);
  assert.equal(JSON.parse(dados).aba, 'painel');
  for (const trecho of ['calendar.google.com', 'blackboard', 'basic.ics', 'Dentista', 'calendarios']) {
    assert.equal(dados.includes(trecho), false, `"${trecho}" nos dados do app`);
  }
  const rede = JSON.parse(await lerSalvo(pagina, CHAVE_REDE));
  assert.equal(rede.clima, true);
  assert.deepEqual(
    rede.calendarios.map((c) => [c.nome, c.url]),
    [
      ['Pessoal', AGENDA_GOOGLE],
      ['Faculdade', AGENDA_BLACKBOARD],
    ],
  );
  // A janela guardada vai de 7 dias antes a 42 depois de hoje: as 15 aulas de segunda e terça
  // (9/11 a 22/12) e os 6 eventos soltos, e não só os 6 de hoje e amanhã.
  const guardados = rede.cache.agenda.eventos;
  assert.equal(guardados.length, 21);
  assert.deepEqual(
    guardados.filter((e) => e.titulo === 'Prova final').map((e) => e.dia),
    ['2026-12-06'],
  );

  // Recarregar com o cache novo mostra tudo sem chamar a rede de novo.
  await recarregar(pagina);
  await visivel(pagina.getByText('24° agora · 18° a 27° · chuva 60%'));
  assert.equal((await agendaNaTela(pagina)).length, 6);
  assert.deepEqual(await chamadasDeRede(pagina), []);

  // O calendário do mês mostra os eventos de além da semana: dezembro, daqui a 20 dias.
  await pagina.getByRole('button', { name: /16 de novembro/i }).click();
  const folha = pagina.getByRole('dialog');
  await botao(folha, 'Próximo mês').click();
  await visivel(folha.getByRole('button', { name: '6 de dezembro, 1 evento' }));
  assert.deepEqual(await chamadasDeRede(pagina), []);
  assert.deepEqual(erros, []);
});

test('agenda e clima: sem rede o cache continua na tela; ao voltar, lê só o que venceu; remover e desligar limpam', async (t) => {
  const salvo = JSON.stringify({ versao: 5, aba: 'painel' });
  // Guardado há três horas: tudo vencido. O segundo calendário tem link fora da lista
  // (dado adulterado): o app descarta ao ler e nunca chama esse endereço.
  const guardado = JSON.stringify({
    clima: true,
    calendarios: [
      { id: 'c1', nome: 'Pessoal', url: AGENDA_GOOGLE },
      { id: 'c2', nome: 'Fora da lista', url: 'https://example.com/agenda.ics' },
    ],
    cache: {
      agenda: {
        em: AGORA.getTime() - 3 * HORA_MS,
        eventos: [
          { calendarioId: 'c1', titulo: 'Evento guardado', dia: '2026-11-16', hora: '15:00' },
          { calendarioId: 'c2', titulo: 'De link recusado', dia: '2026-11-16', hora: null },
        ],
      },
      clima: {
        em: AGORA.getTime() - 3 * HORA_MS,
        dados: { atual: 21, dias: [{ dia: '2026-11-16', minima: 18.4, maxima: 27.4, chuva: 60 }] },
      },
    },
  });
  const { pagina, erros } = await abrir(t, {
    salvo,
    preparar: async (contexto) => {
      await contexto.clock.install({ time: AGORA });
      await comRede(contexto);
      await contexto.addInitScript(
        ([chave, valor]) => {
          if (sessionStorage.getItem('teste:rede-semeada')) return;
          sessionStorage.setItem('teste:rede-semeada', '1');
          sessionStorage.setItem('teste:sem-rede', '1');
          localStorage.setItem(chave, valor);
        },
        [CHAVE_REDE, guardado],
      );
    },
  });
  const voltarAoApp = () => pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

  // Sem rede: o app tenta, falha, e o que estava guardado continua na tela. A temperatura
  // "agora" de três horas atrás não aparece; a previsão do dia, sim.
  await esperarChamadas(pagina, 2);
  assert.deepEqual((await chamadasDeRede(pagina)).map((endereco) => new URL(endereco).hostname).sort(), [
    'api.open-meteo.com',
    'calendar.google.com',
  ]);
  await visivel(pagina.getByText('18° a 27° · chuva 60%'));
  assert.deepEqual(await agendaNaTela(pagina), [['15:00', 'Evento guardado', 'Pessoal']]);
  assert.equal(await lerSalvo(pagina, CHAVE_REDE), guardado); // falha não regrava nada

  // A rede voltou e a pessoa voltou para o app: lê tudo de novo.
  await pagina.evaluate(() => sessionStorage.removeItem('teste:sem-rede'));
  await voltarAoApp();
  await visivel(pagina.getByText('24° agora · 18° a 27° · chuva 60%'));
  await visivel(pagina.getByText('Dentista'));
  assert.equal((await agendaNaTela(pagina)).length, 5);
  assert.equal((await chamadasDeRede(pagina)).length, 4);

  // Com o cache novo, voltar para o app não pede nada.
  await voltarAoApp();
  await pagina.waitForTimeout(300);
  assert.equal((await chamadasDeRede(pagina)).length, 4);

  // Passados 31 minutos, a agenda venceu e o clima ainda não: uma chamada, para o calendário.
  await pagina.clock.fastForward('31:00');
  await voltarAoApp();
  await esperarChamadas(pagina, 5);
  assert.equal((await chamadasDeRede(pagina)).at(-1), AGENDA_GOOGLE);

  // Calendário que redireciona para fora da lista: o app não segue e não mostra nada dele.
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'agenda');
  assert.deepEqual(
    await pagina.getByRole('list', { name: 'Calendários' }).locator('li span').allTextContents(),
    ['Pessoal (calendar.google.com)'],
  );
  await adicionarCalendario(pagina, 'Outro', 'https://outro.blackboard.com/sair.ics');
  await visivel(pagina.getByText('Outro (outro.blackboard.com)'));
  await esperarChamadas(pagina, 7);
  assert.deepEqual((await chamadasDeRede(pagina)).slice(5).sort(), [
    AGENDA_GOOGLE,
    'https://outro.blackboard.com/sair.ics',
  ]);

  // Remover os calendários tira a agenda do Painel; desligar o clima tira a linha.
  await botao(pagina, 'Remover Outro').click();
  await botao(pagina, 'Remover Pessoal').click();
  await pagina.getByRole('switch', { name: 'Clima ligado' }).click();
  await visivel(pagina.getByRole('switch', { name: 'Clima desligado' }));
  await fecharAjustes(pagina);
  await pagina.waitForFunction(
    () => !document.querySelector('.painel-evento') && document.querySelectorAll('.painel-data').length === 1,
    null,
    ESPERA,
  );
  assert.deepEqual(JSON.parse(await lerSalvo(pagina, CHAVE_REDE)), {
    clima: false,
    calendarios: [],
    cache: { agenda: { em: 0, eventos: [] }, clima: { em: 0, dados: null } },
  });
  assert.equal((await chamadasDeRede(pagina)).length, 7);
  assert.deepEqual(erros, []);
});

test('agenda e clima: no navegador, sem o plugin, a seção explica e o Painel não mostra nada', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: JSON.stringify({ versao: 5, aba: 'painel' }) });
  await visivel(pagina.locator('.painel-data'));
  assert.equal(await pagina.locator('.painel-evento').count(), 0);
  assert.equal(await pagina.locator('.painel-data').count(), 1);
  // Sem tarefa para hoje, o bloco de tarefas não aparece (e não vira o texto "null").
  assert.equal((await pagina.locator('#conteudo').textContent()).includes('null'), false);

  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'agenda');
  await visivel(pagina.getByText('A agenda e o clima funcionam no app Android.'));
  assert.equal(await pagina.getByLabel(ROTULO_DO_LINK).count(), 0);
  assert.equal(await lerSalvo(pagina, CHAVE_REDE), null);
  assert.deepEqual(erros, []);
});

// ---------------------------------------------------------------------- tema

test('tema: começa escuro mesmo com o sistema em claro, e a escolha persiste', async (t) => {
  const { pagina, erros } = await abrir(t, { esquemaDeCor: 'light' });
  assert.equal(await tema(pagina), 'escuro');

  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'aparencia');
  await pagina.getByRole('radio', { name: 'Claro' }).click();
  await esperarTema(pagina, 'claro');

  await recarregar(pagina);
  await visivel(botao(pagina, 'Rotinas'));
  assert.equal(await tema(pagina), 'claro');

  // "Sistema" acompanha a preferência do aparelho, inclusive quando ela muda.
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'aparencia');
  await pagina.getByRole('radio', { name: 'Sistema' }).click();
  await esperarTema(pagina, 'claro');
  await pagina.emulateMedia({ colorScheme: 'dark' });
  await esperarTema(pagina, 'escuro');
  assert.deepEqual(erros, []);
});

// ------------------------------------------------- dados salvos com problema

test('dados inválidos: o app abre, corrige e guarda uma cópia do original', async (t) => {
  const salvo = JSON.stringify({
    versao: 2,
    aba: 'tarefas',
    tarefas: null,
    listas: [],
    habitos: [{ id: 'h', nome: 'Leitura', cor: '#zzzzzz', tipo: 'simnao' }],
  });
  const { pagina, erros } = await abrir(t, { salvo });

  await porCima(pagina.locator('.aviso').filter({ hasText: 'Dados corrigidos ao abrir' }));
  await visivel(botao(pagina, 'Minhas tarefas')); // a lista padrão foi recriada
  assert.equal(await lerSalvo(pagina, CHAVE_COPIA), salvo);

  await botao(pagina, 'Hábitos').click();
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));
  assert.deepEqual(erros, []);
});

test('texto ilegível: o app começa do zero e guarda uma cópia', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: '{quebrado' });

  await visivel(pagina.getByText(/Os dados salvos estavam ilegíveis/));
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));
  assert.equal(await lerSalvo(pagina, CHAVE_COPIA), '{quebrado');
  assert.deepEqual(erros, []);
});

test('dados de uma versão mais nova: o app não abre e não grava nada', async (t) => {
  const salvo = JSON.stringify({ versao: 99, formatoFuturo: { tarefas: ['x'] } });
  const { pagina, erros } = await abrir(t, { salvo });

  await visivel(pagina.getByText('Atualize o app'));
  assert.equal(await pagina.locator('#fab').isVisible(), false);
  assert.equal(await pagina.locator('#abas').isVisible(), false);

  await botao(pagina, 'Ajustes').count(); // dá tempo de qualquer gravação indevida acontecer
  assert.equal(await lerSalvo(pagina, CHAVE), salvo);
  assert.equal(await lerSalvo(pagina, CHAVE_COPIA), null);
  assert.deepEqual(erros, []);
});

// ---------------------------------------------------------------- duas abas

test('duas abas: o que uma grava aparece na outra, sem sobrescrever', async (t) => {
  const { pagina: abaA, erros, novaPagina } = await abrir(t);
  const abaB = await novaPagina();
  await abaB.goto(url);
  await visivel(abaB.getByText('Nenhuma rotina', { exact: true }));

  // Aba A cria um hábito.
  await botao(abaA, 'Hábitos').click();
  await botao(abaA, 'Novo hábito').click();
  await botao(abaA, 'Sim ou não').click();
  await abaA.getByLabel('Nome').fill('Leitura');
  await botao(abaA, 'Salvar').click();
  await visivel(botao(abaA, 'Leitura, hoje: não feito'));

  // Aba B recarrega sozinha e passa a ver o hábito; então cria uma tarefa.
  await visivel(botao(abaB, 'Leitura, hoje: não feito'));
  await botao(abaB, 'Tarefas').click();
  await botao(abaB, 'Nova tarefa').click();
  await abaB.getByLabel('Título').fill('Tarefa da aba B');
  await botao(abaB, 'Salvar').click();
  await visivel(abaB.getByText('Tarefa da aba B'));

  // O hábito criado na aba A continua salvo depois da gravação da aba B.
  const salvo = JSON.parse(await lerSalvo(abaB, CHAVE));
  assert.deepEqual(
    salvo.habitos.map((h) => h.nome),
    ['Leitura'],
  );
  assert.deepEqual(
    salvo.tarefas.map((x) => x.titulo),
    ['Tarefa da aba B'],
  );
  assert.deepEqual(erros, []);
});

// --------------------------------------------------------------------- backup

test('backup: os dados copiados em um aparelho são restaurados em outro', async (t) => {
  // Aparelho de origem: um hábito, e a cópia dos dados para a área de transferência.
  const origem = await abrir(t);
  await origem.pagina.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url });
  await botao(origem.pagina, 'Hábitos').click();
  await botao(origem.pagina, 'Novo hábito').click();
  await botao(origem.pagina, 'Sim ou não').click();
  await origem.pagina.getByLabel('Nome').fill('Leitura');
  await botao(origem.pagina, 'Salvar').click();
  await marcarCelula(botao(origem.pagina, 'Leitura, hoje: não feito'));
  await visivel(botao(origem.pagina, 'Leitura, hoje: feito'));

  await abrirAjustesDosHabitos(origem.pagina);
  await entrarNaSecao(origem.pagina, 'dados');
  await botao(origem.pagina, 'Copiar dados').click();
  await porCima(
    origem.pagina.locator('.aviso').filter({ hasText: 'Dados copiados: 0 rotinas, 1 hábito, 0 tarefas.' }),
  );
  const copiado = await origem.pagina.evaluate(() => navigator.clipboard.readText());
  assert.equal(JSON.parse(copiado).habitos[0].nome, 'Leitura');

  // Aparelho de destino: vazio, restaura colando o texto.
  const destino = await abrir(t);
  await botao(destino.pagina, 'Ajustes').click();
  await entrarNaSecao(destino.pagina, 'dados');
  await botao(destino.pagina, 'Colar para restaurar').click();
  await destino.pagina.getByLabel('Texto do backup').fill(copiado);
  await botao(destino.pagina, 'Conferir').click();
  await visivel(
    destino.pagina.getByText('Substituir os dados deste aparelho por 0 rotinas, 1 hábito, 0 tarefas?'),
  );
  await botao(destino.pagina, 'Substituir').click();

  await visivel(destino.pagina.getByText('Dados restaurados.'));
  await visivel(botao(destino.pagina, 'Leitura, hoje: feito')); // abriu na aba que estava no backup
  assert.equal(await destino.pagina.locator('dialog').count(), 0);

  await recarregar(destino.pagina);
  await visivel(botao(destino.pagina, 'Leitura, hoje: feito'));
  assert.deepEqual([...origem.erros, ...destino.erros], []);
});

test('restaurar recusa texto que não é backup e não mexe nos dados', async (t) => {
  const { pagina, erros } = await abrir(t);
  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  await botao(pagina, 'Salvar').click();
  const antes = await lerSalvo(pagina, CHAVE);

  await abrirAjustesDosHabitos(pagina);
  await entrarNaSecao(pagina, 'dados');
  await botao(pagina, 'Colar para restaurar').click();
  const campoDeTexto = pagina.getByLabel('Texto do backup');

  for (const [texto, recusa] of [
    ['', 'Cole o texto do backup no campo acima.'],
    ['isto não é json', 'Não consegui ler este texto. Confira se ele foi copiado inteiro.'],
    ['{}', 'Este texto não tem dados do Foco (rotinas, hábitos ou tarefas).'],
    ['{"versao":99,"habitos":[]}', /versão mais nova do app/],
  ]) {
    await campoDeTexto.fill(texto);
    await botao(pagina, 'Conferir').click();
    await visivel(pagina.getByRole('alert').filter({ hasText: recusa }));
  }

  // Backup válido, mas a pessoa desiste na confirmação: nada muda.
  await campoDeTexto.fill('{"habitos":[{"id":"x","nome":"Outro","cor":"rosa","tipo":"simnao"}]}');
  await botao(pagina, 'Conferir').click();
  await visivel(pagina.getByText(/Substituir os dados deste aparelho por/));
  await pagina.locator('dialog[open]').last().getByRole('button', { name: 'Cancelar', exact: true }).click();

  assert.equal(await lerSalvo(pagina, CHAVE), antes);
  assert.equal(await lerSalvo(pagina, CHAVE_COPIA), null);
  assert.deepEqual(erros, []);
});

test('restaurar guarda os dados anteriores na cópia de segurança', async (t) => {
  const { pagina, erros } = await abrir(t);
  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Vai ser substituído');
  await botao(pagina, 'Salvar').click();
  const antes = await lerSalvo(pagina, CHAVE);

  await abrirAjustesDosHabitos(pagina);
  await entrarNaSecao(pagina, 'dados');
  await botao(pagina, 'Colar para restaurar').click();
  await pagina
    .getByLabel('Texto do backup')
    .fill('{"aba":"habitos","habitos":[{"id":"x","nome":"Novo","cor":"rosa","tipo":"simnao"}]}');
  await botao(pagina, 'Conferir').click();
  await botao(pagina, 'Substituir').click();

  await visivel(botao(pagina, 'Novo, hoje: não feito'));
  assert.equal(await lerSalvo(pagina, CHAVE_COPIA), antes);
  assert.deepEqual(erros, []);
});

// --------------------------------------------------------------- botão voltar

test('voltar fecha a folha aberta em vez de sair do app', async (t) => {
  const { pagina, erros } = await abrir(t);
  const folhas = () => pagina.locator('dialog[open]').count();

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await visivel(pagina.getByText('Novo hábito', { exact: true }));
  await voltar(pagina);
  await pagina.waitForFunction(() => document.querySelectorAll('dialog').length === 0, null, ESPERA);

  // O app continua aberto, na mesma aba, e a folha abre de novo normalmente.
  await visivel(pagina.getByText('Nenhum hábito', { exact: true }));
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  await botao(pagina, 'Salvar').click();
  await visivel(botao(pagina, 'Leitura, hoje: não feito'));
  assert.equal(await folhas(), 0);
  assert.deepEqual(erros, []);
});

test('voltar com texto não salvo na rotina pergunta antes de descartar', async (t) => {
  const { pagina, erros } = await abrir(t);
  const folhas = () => pagina.locator('dialog[open]').count();

  await botao(pagina, 'Nova rotina').click();
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Editar como texto').click();
  await pagina.getByLabel('Itens').fill('texto que não foi salvo');

  // Primeiro voltar: a edição continua aberta e aparece a pergunta.
  await voltar(pagina);
  await visivel(pagina.getByText('Descartar as alterações?'));
  assert.equal(await folhas(), 2);

  // Segundo voltar: fecha só a pergunta; o texto continua lá.
  await voltar(pagina);
  await pagina.waitForFunction(() => document.querySelectorAll('dialog[open]').length === 1, null, ESPERA);
  assert.equal(await pagina.getByLabel('Itens').inputValue(), 'texto que não foi salvo');

  // Terceiro voltar pergunta de novo; desta vez descarta.
  await voltar(pagina);
  await botao(pagina, 'Descartar').click();
  await pagina.waitForFunction(() => document.querySelectorAll('dialog').length === 0, null, ESPERA);
  // O voltar seguinte fecha a nota, que ficou em branco e é descartada.
  await voltar(pagina);
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));

  // A conta do histórico fechou: um voltar a mais não reabre nem quebra nada.
  await botao(pagina, 'Nova rotina').click();
  await voltar(pagina);
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));
  assert.equal(await pagina.locator('dialog').count(), 0);
  assert.deepEqual(erros, []);
});

test('fechar uma folha e abrir outra em seguida não tira o app do lugar', async (t) => {
  // Regressão: o menu fecha e a edição abre no mesmo instante. Com o histórico
  // desalinhado, o fechamento seguinte voltava uma página a mais e saía do app.
  const { pagina, erros } = await abrir(t);
  const noApp = () =>
    pagina.evaluate(() => location.pathname === '/' && Boolean(document.getElementById('abas')));

  await criarRotinaPeloTexto(pagina, 'Manhã', 'Acordar');

  for (let volta = 0; volta < 3; volta += 1) {
    await botao(pagina, 'Mais opções').click();
    await botao(pagina, 'Editar como texto').click(); // fecha o menu e abre a edição
    await visivel(pagina.getByRole('heading', { name: 'Editar como texto' }));
    await botao(pagina, 'Salvar').click();
    await pagina.waitForFunction(() => document.querySelectorAll('dialog').length === 0, null, ESPERA);
  }
  await pagina.waitForTimeout(200); // dá tempo de qualquer volta indevida acontecer
  assert.equal(await noApp(), true);
  await visivel(pagina.getByRole('checkbox', { name: 'Acordar' }));

  // Sem folha aberta sobra só a guarda da nota: o voltar seguinte fecha a folha nova, e só ela.
  await botao(pagina, 'Mais opções').click();
  await visivel(botao(pagina, 'Editar como texto'));
  await voltar(pagina);
  await pagina.waitForFunction(() => document.querySelectorAll('dialog').length === 0, null, ESPERA);
  assert.equal(await noApp(), true);
  await visivel(pagina.getByRole('checkbox', { name: 'Acordar' }));
  assert.deepEqual(erros, []);
});

// --------------------------------------------------------------------- gestos

test('deslizar o dedo para o lado troca de aba e para nas pontas', async (t) => {
  const { pagina, erros } = await abrir(t, { toque: true });
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));

  // A ordem da barra é a do deslize. Na primeira vez o app abre em Rotinas, a terceira.
  const naBarra = (await pagina.locator('#abas button').allTextContents()).map((nome) => nome.trim());
  assert.deepEqual(naBarra, ['Painel', 'Hábitos', 'Rotinas', 'Tarefas']);

  // Dedo para a esquerda: vai para a aba da direita, que é a última.
  await deslizar(pagina, [400, 500], [120, 510]);
  await esperarTitulo(pagina, 'Tarefas - Foco');

  // Na última aba não há para onde avançar.
  await deslizar(pagina, [400, 500], [120, 510]);
  await visivel(pagina.getByText('Nenhuma tarefa', { exact: true }));
  assert.equal(await pagina.title(), 'Tarefas - Foco');

  // Dedo para a direita: volta uma aba por vez. A aba em que a pessoa parou fica salva.
  await deslizar(pagina, [120, 500], [400, 490]);
  await esperarTitulo(pagina, 'Rotinas - Foco');
  await deslizar(pagina, [120, 500], [400, 490]);
  await esperarTitulo(pagina, 'Hábitos - Foco');
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).aba, 'habitos');
  assert.equal(await botao(pagina, 'Hábitos').getAttribute('aria-current'), 'page');

  // Rolar a lista (movimento vertical) e um toque curto não trocam de aba.
  await deslizar(pagina, [250, 700], [270, 300]);
  await deslizar(pagina, [250, 500], [280, 500]);
  await visivel(pagina.getByText('Nenhum hábito', { exact: true }));
  assert.equal(await pagina.title(), 'Hábitos - Foco');

  // Mais um para a direita chega à primeira aba, e dali não há para onde voltar.
  await deslizar(pagina, [120, 500], [400, 490]);
  await esperarTitulo(pagina, 'Painel - Foco');
  await deslizar(pagina, [120, 500], [400, 490]);
  await visivel(botao(pagina, 'Painel'));
  assert.equal(await pagina.title(), 'Painel - Foco');
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).aba, 'painel');
  assert.deepEqual(erros, []);
});

test('trocar de aba não tira o botão + do lugar, nem por um quadro (Chrome do Android)', async (t) => {
  // Regressão: a animação de entrada desloca o conteúdo 28 px para a direita. Sem o corte na raiz
  // da página, o Chrome do Android alarga a janela de layout e o + pula por uns 200 ms. O + fica
  // preso ao canto de baixo à direita e, na lista de notas das Rotinas, é maior (o do Keep): o
  // que não pode mudar é esse canto.
  const { pagina, erros } = await abrir(t, { celular: true });
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));
  // Todas as abas da barra, da esquerda para a direita e de volta: as duas direções da animação.
  const nomes = (await pagina.locator('#abas button').allTextContents()).map((nome) => nome.trim());
  assert.ok(nomes.length >= 3, `abas na barra: ${nomes.join(', ')}`);
  for (const destino of [...nomes, ...nomes.toReversed().slice(1)]) {
    const posicoes = await pagina.evaluate(async (nome) => {
      const fab = document.getElementById('fab');
      const vistas = new Set();
      // A aba Hábitos não tem o + flutuante (no Loop ele fica no topo): só conta onde ele aparece.
      const anotar = () => {
        if (fab.hidden) return;
        const r = fab.getBoundingClientRect();
        vistas.add(`${Math.round(r.right)},${Math.round(r.bottom)}`);
      };
      anotar();
      [...document.querySelectorAll('#abas button')].find((b) => b.textContent.trim() === nome).click();
      const t0 = performance.now();
      while (performance.now() - t0 < 400) {
        anotar();
        await new Promise((f) => {
          requestAnimationFrame(f);
        });
      }
      return [...vistas];
    }, destino);
    assert.equal(posicoes.length, 1, `indo para ${destino}, o canto do + passou por ${posicoes.join(' | ')}`);
  }
  assert.deepEqual(erros, []);
});

test('deslizar na nota aberta não troca de aba; na lista de notas, troca', async (t) => {
  const salvo = JSON.stringify({
    versao: 2,
    rotinas: [
      { id: 'r', nome: 'Home office', itens: [{ id: 'i', tipo: 'item', texto: 'Acordar', hora: null }] },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo, toque: true });

  // A nota ocupa a tela, como no Keep: o dedo para o lado não leva a outra aba.
  await abrirNota(pagina, 'Home office');
  await deslizar(pagina, [400, 500], [120, 500]);
  await pagina.waitForTimeout(300);
  assert.equal(await pagina.title(), 'Rotinas - Foco');
  await visivel(pagina.getByRole('textbox', { name: 'Título' }));

  // Na lista de notas o mesmo gesto troca de aba: de Rotinas para a da direita, Tarefas.
  await botao(pagina, 'Voltar').click();
  await visivel(pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' }));
  await deslizar(pagina, [400, 600], [120, 600]);
  await esperarTitulo(pagina, 'Tarefas - Foco');
  assert.deepEqual(erros, []);
});

// --------------------------------------------------------- barras do sistema

test('barras do sistema: o topo e a barra de abas respeitam a área segura', async (t) => {
  const { pagina, erros } = await abrir(t);
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));
  // Na lista de notas das Rotinas a busca é o topo, como no Keep; o topo do app fica nas outras.
  await pagina.locator('#abas button', { hasText: 'Hábitos' }).click();
  await visivel(pagina.locator('.topo'));

  const medir = () =>
    pagina.evaluate(() => ({
      alturaDoTopo: document.querySelector('.topo').getBoundingClientRect().height,
      inicioDoTitulo: document.getElementById('titulo').getBoundingClientRect().top,
      alturaDasAbas: document.getElementById('abas').getBoundingClientRect().height,
    }));

  // No navegador de mesa não há barra do sistema sobre a página.
  const antes = await medir();

  // No Android a página vai de borda a borda e o Capacitor informa o espaço das
  // barras nestas variáveis. Simula 40 px de barra de status e 24 px de navegação.
  await pagina.evaluate(() => {
    document.documentElement.style.setProperty('--safe-area-inset-top', '40px');
    document.documentElement.style.setProperty('--safe-area-inset-bottom', '24px');
  });
  const depois = await medir();

  assert.equal(depois.alturaDoTopo, antes.alturaDoTopo + 40);
  assert.ok(depois.inicioDoTitulo >= 40, `o título começa em ${depois.inicioDoTitulo}, sob a barra`);
  assert.equal(depois.alturaDasAbas, antes.alturaDasAbas + 24);

  // A busca, no lugar do topo, também começa abaixo da barra de status.
  await pagina.locator('#abas button', { hasText: 'Rotinas' }).click();
  const busca = await pagina.locator('.notas-topo').boundingBox();
  assert.ok(busca.y >= 40, `a busca começa em ${busca.y}, sob a barra`);
  assert.deepEqual(erros, []);
});

// ----------------------------------------------------------------- segurança

test('política de segurança: HTML em texto e conexão de rede são bloqueados', async (t) => {
  const { pagina, erros } = await abrir(t);
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));

  const resultado = await pagina.evaluate(async () => {
    const tentativa = {};
    try {
      document.createElement('div').innerHTML = '<img src=x onerror=alert(1)>';
      tentativa.html = 'aceitou';
    } catch (erro) {
      tentativa.html = erro.name;
    }
    try {
      await fetch('https://example.invalid/coleta');
      tentativa.rede = 'aceitou';
    } catch (erro) {
      tentativa.rede = erro.name;
    }
    return tentativa;
  });

  assert.deepEqual(resultado, { html: 'TypeError', rede: 'TypeError' });
  // As duas tentativas precisam aparecer como violação da política, e nada além delas.
  assert.equal(erros.length >= 2, true, `esperava as violações no console, veio: ${erros.join(' | ')}`);
  assert.ok(
    erros.some((e) => /TrustedHTML|Trusted Type/i.test(e)),
    erros.join(' | '),
  );
  assert.ok(
    erros.some((e) => /Content Security Policy/i.test(e)),
    erros.join(' | '),
  );
});

test('fonte: a Inter vem do próprio app e carrega com a política de segurança', async (t) => {
  const { pagina, erros } = await abrir(t);
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));

  const fonte = await pagina.evaluate(async () => {
    await document.fonts.ready;
    return {
      carregou: [...document.fonts].some(
        (f) => f.family.replaceAll('"', '') === 'Inter' && f.status === 'loaded',
      ),
      corpo: getComputedStyle(document.body).fontFamily,
    };
  });

  assert.equal(fonte.carregou, true);
  assert.match(fonte.corpo, /^"?Inter"?,/);
  assert.deepEqual(erros, []);
});

test('hábito com dias da semana: fora deles o dia vira folga sem gravar nada', async (t) => {
  const { pagina, erros } = await abrir(t);
  const nomes = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const hojeNaSemana = await pagina.evaluate(() => new Date().getDay());

  await botao(pagina, 'Hábitos').click();
  await botao(pagina, 'Novo hábito').click();
  await botao(pagina, 'Sim ou não').click();
  await pagina.getByLabel('Nome').fill('Leitura');
  // Todos os dias vêm ligados; desligar o de hoje.
  assert.equal(await pagina.locator('.dia-semana[aria-pressed=true]').count(), 7);
  await botao(pagina, nomes[hojeNaSemana]).click();
  await botao(pagina, 'Salvar').click();

  await visivel(botao(pagina, 'Leitura, hoje: folga'));
  const salvo = JSON.parse(await lerSalvo(pagina, CHAVE));
  assert.equal(salvo.versao, 12);
  assert.equal(salvo.habitos[0].diasDaSemana.length, 6);
  assert.equal(salvo.habitos[0].diasDaSemana.includes(hojeNaSemana), false);
  assert.deepEqual(salvo.registros.h ?? {}, {});
  assert.equal(Object.values(salvo.registros).flatMap((r) => Object.keys(r)).length, 0);

  // Tocar na folga automática marca feito, como num dia comum.
  await marcarCelula(botao(pagina, 'Leitura, hoje: folga'));
  await visivel(botao(pagina, 'Leitura, hoje: feito'));

  // O último dia ligado não desliga: o hábito vale em pelo menos um dia.
  await editarHabitoPelaTela(pagina, 'Leitura');
  await visivel(botao(pagina, 'Domingo'));
  for (const nome of nomes) {
    if ((await botao(pagina, nome).getAttribute('aria-pressed')) === 'true')
      await botao(pagina, nome).click();
  }
  assert.equal(await pagina.locator('.dia-semana[aria-pressed=true]').count(), 1);
  assert.deepEqual(erros, []);
});

test('título grande: encolhe ao rolar a lista e volta ao subir', async (t) => {
  const { pagina } = await abrir(t);
  await visivel(pagina.getByText('Nenhuma rotina', { exact: true }));
  // O título fica no topo do app, que a lista de notas das Rotinas troca pela busca (como no Keep) e
  // a aba Hábitos troca pela barra do Loop e a Tarefas tem título próprio: vale a aba Painel.
  await pagina.locator('#abas button', { hasText: 'Painel' }).click();
  await visivel(pagina.locator('.topo'));

  const escalaDoTitulo = (rolagem) =>
    pagina.evaluate(async (y) => {
      const conteudo = document.getElementById('conteudo');
      if (!conteudo.querySelector('.teste-altura')) {
        const alto = document.createElement('div');
        alto.className = 'teste-altura';
        alto.style.height = '3000px';
        conteudo.append(alto);
      }
      conteudo.scrollTop = y;
      await new Promise((r) => {
        requestAnimationFrame(() => requestAnimationFrame(r));
      });
      const h1 = document.getElementById('titulo');
      const linha = getComputedStyle(document.querySelector('.topo'), '::after').opacity;
      return {
        tamanho: getComputedStyle(h1).fontSize,
        escala: new DOMMatrix(getComputedStyle(h1).transform).a,
        linha: Number(linha),
      };
    }, rolagem);

  const noTopo = await escalaDoTitulo(0);
  assert.equal(noTopo.tamanho, '34px');
  assert.equal(noTopo.escala, 1);
  assert.equal(noTopo.linha, 0);

  const rolado = await escalaDoTitulo(200);
  assert.ok(Math.abs(rolado.escala - 0.647) < 0.01, `escala ${rolado.escala}`);
  assert.equal(rolado.linha, 1);

  const deVolta = await escalaDoTitulo(0);
  assert.equal(deVolta.escala, 1);
});
