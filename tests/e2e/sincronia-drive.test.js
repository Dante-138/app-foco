// Sincronia com o Google Drive, de ponta a ponta: o app de verdade num Chrome com a ponte do
// Capacitor simulada (plugin ContaGoogle e CapacitorHttp de mentira, com um Drive de mentira que
// guarda o foco-sync.json na memória da página). A regra da junção tem os casos todos nos testes
// de unidade (sincronia-drive.test.js e mesclar.test.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { estadoInicial } from '../../www/js/nucleo/estado.js';
import { carimbar, pedacos } from '../../www/js/nucleo/mesclar.js';
import { paraArquivo } from '../../www/js/nucleo/sincronia-drive.js';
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

// O arquivo que o Foco Web deixaria no Drive: tudo carimbado no instante dado.
const arquivoDoSite = (tarefas, quando) => {
  const p = pedacos(estadoCom(tarefas));
  return paraArquivo({ pedacos: p, carimbos: carimbar({}, new Map(), p, quando) });
};

// Põe na página o que o Android daria: o plugin ContaGoogle e o CapacitorHttp, com um Drive de
// mentira. modo: 'ok', 'rede' (o CapacitorHttp falha), 'recusado' (o Google nega o token),
// 'semLimpar' (limparToken falha, como num APK sem o método),
// 'objeto' (a ponte devolve o arquivo já como objeto), 'cota' (o Drive responde 403) ou 'lento'
// (a leitura do arquivo só termina quando a página chama window.liberarLeitura()).
async function ligarAndroid(pagina, { arquivo = null, modo = 'ok' } = {}) {
  await pagina.context().addInitScript(
    ([inicial, modoInicial]) => {
      const drive = { arquivo: inicial, id: inicial === null ? null : 'arq1', chamadas: [], gravacoes: 0 };
      window.drive = drive;
      window.pedidosDoGoogle = { autorizar: 0, token: 0, limpar: 0 };
      window.Capacitor = {
        Plugins: {
          ContaGoogle: {
            autorizar: () => {
              window.pedidosDoGoogle.autorizar += 1;
              if (modoInicial === 'recusado') return Promise.reject(new Error('cancelado'));
              return Promise.resolve({ token: 'token-de-teste' });
            },
            token: () => {
              window.pedidosDoGoogle.token += 1;
              if (modoInicial === 'recusado') return Promise.reject(new Error('não autorizado'));
              return Promise.resolve({ token: 'token-de-teste' });
            },
            limparToken: () => {
              window.pedidosDoGoogle.limpar += 1;
              if (modoInicial === 'semLimpar') return Promise.reject(new Error('sem o método'));
              return Promise.resolve();
            },
          },
          CapacitorHttp: {
            request: ({ url, method = 'GET', headers, data }) => {
              drive.chamadas.push({ url, method, autorizacao: headers.Authorization });
              if (modoInicial === 'rede') return Promise.reject(new Error('sem rede'));
              if (modoInicial === 'cota') return Promise.resolve({ status: 403, data: '{}' });
              const resposta = (corpo) => Promise.resolve({ status: 200, data: corpo });
              if (url.includes('/drive/v3/files?')) {
                return resposta(JSON.stringify({ files: drive.id ? [{ id: drive.id }] : [] }));
              }
              if (url.includes('alt=media')) {
                if (modoInicial === 'objeto') return resposta(JSON.parse(drive.arquivo));
                if (modoInicial === 'lento') {
                  return new Promise((pronto) => {
                    window.liberarLeitura = () => pronto({ status: 200, data: drive.arquivo });
                  });
                }
                return resposta(drive.arquivo);
              }
              // Envio multipart: o conteúdo é a última linha antes do fechamento.
              const linhas = data.split('\r\n');
              drive.arquivo = linhas[linhas.length - 2];
              drive.id = drive.id ?? 'arq1';
              drive.gravacoes += 1;
              return resposta('{}');
            },
          },
        },
      };
    },
    [arquivo, modo],
  );
  await pagina.reload();
}

const salvas = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE)).tarefas;
const titulos = (tarefas) => tarefas.map((x) => x.titulo).sort();
const doDrive = (pagina) => pagina.evaluate(() => window.drive.arquivo);
const chamadas = (pagina) => pagina.evaluate(() => window.drive.chamadas.length);
const pedidos = (pagina) => pagina.evaluate(() => window.pedidosDoGoogle);

async function abrirSecao(pagina) {
  await botao(pagina, 'Ajustes').click();
  await entrarNaSecao(pagina, 'sincronia');
  await visivel(pagina.getByRole('heading', { name: 'Sincronia' }));
}

// O que o app guarda da sincronia (ligada, carimbos, última), ou null se ainda não guardou nada.
const guardada = async (pagina) =>
  JSON.parse((await pagina.evaluate(() => localStorage.getItem('foco:sync'))) ?? 'null');

const estadoDaSecao = (pagina) => pagina.locator('[role="status"]');

test('sem entrar: nada vai para a rede, nem ao abrir, nem ao mudar dados, nem ao voltar ao app', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligarAndroid(pagina);
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Nova local');
  await botao(pagina, 'Salvar').click();
  await visivel(pagina.locator('.tarefa-titulo', { hasText: 'Nova local' }));
  await pagina.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await pagina.waitForTimeout(500);

  assert.equal(await chamadas(pagina), 0);
  assert.deepEqual(await pedidos(pagina), { autorizar: 0, token: 0, limpar: 0 });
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
  assert.deepEqual(erros, []);
});

test('entrar e sincronizar junta a edição do site e a daqui sem perder nenhuma, e as próximas mudanças vão sozinhas', async (t) => {
  const aqui = estadoCom([tarefa('t1', 'Comprar pão'), tarefa('t2', 'Só daqui')]);
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(aqui) });
  // O site editou a t1 e criou a t3.
  const noSite = arquivoDoSite(
    [tarefa('t1', 'Comprar pão integral'), tarefa('t3', 'Só do site')],
    Date.now() + 60_000,
  );
  await ligarAndroid(pagina, { arquivo: noSite });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );

  assert.deepEqual(titulos(await salvas(pagina)), ['Comprar pão integral', 'Só daqui', 'Só do site']);
  const noDrive = JSON.parse(await doDrive(pagina));
  assert.equal(noDrive.formato, 'foco-sync');
  assert.ok(
    Object.keys(noDrive.pedacos).some((c) => c.includes('"t2"')),
    'o que era só daqui foi para o Drive',
  );
  assert.ok(
    Object.keys(noDrive.pedacos).some((c) => c.includes('"t3"')),
    'o que era só do site continua',
  );
  const primeiras = await pagina.evaluate(() => window.drive.chamadas);
  assert.ok(primeiras.every((c) => c.autorizacao === 'Bearer token-de-teste'));
  assert.ok(primeiras.every((c) => c.url.startsWith('https://www.googleapis.com/')));
  const sync = JSON.parse(await pagina.evaluate(() => localStorage.getItem('foco:sync')));
  assert.equal(sync.ligada, true);
  assert.ok(!JSON.stringify(sync).includes('token-de-teste'), 'o token não é guardado');
  assert.ok(!(await lerSalvo(pagina, CHAVE)).includes('token-de-teste'));

  // Fecha os Ajustes e cria uma tarefa: 5 s depois ela está no Drive, sem tocar em nada.
  await fecharAjustes(pagina);
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Criada depois');
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(() => window.drive.arquivo.includes('Criada depois'), null, {
    timeout: 12_000,
  });
  assert.deepEqual(erros, []);
});

test('arquivo de versão maior no Drive: não junta nem grava, e avisa para atualizar o app', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  const maior = JSON.stringify({ formato: 'foco-sync', versao: 2, pedacos: { x: 'y' }, carimbos: {} });
  await ligarAndroid(pagina, { arquivo: maior });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.includes('versão mais nova'),
    null,
    ESPERA,
  );

  assert.equal(await doDrive(pagina), maior);
  assert.equal(await pagina.evaluate(() => window.drive.gravacoes), 0);
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.deepEqual(erros, []);
});

test('falha de rede: aparece "Sem internet", nada quebra e não há erro no console', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligarAndroid(pagina, { modo: 'rede' });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent === 'Sem internet',
    null,
    ESPERA,
  );

  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  await botao(pagina, 'Sair').click();
  assert.match(await estadoDaSecao(pagina).textContent(), /Desligada/);
  assert.equal((await guardada(pagina)).ligada, false);
  assert.deepEqual(erros, []);
});

test('o Google nega a entrada: continua desligada e não grava nada', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true });
  await ligarAndroid(pagina, { modo: 'recusado' });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent === 'Não foi possível entrar.',
    null,
    ESPERA,
  );

  assert.equal(await chamadas(pagina), 0);
  assert.notEqual((await guardada(pagina))?.ligada, true);
  assert.deepEqual(erros, []);
});

test('no navegador, sem o plugin: a seção explica e não oferece entrar', async (t) => {
  const { pagina, erros } = await abrir(t);
  await abrirSecao(pagina);
  await visivel(pagina.getByText('A sincronia do app funciona no Android; no computador use o Foco Web.'));
  assert.equal(await botao(pagina, 'Entrar').count(), 0);
  assert.deepEqual(erros, []);
});

test('a ponte devolve o arquivo como objeto: junta do mesmo jeito, sem tratar como versão nova', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligarAndroid(pagina, {
    arquivo: arquivoDoSite([tarefa('t3', 'Só do site')], Date.now() + 60_000),
    modo: 'objeto',
  });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );

  assert.deepEqual(titulos(await salvas(pagina)), ['A', 'Só do site']);
  assert.deepEqual(erros, []);
});

test('403 do Drive (cota ou limite de taxa) não pede para entrar de novo: tenta depois', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligarAndroid(pagina, { modo: 'cota' });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent === 'Sem internet',
    null,
    ESPERA,
  );

  assert.equal(await botao(pagina, 'Entrar de novo').count(), 0);
  assert.deepEqual(erros, []);
});

test('Sair no meio de uma rodada: ela para, não grava no Drive e não religa a sincronia', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligarAndroid(pagina, {
    arquivo: arquivoDoSite([tarefa('t3', 'Só do site')], Date.now() + 60_000),
    modo: 'lento',
  });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(() => typeof window.liberarLeitura === 'function', null, ESPERA);
  await botao(pagina, 'Sair').click();
  await pagina.evaluate(() => window.liberarLeitura());
  await pagina.waitForTimeout(500);

  assert.equal(await pagina.evaluate(() => window.drive.gravacoes), 0);
  assert.equal((await guardada(pagina)).ligada, false);
  assert.deepEqual(titulos(await salvas(pagina)), ['A']);
  assert.match(await estadoDaSecao(pagina).textContent(), /Desligada/);
  assert.deepEqual(erros, []);
});

test('edição feita antes de entrar é carimbada: vence cópia mais velha do site e perde para a mais nova', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')])),
  });
  await ligarAndroid(pagina);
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
  await pagina.evaluate((texto) => {
    window.drive.arquivo = texto;
    window.drive.id = 'arq1';
  }, noSite);
  await pagina.waitForTimeout(500);

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );

  const finais = Object.fromEntries((await salvas(pagina)).map((x) => [x.id, x.titulo]));
  assert.deepEqual(finais, { t1: 'A local', t2: 'B do site' });
  assert.deepEqual(erros, []);
});

test('APK antigo, sem o plugin: a seção diz que a sincronia chega com a próxima versão instalada', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true });
  await pagina.context().addInitScript(() => {
    window.Capacitor = {
      isNativePlatform: () => true,
      Plugins: {
        CapacitorHttp: {
          request: () => {
            window.chamouHttp = true;
            return Promise.reject(new Error('não devia chamar'));
          },
        },
      },
    };
  });
  await pagina.reload();
  await abrirSecao(pagina);
  await visivel(pagina.getByText('A sincronia chega com a próxima versão instalada do app.'));
  assert.equal(await botao(pagina, 'Entrar').count(), 0);
  await pagina.waitForTimeout(300);
  assert.equal(await pagina.evaluate(() => window.chamouHttp ?? false), false);
  assert.deepEqual(erros, []);
});

test('Sair limpa o token do aparelho; se o plugin não souber limpar, sai do mesmo jeito', async (t) => {
  for (const modo of ['ok', 'semLimpar']) {
    const { pagina, erros } = await abrir(t, {
      celular: true,
      salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
    });
    await ligarAndroid(pagina, { modo });
    await abrirSecao(pagina);
    await botao(pagina, 'Entrar').click();
    await pagina.waitForFunction(
      () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
      null,
      ESPERA,
    );
    assert.equal((await pedidos(pagina)).limpar, 0, 'entrar não limpa');

    await botao(pagina, 'Sair').click();
    await pagina.waitForFunction(() => window.pedidosDoGoogle.limpar === 1, null, ESPERA);
    assert.match(await estadoDaSecao(pagina).textContent(), /Desligada/, modo);
    assert.equal((await guardada(pagina)).ligada, false, modo);
    assert.deepEqual(erros, [], modo);
  }
});

test('ao voltar ao app não sincroniza de novo se a última tentativa foi há menos de 30 s', async (t) => {
  const { pagina, erros } = await abrir(t, {
    celular: true,
    salvo: JSON.stringify(estadoCom([tarefa('t1', 'A')])),
  });
  await ligarAndroid(pagina);
  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );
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
  await pagina.waitForFunction((antes) => window.drive.chamadas.length > antes, depoisDeEntrar, ESPERA);
  assert.deepEqual(erros, []);
});

test('instalação nova: nada é carimbado, "desde" é 0 e ao entrar o Drive vence o estado de fábrica', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true });
  // Reabre sem nenhum dado gravado, como num aparelho recém-instalado.
  await pagina.evaluate(() => localStorage.clear());
  await ligarAndroid(pagina, { arquivo: arquivoDoSite([tarefa('t1', 'Do Drive')], 1_000_000) });

  const inicio = await guardada(pagina);
  assert.equal(inicio.desde, 0);
  assert.deepEqual(inicio.carimbos, {});

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
  await pagina.waitForFunction(
    () => document.querySelector('[role="status"]')?.textContent.startsWith('Sincronizado às'),
    null,
    ESPERA,
  );
  assert.deepEqual(titulos(await salvas(pagina)), ['Do Drive']);
  assert.equal((await guardada(pagina)).desde, 0);

  // A primeira edição depois disso ganha carimbo de verdade.
  const editadoEm = await pagina.evaluate(async () => {
    const { estado, salvar } = await import('/js/store.js');
    estado.tarefas[0].titulo = 'Editada aqui';
    salvar();
    return Date.now();
  });
  // O carimbo nasce 5 s depois da gravação (o do Drive era 1.000.000).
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
const leiturasDoArquivo = (pagina) =>
  pagina.evaluate(() => window.drive.chamadas.filter((c) => c.url.includes('alt=media')).length);

test('dados que já existiam, sincronia desligada: só "desde" é guardado, nenhum carimbo', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  await ligarAndroid(pagina);

  const sync = await guardada(pagina);
  assert.ok(sync.desde > 0);
  assert.deepEqual(sync.carimbos, {});
  assert.equal(sync.ligada, false);
  assert.deepEqual(erros, []);
});

test('três edições seguidas: logo depois nenhum carimbo novo; passados 5 s, os três pedaços têm carimbo', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  await ligarAndroid(pagina);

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
  await ligarAndroid(pagina);

  await editar(pagina, ['t2']);
  assert.deepEqual((await guardada(pagina)).carimbos, {});
  await irParaOFundo(pagina);
  assert.deepEqual(Object.keys((await guardada(pagina)).carimbos), [caminhoDe('t2')]);
  assert.deepEqual(erros, []);
});

test('edição e "Entrar" antes dos 5 s: o pedaço editado fica com carimbo maior que "desde", e os outros com "desde"', async (t) => {
  const { pagina, erros } = await abrir(t, { celular: true, salvo: JSON.stringify(tresTarefas()) });
  // Sem rede: a rodada não chega a conferir de novo, então só a conferência de entrar carimba a edição.
  await ligarAndroid(pagina, { modo: 'rede' });
  const { desde } = await guardada(pagina);
  await adiantarRelogio(pagina, 10_000);

  await editar(pagina, ['t1']);
  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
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
  await ligarAndroid(pagina);
  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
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
  await ligarAndroid(pagina, { arquivo: noSite, modo: 'lento' });

  await abrirSecao(pagina);
  await botao(pagina, 'Entrar').click();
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

  const noDrive = JSON.parse(await doDrive(pagina));
  assert.equal(JSON.parse(noDrive.pedacos[caminhoDe('t1')]).titulo, 'A daqui');
  assert.ok(noDrive.carimbos[caminhoDe('t1')] >= Date.now() + 10_000, 'carimbo de edição, não "desde"');
  assert.deepEqual(titulos(await salvas(pagina)), ['A daqui', 'B', 'Só do site']);
  assert.equal(await leiturasDoArquivo(pagina), 1);

  // O que veio do Drive foi aplicado aqui; passada a espera de 5 s, não há outra rodada.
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
  await ligarAndroid(pagina);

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
