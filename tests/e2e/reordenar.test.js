import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, aviso, botao, lerSalvo, porCima, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

// Espera a lista assentar: nenhuma animação de lugar rodando. Ao levantar e ao soltar, as linhas
// deslizam por uns 180 ms, e o mouse cru não espera isso: a caixa lida no meio do deslize não é a
// do lugar final, e o aperto cai fora da alça.
const assentada = (pagina) =>
  pagina.waitForFunction(
    () => document.querySelector('#conteudo').getAnimations({ subtree: true }).length === 0,
    null,
    ESPERA,
  );

// Segura o meio de "de" até a linha soltar (classe arrastando), leva o dedo um pouco acima do
// meio de "ate" e solta.
async function arrastar(pagina, de, ate) {
  await assentada(pagina);
  const caixa = await de.boundingBox();
  const destino = await ate.boundingBox();
  const x = caixa.x + caixa.width / 2;
  await pagina.mouse.move(x, caixa.y + caixa.height / 2);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.move(x, destino.y + destino.height * 0.3, { steps: 12 });
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
}

// Segura o meio de "linha" até ela soltar e solta no mesmo lugar, sem mexer o dedo.
async function segurarESoltar(pagina, linha) {
  await assentada(pagina);
  const caixa = await linha.boundingBox();
  await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
}

const salvoDe = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));

// Guarda em window.ponteiroDoTeste o pointerId do próximo toque, para simular eventos dele.
const guardarPonteiro = (pagina) =>
  pagina.evaluate(() =>
    window.addEventListener(
      'pointerdown',
      (e) => {
        window.ponteiroDoTeste = e.pointerId;
      },
      { capture: true, once: true },
    ),
  );

test('tarefas: segurar e arrastar muda a ordem e liga a Minha ordem, com Desfazer', async (t) => {
  const tarefa = (id, titulo, extra = {}) => ({
    id,
    listaId: 'l',
    titulo,
    notas: '',
    prazo: null,
    estrela: false,
    feita: false,
    criadaEm: 1,
    feitaEm: null,
    ...extra,
  });
  const salvo = JSON.stringify({
    versao: 2,
    aba: 'tarefas',
    listas: [
      { id: 'l', nome: 'Faculdade' },
      { id: 'outra', nome: 'Outra' },
    ],
    listaAtiva: 'l',
    tarefas: [
      tarefa('a', 'Prova', { prazo: '2030-01-05' }),
      tarefa('b', 'Trabalho', { prazo: '2030-01-10' }),
      tarefa('c', 'Ler o livro'),
      tarefa('d', 'Feita antes', { feita: true, feitaEm: 2 }),
      tarefa('e', 'De outra lista', { listaId: 'outra' }),
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const titulos = () => pagina.locator('.tarefa-titulo').allTextContents();
  const linha = (titulo) => pagina.locator('li.tarefa', { hasText: titulo }).locator('.tarefa-corpo');

  // Padrão: por data, em grupos. "Ler o livro" (sem data) vai para o alto.
  await visivel(pagina.getByRole('heading', { name: 'Sem data' }));
  assert.deepEqual(await titulos(), ['Prova', 'Trabalho', 'Ler o livro']);
  await arrastar(pagina, linha('Ler o livro'), linha('Prova'));

  await porCima(aviso(pagina).filter({ hasText: /^Minha ordem/ }));
  assert.deepEqual(await titulos(), ['Ler o livro', 'Prova', 'Trabalho']);
  assert.equal(await pagina.getByRole('heading', { name: 'Sem data' }).count(), 0); // lista única
  let salvoAgora = await salvoDe(pagina);
  assert.equal(salvoAgora.ordemTarefas, 'manual');
  // A concluída e a da outra lista não saem do lugar.
  assert.deepEqual(
    salvoAgora.tarefas.map((x) => x.id),
    ['c', 'a', 'b', 'd', 'e'],
  );

  // Desfazer devolve a ordem guardada e a regra de antes.
  await botao(pagina, 'Desfazer').click();
  await visivel(pagina.getByRole('heading', { name: 'Sem data' }));
  salvoAgora = await salvoDe(pagina);
  assert.equal(salvoAgora.ordemTarefas, 'data');
  assert.deepEqual(
    salvoAgora.tarefas.map((x) => x.id),
    ['a', 'b', 'c', 'd', 'e'],
  );

  // Em Minha ordem, arrastar para baixo também vale, e a tarefa nova entra no alto.
  await arrastar(pagina, linha('Ler o livro'), linha('Prova'));
  await arrastar(pagina, linha('Ler o livro'), linha('Trabalho'));
  assert.deepEqual(await titulos(), ['Prova', 'Ler o livro', 'Trabalho']);
  await botao(pagina, 'Nova tarefa').click();
  await pagina.getByLabel('Título').fill('Comprar caderno');
  await botao(pagina, 'Salvar').click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  assert.deepEqual(await titulos(), ['Comprar caderno', 'Prova', 'Ler o livro', 'Trabalho']);

  // A opção aparece marcada no menu de ordem.
  await botao(pagina, 'Mudar ordem de classificação').click();
  assert.equal(await botao(pagina, 'Minha ordem').getAttribute('aria-current'), 'true');
  assert.deepEqual(erros, []);
});

test('tarefas: segurar e soltar no mesmo lugar não abre a tarefa nem muda nada', async (t) => {
  const salvo = JSON.stringify({
    versao: 2,
    aba: 'tarefas',
    listas: [{ id: 'l', nome: 'Faculdade' }],
    listaAtiva: 'l',
    tarefas: [
      {
        id: 'a',
        listaId: 'l',
        titulo: 'Prova',
        notas: '',
        prazo: null,
        estrela: false,
        feita: false,
        criadaEm: 1,
        feitaEm: null,
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const corpo = pagina.locator('.tarefa-corpo');
  const caixa = await corpo.boundingBox();
  await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
  assert.equal(await pagina.locator('dialog[open]').count(), 0);
  assert.notEqual((await salvoDe(pagina)).ordemTarefas, 'manual'); // nada mudou, nada gravado

  // Um toque curto continua abrindo a tarefa.
  await corpo.click();
  await visivel(pagina.locator('dialog[open]'));
  assert.deepEqual(erros, []);
});

test('tarefas: se o sistema toma o gesto no meio do arrasto, a linha volta e nada grava', async (t) => {
  const tarefa = (id, titulo) => ({
    id,
    listaId: 'l',
    titulo,
    notas: '',
    prazo: null,
    estrela: false,
    feita: false,
    criadaEm: 1,
    feitaEm: null,
  });
  const salvo = JSON.stringify({
    versao: 2,
    aba: 'tarefas',
    listas: [{ id: 'l', nome: 'Faculdade' }],
    listaAtiva: 'l',
    tarefas: [tarefa('a', 'Prova'), tarefa('b', 'Trabalho'), tarefa('c', 'Ler o livro')],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const titulos = () => pagina.locator('.tarefa-titulo').allTextContents();
  const linha = (titulo) => pagina.locator('li.tarefa', { hasText: titulo }).locator('.tarefa-corpo');
  const antes = await titulos();

  const caixa = await linha('Ler o livro').boundingBox();
  const destino = await linha(antes[0]).boundingBox();
  const x = caixa.x + caixa.width / 2;
  await guardarPonteiro(pagina);
  await pagina.mouse.move(x, caixa.y + caixa.height / 2);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.move(x, destino.y + destino.height * 0.3, { steps: 12 });
  assert.notDeepEqual(await titulos(), antes); // a linha já andou na tela
  // O cancelamento do sistema vem do mesmo ponteiro que segura a linha.
  await pagina.evaluate(() =>
    window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: window.ponteiroDoTeste })),
  );
  await pagina.mouse.up();

  assert.deepEqual(await titulos(), antes);
  assert.equal(await pagina.locator('.arrastando').count(), 0);
  assert.notEqual((await salvoDe(pagina)).ordemTarefas, 'manual');
  assert.deepEqual(erros, []);
});

test('tarefas: outro dedo que se mexe ou sobe no meio do arrasto não desvia nem solta a linha', async (t) => {
  const tarefa = (id, titulo) => ({
    id,
    listaId: 'l',
    titulo,
    notas: '',
    prazo: null,
    estrela: false,
    feita: false,
    criadaEm: 1,
    feitaEm: null,
  });
  const salvo = JSON.stringify({
    versao: 2,
    aba: 'tarefas',
    listas: [{ id: 'l', nome: 'Faculdade' }],
    listaAtiva: 'l',
    ordemTarefas: 'manual',
    tarefas: [tarefa('a', 'Prova'), tarefa('b', 'Trabalho'), tarefa('c', 'Ler o livro')],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const titulos = () => pagina.locator('.tarefa-titulo').allTextContents();
  const linha = (titulo) => pagina.locator('li.tarefa', { hasText: titulo }).locator('.tarefa-corpo');

  const caixa = await linha('Ler o livro').boundingBox();
  const destino = await linha('Prova').boundingBox();
  const x = caixa.x + caixa.width / 2;
  await guardarPonteiro(pagina);
  await pagina.mouse.move(x, caixa.y + caixa.height / 2);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.move(x, destino.y + destino.height * 0.3, { steps: 12 });
  assert.deepEqual(await titulos(), ['Ler o livro', 'Prova', 'Trabalho']);

  // Um segundo dedo desce lá embaixo, se mexe e sobe: a linha continua no primeiro dedo.
  await pagina.evaluate(() => {
    const outro = { pointerId: window.ponteiroDoTeste + 7, clientX: 10, clientY: window.innerHeight - 5 };
    window.dispatchEvent(new PointerEvent('pointermove', outro));
    window.dispatchEvent(new PointerEvent('pointerup', outro));
  });
  assert.equal(await pagina.locator('.arrastando').count(), 1);
  assert.deepEqual(await titulos(), ['Ler o livro', 'Prova', 'Trabalho']);

  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
  assert.deepEqual(
    (await salvoDe(pagina)).tarefas.map((salva) => salva.id),
    ['c', 'a', 'b'],
  );
  assert.deepEqual(erros, []);
});

test('hábitos: segurar o nome e arrastar muda a ordem; os ocultos não saem do lugar', async (t) => {
  const habito = (id, nome, extra = {}) => ({ id, nome, cor: 'azul', tipo: 'simnao', ...extra });
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'habitos',
    ocultarArquivados: true,
    habitos: [
      habito('h1', 'Leitura'),
      habito('h2', 'Água'),
      habito('h3', 'Antigo', { arquivado: true }),
      habito('h4', 'Correr'),
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const nome = (texto) => pagina.locator('.habito-nome', { hasText: texto });
  const nomes = () => pagina.locator('.habito-nome > span:nth-of-type(2)').allTextContents();

  await visivel(nome('Correr'));
  assert.deepEqual(await nomes(), ['Leitura', 'Água', 'Correr']);
  await arrastar(pagina, nome('Correr'), nome('Leitura'));

  assert.deepEqual(await nomes(), ['Correr', 'Leitura', 'Água']);
  assert.deepEqual(
    (await salvoDe(pagina)).habitos.map((x) => x.id),
    ['h4', 'h1', 'h3', 'h2'],
  );
  // Soltar não abre a edição do hábito.
  assert.equal(await pagina.locator('dialog[open]').count(), 0);
  assert.deepEqual(erros, []);
});

test('rotina: na nota, a alça arrasta item e item principal; o marcado fica no principal dele', async (t) => {
  const item = (id, texto) => ({ id, tipo: 'item', texto, hora: null, habitoId: null });
  const secao = (id, texto) => ({ id, tipo: 'secao', texto, hora: null, habitoId: null });
  const salvo = JSON.stringify({
    versao: 5,
    aba: 'rotinas',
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
          item('i4', 'Fechar a porta'),
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  // Como no Keep, quem arrasta é a alça ⠿ do começo da linha; o texto é campo de editar.
  const alca = (id) => pagina.locator(`.nota-pendentes li[data-linha="${id}"] .alca`);
  const linha = (id) => pagina.locator(`.nota-pendentes li[data-linha="${id}"]`);
  const pendentes = () =>
    pagina.locator('.nota-pendentes .nota-texto').evaluateAll((els) => els.map((el) => el.value));
  const ordem = async () => (await salvoDe(pagina)).rotinas[0].itens.map((i) => i.id);

  await botao(pagina, 'Manhã').click();
  await visivel(pagina.getByRole('textbox', { name: 'Título' }));

  // "Beber água" marcado vai para a área de baixo.
  await pagina.getByRole('checkbox', { name: 'Beber água' }).click();
  await pagina.waitForFunction(
    () => document.querySelectorAll('.nota-lista-marcados .nota-linha.item').length === 1,
    null,
    ESPERA,
  );

  // Item de SAIR para o alto de ACORDAR. O marcado continua em ACORDAR.
  await arrastar(pagina, alca('i4'), linha('i1'));
  assert.deepEqual(await pendentes(), ['ACORDAR', 'Fechar a porta', 'Levantar', 'SAIR', 'Pegar a chave']);
  assert.deepEqual(await ordem(), ['s1', 'i4', 'i1', 'i2', 's2', 'i3']);

  // O item principal SAIR leva o bloco para antes de ACORDAR.
  await arrastar(pagina, alca('s2'), linha('s1'));
  assert.deepEqual(await pendentes(), ['SAIR', 'Pegar a chave', 'ACORDAR', 'Fechar a porta', 'Levantar']);
  assert.deepEqual(await ordem(), ['s2', 'i3', 's1', 'i4', 'i1', 'i2']);

  // O principal do alto, seguro e solto no lugar, continua antes dos itens dele.
  await segurarESoltar(pagina, alca('s2'));
  assert.deepEqual(await pendentes(), ['SAIR', 'Pegar a chave', 'ACORDAR', 'Fechar a porta', 'Levantar']);
  assert.deepEqual(await ordem(), ['s2', 'i3', 's1', 'i4', 'i1', 'i2']);

  // Segurar a alça e soltar no lugar não marca o item.
  await segurarESoltar(pagina, alca('i1'));
  assert.equal(
    await pagina.getByRole('checkbox', { name: 'Levantar' }).getAttribute('aria-checked'),
    'false',
  );
  assert.equal(await pagina.locator('.nota-lista-marcados .nota-linha.item').count(), 1);
  assert.deepEqual(erros, []);
});

// Os dois fins de gesto que deixam a tela como estava: soltar no lugar (pointerup) e o sistema
// tomar o gesto (pointercancel).
for (const [fim, caso] of [
  ['pointerup', 'tocar rápido a alça de um item principal'],
  ['pointercancel', 'o sistema tomar o gesto logo depois de apertar a alça'],
]) {
  test(`rotina: ${caso} não faz as linhas de baixo pularem`, async (t) => {
    const item = (id, texto) => ({ id, tipo: 'item', texto, hora: null, habitoId: null });
    const secao = (id, texto) => ({ id, tipo: 'secao', texto, hora: null, habitoId: null });
    const salvo = JSON.stringify({
      versao: 5,
      aba: 'rotinas',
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
            item('i4', 'Fechar a porta'),
          ],
        },
      ],
    });
    const { pagina, erros } = await abrir(t, { salvo });
    await botao(pagina, 'Manhã').click();
    await visivel(pagina.getByRole('textbox', { name: 'Título' }));
    await assentada(pagina);

    // O gesto inteiro (apertar, levantar, terminar) e a medida acontecem no mesmo evaluate, em uma
    // tarefa só: o relógio de página não anda entre eles, então a medida cai dentro dos 180 ms do
    // deslize de qualquer máquina. A duração medida fica no resultado para o teste conferir.
    const r = await pagina.evaluate((fimDoGesto) => {
      const linhas = () => [...document.querySelectorAll('.nota-pendentes > *')];
      const caixas = () =>
        linhas().map((el) => {
          const c = el.getBoundingClientRect();
          return { top: c.top, left: c.left, width: c.width, height: c.height };
        });
      const repouso = caixas();
      const alca = document.querySelector('.nota-pendentes li[data-linha="s1"] .alca');
      const c = alca.getBoundingClientRect();
      const dados = { pointerId: 7, button: 0, bubbles: true, cancelable: true };
      const x = c.left + c.width / 2;
      const y = c.top + c.height / 2;
      const inicio = performance.now();
      alca.dispatchEvent(new PointerEvent('pointerdown', { ...dados, clientX: x, clientY: y }));
      const levantou = document.querySelector('.arrastando') !== null;
      window.dispatchEvent(new PointerEvent(fimDoGesto, { ...dados, clientX: x, clientY: y }));
      const depois = caixas();
      const animando = linhas().reduce((n, el) => n + el.getAnimations().length, 0);
      return { repouso, depois, animando, levantou, duracao: performance.now() - inicio };
    }, fim);

    assert.equal(r.levantou, true); // o gesto levantou a linha de verdade
    assert.ok(r.duracao < 180, `o gesto durou ${r.duracao} ms, não cabe nos 180 ms do deslize`);
    assert.equal(r.animando, 0); // nenhuma linha continua deslizando
    assert.deepEqual(r.depois, r.repouso); // e cada uma está onde estava
    assert.equal(await pagina.locator('.arrastando').count(), 0);
    assert.deepEqual(erros, []);
  });
}
