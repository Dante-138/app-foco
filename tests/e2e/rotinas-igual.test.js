// Aba Rotinas igual ao Google Keep: a lista de notas (busca, "Fixadas", cartões com prévia,
// seleção e arraste) e a nota de lista aberta (edição sempre no lugar, recuo pela alça,
// desfazer e refazer na barra de baixo).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, botao, entrarNaSecao, lerSalvo, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

const salvoDe = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));
const secao = (id, texto) => ({ id, tipo: 'secao', texto, hora: null, habitoId: null });
const item = (id, texto, extra = {}) => ({ id, tipo: 'item', texto, hora: null, habitoId: null, ...extra });
const hoje = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });

// O que espera a gravação (meio segundo depois de digitar) é gravado quando a página sai.
const gravarAgora = (pagina) => pagina.evaluate(() => window.dispatchEvent(new Event('pagehide')));

async function abrirNota(pagina, nome) {
  await botao(pagina, nome).click();
  await visivel(pagina.getByRole('textbox', { name: 'Título' }));
}

// Linhas da nota aberta na ordem da tela: [texto como aparece, nível].
const linhasDaNota = (pagina, area = '.nota-pendentes') =>
  pagina
    .locator(`${area} .nota-linha`)
    .evaluateAll((els) => els.map((el) => [el.querySelector('.nota-texto').value, Number(el.dataset.nivel)]));

const campoDaLinha = (pagina, id) => pagina.locator(`.nota-tela textarea[data-id="${id}"]`);

// Arrasta a linha pela alça: para antes da linha "ate" (um pouco acima do meio dela) e "dx" px
// para o lado. A alça levanta a linha no primeiro toque.
async function arrastarAlca(pagina, id, { ate = null, dx = 0 } = {}) {
  const caixa = await pagina.locator(`.nota-pendentes li[data-linha="${id}"] .alca`).boundingBox();
  const x = caixa.x + caixa.width / 2;
  const y = caixa.y + caixa.height / 2;
  let destino = y;
  if (ate) {
    const alvo = await pagina.locator(`.nota-pendentes li[data-linha="${ate}"]`).boundingBox();
    destino = alvo.y + alvo.height * 0.3;
  }
  await pagina.mouse.move(x, y);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.move(x + dx, destino, { steps: 12 });
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
}

const cartoes = (pagina) => pagina.locator('.notas > li:not([hidden]) .nota-cartao-titulo').allTextContents();

test('lista como no Keep: busca no alto, "Fixadas", cartões com prévia e a rotina do dia primeiro', async (t) => {
  const longa = Array.from({ length: 10 }, (_, n) => item(`l${n}`, `Passo ${n + 1}`));
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    rotinas: [
      {
        id: 'casa',
        nome: 'Home Office',
        itens: [secao('s1', 'MANHÃ'), item('a', 'Acordar', { hora: '08:00' }), item('b', 'Café da manhã')],
      },
      { id: 'longa', nome: 'Presencial', itens: [secao('s2', 'SAÍDA'), ...longa] },
      { id: 'dia', nome: 'Todo dia', diasDaSemana: [0, 1, 2, 3, 4, 5, 6], itens: [item('c', 'Ler')] },
    ],
    marcasRotina: { data: hoje(), porRotina: { casa: ['a', 'b'] } },
  });
  const { pagina, erros } = await abrir(t, { salvo });

  // A busca arredondada no alto e a seção "Fixadas"; a rotina do dia vem primeiro.
  await visivel(pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' }));
  await visivel(pagina.getByRole('heading', { name: 'Fixadas' }));
  assert.deepEqual(await cartoes(pagina), ['Todo dia', 'Home Office', 'Presencial']);
  assert.equal(await pagina.locator('.nota-marcador', { hasText: 'Rotinas' }).count(), 3);

  // Tudo marcado: o cartão mostra só a conta dos marcados.
  const casa = pagina.locator('.nota-cartao', { hasText: 'Home Office' });
  assert.equal(await casa.locator('.previa-linha').count(), 0);
  await visivel(casa.getByText('Mais 2 itens marcados'));

  // Prévia cortada nas primeiras linhas, com o recuo do subitem e "..." no fim.
  const presencial = pagina.locator('.nota-cartao', { hasText: 'Presencial' });
  const previa = await presencial
    .locator('.previa-linha')
    .evaluateAll((els) => els.map((el) => [el.textContent, el.dataset.nivel]));
  assert.equal(previa.length, 10);
  assert.deepEqual(previa.slice(0, 2), [
    ['SAÍDA', '0'],
    ['Passo 1', '1'],
  ]);
  await visivel(presencial.getByText('...', { exact: true }));

  // A busca acha pelo nome e pelo texto das linhas, sem acento nem maiúscula, e o horário
  // faz parte do texto.
  const busca = pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' });
  await busca.fill('cafe');
  assert.deepEqual(await cartoes(pagina), ['Home Office']);
  await busca.fill('08:00 acordar');
  assert.deepEqual(await cartoes(pagina), ['Home Office']);
  await busca.fill('presencial');
  assert.deepEqual(await cartoes(pagina), ['Presencial']);
  await busca.fill('viagem');
  await visivel(pagina.getByText('Nada encontrado'));
  assert.equal(await pagina.getByRole('heading', { name: 'Fixadas' }).isVisible(), false);
  await botao(pagina, 'Limpar a pesquisa').click();
  assert.deepEqual(await cartoes(pagina), ['Todo dia', 'Home Office', 'Presencial']);
  assert.deepEqual(erros, []);
});

test('nota: o cartão abre em tela cheia, o voltar fecha; o + cria nota com o cursor no título', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    rotinas: [{ id: 'r', nome: 'Manhã', itens: [item('a', 'Levantar', { hora: '06:30' })] }],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const tituloEmFoco = () => pagina.evaluate(() => document.activeElement?.getAttribute('aria-label'));

  // Tela cheia: sem a barra de abas e sem o +; o horário aparece no texto, como digitado.
  await abrirNota(pagina, 'Manhã');
  assert.equal(await pagina.getByRole('textbox', { name: 'Título' }).inputValue(), 'Manhã');
  assert.deepEqual(await linhasDaNota(pagina), [['06:30 Levantar', 0]]);
  assert.equal(await pagina.locator('#abas').isVisible(), false);
  assert.equal(await pagina.locator('#fab').isVisible(), false);
  assert.equal(await botao(pagina, 'Editar itens').count(), 0); // não existe modo de edição

  // O voltar do Android fecha a nota, sem sair do app.
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.goBack();
  await visivel(pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' }));
  await visivel(pagina.locator('#abas'));

  // O + cria a nota no alto e já abre com o cursor no título; Enter desce para a primeira linha.
  await botao(pagina, 'Nova rotina').click();
  await pagina.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Título');
  await pagina.keyboard.type('Noite');
  await pagina.keyboard.press('Enter');
  assert.equal(await tituloEmFoco(), 'Item da lista');
  await pagina.keyboard.type('Ler 10 páginas');
  await botao(pagina, 'Voltar').click();
  assert.deepEqual(await cartoes(pagina), ['Noite', 'Manhã']);
  assert.deepEqual(
    (await salvoDe(pagina)).rotinas.map((r) => [r.nome, r.itens.map((i) => i.texto)]),
    [
      ['Noite', ['Ler 10 páginas']],
      ['Manhã', ['Levantar']],
    ],
  );

  // Nota nova deixada em branco é descartada ao voltar, como no Keep.
  await botao(pagina, 'Nova rotina').click();
  await botao(pagina, 'Voltar').click();
  await visivel(pagina.getByText('Rotina vazia descartada'));
  assert.deepEqual(await cartoes(pagina), ['Noite', 'Manhã']);
  assert.equal((await salvoDe(pagina)).rotinas.length, 2);
  assert.deepEqual(erros, []);
});

test('nota: edita no lugar; Enter divide no mesmo recuo, apagar sobe, × exclui, horário no texto', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    habitos: [{ id: 'cama', nome: 'Arrumar a cama', cor: 'azul', tipo: 'simnao' }],
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          secao('s1', 'ACORDAR'),
          item('i1', 'Levantar', { hora: '06:30' }),
          item('i2', 'Arrumar a cama', { habitoId: 'cama' }),
          secao('s2', 'SAIR'),
          item('i3', 'Pegar a chave'),
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const salvos = async () => {
    await gravarAgora(pagina);
    return (await salvoDe(pagina)).rotinas[0];
  };
  await abrirNota(pagina, 'Manhã');

  // Tocar no texto põe o cursor; o horário escrito no começo vira o horário do item.
  await campoDaLinha(pagina, 'i1').fill('06:45 Levantar cedo');
  const levantar = (await salvos()).itens[1];
  assert.deepEqual([levantar.hora, levantar.texto], ['06:45', 'Levantar cedo']);

  // Enter no fim do subitem cria outro subitem logo abaixo, já com o cursor.
  await campoDaLinha(pagina, 'i2').click();
  await pagina.keyboard.press('End');
  await pagina.keyboard.press('Enter');
  await pagina.keyboard.type('Abrir a janela');
  // Enter no meio divide a linha: o resto vai para o item de baixo.
  await pagina.keyboard.press('Home');
  await pagina.keyboard.press('ArrowRight');
  await pagina.keyboard.press('ArrowRight');
  await pagina.keyboard.press('ArrowRight');
  await pagina.keyboard.press('ArrowRight');
  await pagina.keyboard.press('ArrowRight');
  await pagina.keyboard.press('Enter');
  assert.deepEqual((await linhasDaNota(pagina)).slice(3, 5), [
    ['Abrir', 1],
    [' a janela', 1],
  ]);
  await pagina.keyboard.press('Delete');
  // Apagar no começo de uma linha vazia tira a linha e o cursor sobe para o fim da de cima.
  await campoDaLinha(pagina, 's2').click();
  await pagina.keyboard.press('End');
  await pagina.keyboard.press('Enter'); // abaixo do item principal: o primeiro subitem dele
  await pagina.keyboard.press('Backspace');
  const cursor = await pagina.evaluate(() => [
    document.activeElement.value,
    document.activeElement.selectionStart,
  ]);
  assert.deepEqual(cursor, ['SAIR', 4]);

  // A linha com o cursor mostra o ×, que a exclui.
  const chave = pagina.locator('.nota-linha[data-linha="i3"]');
  assert.equal(await chave.getByRole('button', { name: 'Excluir item' }).isVisible(), false);
  await campoDaLinha(pagina, 'i3').click();
  await chave.getByRole('button', { name: 'Excluir item' }).click();

  assert.deepEqual(await linhasDaNota(pagina), [
    ['ACORDAR', 0],
    ['06:45 Levantar cedo', 1],
    ['Arrumar a cama', 1],
    ['Abrir', 1],
    ['a janela', 1],
    ['SAIR', 0],
  ]);
  const rotina = await salvos();
  assert.equal(rotina.itens[2].id, 'i2'); // a linha editada continua a mesma: a ligação fica
  assert.equal(rotina.itens[2].habitoId, 'cama');
  assert.equal(await pagina.locator('.nota-linha[data-linha="i2"] .elo').count(), 1);
  assert.deepEqual(erros, []);
});

test('nota: a alça arrasta para cima e para baixo e, para os lados, muda o recuo', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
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
  const ordem = async () => (await salvoDe(pagina)).rotinas[0].itens.map((i) => [i.id, i.tipo]);
  await abrirNota(pagina, 'Manhã');

  // Para cima: o subitem de SAIR passa para o alto de ACORDAR.
  await arrastarAlca(pagina, 'i4', { ate: 'i1' });
  assert.deepEqual(
    (await linhasDaNota(pagina)).map(([texto]) => texto),
    ['ACORDAR', 'Fechar a porta', 'Levantar', 'Beber água', 'SAIR', 'Pegar a chave'],
  );

  // O item principal leva os subitens junto.
  await arrastarAlca(pagina, 's2', { ate: 's1' });
  assert.deepEqual(await linhasDaNota(pagina), [
    ['SAIR', 0],
    ['Pegar a chave', 1],
    ['ACORDAR', 0],
    ['Fechar a porta', 1],
    ['Levantar', 1],
    ['Beber água', 1],
  ]);

  // Para a esquerda, o subitem vira item principal, e os de baixo passam a ser dele.
  await arrastarAlca(pagina, 'i1', { dx: -60 });
  assert.deepEqual(await linhasDaNota(pagina), [
    ['SAIR', 0],
    ['Pegar a chave', 1],
    ['ACORDAR', 0],
    ['Fechar a porta', 1],
    ['Levantar', 0],
    ['Beber água', 1],
  ]);

  // Para a direita, o item principal vira subitem do de cima e leva os dele.
  await arrastarAlca(pagina, 's1', { dx: 60 });
  assert.deepEqual(await linhasDaNota(pagina), [
    ['SAIR', 0],
    ['Pegar a chave', 1],
    ['ACORDAR', 1],
    ['Fechar a porta', 1],
    ['Levantar', 0],
    ['Beber água', 1],
  ]);
  assert.deepEqual(await ordem(), [
    ['s2', 'secao'],
    ['i3', 'item'],
    ['s1', 'item'],
    ['i4', 'item'],
    ['i1', 'secao'],
    ['i2', 'item'],
  ]);

  // O primeiro item principal não tem onde entrar: fica como está.
  await arrastarAlca(pagina, 's2', { dx: 60 });
  assert.equal((await linhasDaNota(pagina))[0][1], 0);
  assert.deepEqual(erros, []);
});

test('nota: desfazer e refazer na barra de baixo voltam marcas e edições, com o hábito ligado', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    habitos: [{ id: 'agua', nome: 'Beber água', cor: 'azul', tipo: 'simnao' }],
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          secao('s1', 'ACORDAR'),
          item('i1', 'Levantar'),
          item('i2', 'Beber água', { habitoId: 'agua' }),
          item('i3', 'Arrumar a cama'),
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const desfazer = botao(pagina, 'Desfazer mudança');
  const refazer = botao(pagina, 'Refazer mudança');
  const estado = async () => {
    const dados = await salvoDe(pagina);
    return {
      marcas: dados.marcasRotina.porRotina.r ?? [],
      agua: Object.values(dados.registros.agua ?? {})[0] ?? null,
    };
  };
  const marcados = (n) =>
    pagina.waitForFunction(
      (quantos) =>
        !document.querySelector('.mudando-de-area') &&
        document.querySelectorAll('.nota-linha.item .nota-caixa[aria-checked="true"]').length === quantos,
      n,
      ESPERA,
    );
  await abrirNota(pagina, 'Manhã');
  assert.equal(await desfazer.isVisible(), false); // sem mudança, as setas não aparecem

  // Marcar o item ligado marca o hábito; desfazer volta os dois; refazer refaz.
  await pagina.getByRole('checkbox', { name: 'Beber água' }).click();
  await marcados(1);
  assert.deepEqual(await estado(), { marcas: ['i2'], agua: 'feito' });
  await desfazer.click();
  await marcados(0);
  assert.deepEqual(await estado(), { marcas: [], agua: null });
  await refazer.click();
  await marcados(1);
  assert.deepEqual(await estado(), { marcas: ['i2'], agua: 'feito' });

  // Marcar o item principal marca os subitens de uma vez; um desfazer volta o bloco inteiro.
  await pagina.getByRole('checkbox', { name: 'Marcar a seção ACORDAR', exact: true }).click();
  await marcados(3);
  await desfazer.click();
  await marcados(1);

  // O texto digitado também volta, e a seta de refazer o traz de novo.
  await campoDaLinha(pagina, 'i1').fill('Levantar cedo');
  await desfazer.click();
  assert.equal(await campoDaLinha(pagina, 'i1').inputValue(), 'Levantar');
  await refazer.click();
  assert.equal(await campoDaLinha(pagina, 'i1').inputValue(), 'Levantar cedo');
  assert.deepEqual(erros, []);
});

test('lista: segurar seleciona (copiar e excluir, com desfazer) e arrastar o cartão muda a ordem', async (t) => {
  const rotina = (id, nome) => ({ id, nome, itens: [item(`${id}1`, 'Acordar')] });
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    rotinas: [rotina('a', 'Manhã'), rotina('b', 'Tarde'), rotina('c', 'Noite')],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const cartao = (nome) => botao(pagina, nome);
  const selecionadas = () => pagina.locator('.selecao-conta').textContent();
  const segurar = async (alvo) => {
    const caixa = await alvo.boundingBox();
    await pagina.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
    await pagina.mouse.down();
    await pagina.locator('.selecao-notas').waitFor(ESPERA);
    await pagina.mouse.up();
    await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
  };

  // Segurar seleciona: o alto vira a barra da seleção, e tocar em outro cartão soma.
  await segurar(cartao('Manhã'));
  assert.equal(await selecionadas(), '1');
  assert.equal(await cartao('Manhã').getAttribute('aria-pressed'), 'true');
  await cartao('Tarde').click();
  assert.equal(await selecionadas(), '2');
  assert.equal(await botao(pagina, 'Fazer uma cópia').isDisabled(), true);
  await cartao('Tarde').click();
  assert.equal(await selecionadas(), '1');

  // Cópia de uma: entra logo depois da original, e a seleção acaba.
  await botao(pagina, 'Fazer uma cópia').click();
  assert.deepEqual(await cartoes(pagina), ['Manhã', 'Manhã (cópia)', 'Tarde', 'Noite']);
  await visivel(pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' }));

  // Excluir, sem perguntar, com Desfazer no aviso.
  await segurar(cartao('Tarde'));
  await cartao('Manhã (cópia)').click();
  await botao(pagina, 'Excluir').click();
  await visivel(pagina.getByText('2 rotinas excluídas'));
  assert.deepEqual(await cartoes(pagina), ['Manhã', 'Noite']);
  await botao(pagina, 'Desfazer').click();
  assert.deepEqual(await cartoes(pagina), ['Manhã', 'Manhã (cópia)', 'Tarde', 'Noite']);

  // O voltar do Android desfaz a seleção, sem sair do app.
  await segurar(cartao('Noite'));
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.goBack();
  await visivel(pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' }));
  assert.equal(await cartao('Noite').getAttribute('aria-pressed'), null);

  // Segurar e arrastar: "Noite" vai para o alto.
  const de = await cartao('Noite').boundingBox();
  const para = await cartao('Manhã').boundingBox();
  await pagina.mouse.move(de.x + de.width / 2, de.y + de.height / 2);
  await pagina.mouse.down();
  await pagina.locator('.arrastando').waitFor(ESPERA);
  await pagina.mouse.move(de.x + de.width / 2, para.y + para.height * 0.3, { steps: 12 });
  await pagina.mouse.up();
  await pagina.waitForFunction(() => !document.querySelector('.arrastando'), null, ESPERA);
  assert.deepEqual(await cartoes(pagina), ['Noite', 'Manhã', 'Manhã (cópia)', 'Tarde']);
  assert.deepEqual(
    (await salvoDe(pagina)).rotinas.map((r) => r.nome),
    ['Noite', 'Manhã', 'Manhã (cópia)', 'Tarde'],
  );
  assert.deepEqual(erros, []);
});

test('lista: a busca é o topo, como no Keep; Ajustes à direita dela e o + igual ao das outras abas', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    rotinas: [{ id: 'r', nome: 'Manhã', itens: [item('a', 'Acordar')] }],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  await visivel(pagina.getByRole('searchbox', { name: 'Pesquisar nas rotinas' }));

  // Sem o título "Rotinas" e a engrenagem do topo do app: a busca fica no alto.
  assert.equal(await pagina.locator('.topo').isVisible(), false);
  const busca = await pagina.locator('.notas-topo').boundingBox();
  assert.ok(busca.y < 20, `busca em y=${busca.y}`);
  // O + tem o tamanho das outras abas (só a cor é das rotinas).
  const fab = await botao(pagina, 'Nova rotina').boundingBox();
  assert.deepEqual([fab.width, fab.height], [56, 56]);

  // Nas outras abas o topo do app volta, com o mesmo +.
  await pagina.locator('#abas button', { hasText: 'Tarefas' }).click();
  await visivel(pagina.locator('.topo'));
  assert.equal((await botao(pagina, 'Nova tarefa').boundingBox()).width, 56);
  await pagina.locator('#abas button', { hasText: 'Rotinas' }).click();
  assert.equal(await pagina.locator('.topo').isVisible(), false);

  // Os Ajustes ficam à direita da busca, onde o Keep põe a conta.
  await pagina.locator('.notas-topo').getByRole('button', { name: 'Ajustes', exact: true }).click();
  await entrarNaSecao(pagina, 'sobre');
  await visivel(pagina.getByText(/^Versão \d+\.\d+\.\d+ · desenvolvimento$/));
  assert.deepEqual(erros, []);
});

test('nota: apagar no começo junta a linha à de cima, também sem a tecla; o horário não gasta o limite', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          secao('s1', 'ACORDAR'),
          item('i1', 'Levantar', { hora: '07:00' }),
          item('i2', 'cedo'),
          item('i3', 'Beber água'),
        ],
      },
    ],
  });
  const { pagina, erros } = await abrir(t, { salvo });
  const cursor = () =>
    pagina.evaluate(() => [document.activeElement.dataset.id, document.activeElement.selectionStart]);
  await abrirNota(pagina, 'Manhã');

  // Toque mínimo de 48 px na alça e na caixa, também no subitem.
  for (const id of ['s1', 'i1']) {
    for (const peca of ['.alca', '.nota-caixa']) {
      const caixa = await pagina.locator(`.nota-pendentes li[data-linha="${id}"] ${peca}`).boundingBox();
      assert.ok(caixa.width >= 48 && caixa.height >= 48, `${id} ${peca}: ${caixa.width}x${caixa.height}`);
    }
  }

  // O limite de letras vale para o texto: o horário do começo não entra na conta.
  const limite = (id) => campoDaLinha(pagina, id).evaluate((el) => el.maxLength);
  assert.equal(await limite('i1'), (await limite('i2')) + '07:00 '.length);

  // Apagar no começo de uma linha com texto: ela se junta à de cima, e o cursor fica no encontro.
  await campoDaLinha(pagina, 'i2').click();
  await pagina.keyboard.press('Home');
  await pagina.keyboard.press('Backspace');
  assert.deepEqual(await linhasDaNota(pagina), [
    ['ACORDAR', 0],
    ['07:00 Levantarcedo', 1],
    ['Beber água', 1],
  ]);
  assert.deepEqual(await cursor(), ['i1', '07:00 Levantar'.length]);

  // No teclado do Android o apagar pode chegar só como "apagar para trás", sem a tecla: a linha
  // vazia sai e o cursor sobe; a linha com texto se junta à de cima.
  const apagarSemTecla = (id) =>
    pagina.evaluate((alvo) => {
      const campo = document.querySelector(`.nota-tela textarea[data-id="${alvo}"]`);
      campo.focus();
      campo.setSelectionRange(0, 0);
      const evento = { inputType: 'deleteContentBackward', bubbles: true, cancelable: true };
      campo.dispatchEvent(new InputEvent('beforeinput', evento));
    }, id);
  await campoDaLinha(pagina, 'i3').click();
  await pagina.keyboard.press('End');
  await pagina.keyboard.press('Enter');
  const vazia = await pagina.evaluate(() => document.activeElement.dataset.id);
  await apagarSemTecla(vazia);
  assert.equal((await linhasDaNota(pagina)).length, 3);
  assert.deepEqual(await cursor(), ['i3', 'Beber água'.length]);
  await apagarSemTecla('i3');
  assert.deepEqual(await linhasDaNota(pagina), [
    ['ACORDAR', 0],
    ['07:00 LevantarcedoBeber água', 1],
  ]);

  // Na primeira linha não há com quem juntar; o desfazer volta a junção.
  await campoDaLinha(pagina, 's1').click();
  await pagina.keyboard.press('Home');
  await pagina.keyboard.press('Backspace');
  assert.equal((await linhasDaNota(pagina)).length, 2);
  await botao(pagina, 'Desfazer mudança').click();
  assert.deepEqual(await linhasDaNota(pagina), [
    ['ACORDAR', 0],
    ['07:00 Levantarcedo', 1],
    ['Beber água', 1],
  ]);
  await gravarAgora(pagina);
  assert.deepEqual(
    (await salvoDe(pagina)).rotinas[0].itens.map((i) => [i.id, i.hora, i.texto]),
    [
      ['s1', null, 'ACORDAR'],
      ['i1', '07:00', 'Levantarcedo'],
      ['i3', null, 'Beber água'],
    ],
  );
  assert.deepEqual(erros, []);
});

test('nota: tirar o recuo de um subitem marcado e ligado avisa o que saiu, com desfazer', async (t) => {
  const salvo = JSON.stringify({
    versao: 11,
    aba: 'rotinas',
    marcadosNoFim: false,
    habitos: [{ id: 'agua', nome: 'Beber água', cor: 'azul', tipo: 'simnao' }],
    rotinas: [
      {
        id: 'r',
        nome: 'Manhã',
        itens: [
          secao('s1', 'ACORDAR'),
          item('i1', 'Levantar'),
          item('i2', 'Beber água', { habitoId: 'agua' }),
        ],
      },
    ],
    marcasRotina: { data: hoje(), porRotina: { r: ['i2'] } },
  });
  const { pagina, erros } = await abrir(t, { salvo });
  await abrirNota(pagina, 'Manhã');

  // Subitem sem marca nem hábito: tira o recuo sem aviso.
  await arrastarAlca(pagina, 'i1', { dx: -60 });
  assert.deepEqual(
    (await linhasDaNota(pagina)).map(([, nivel]) => nivel),
    [0, 0, 1],
  );
  assert.equal(await pagina.locator('.aviso').count(), 0);

  // Marcado e ligado: o aviso diz o que saiu, e o Desfazer dele volta a marca e a ligação.
  await arrastarAlca(pagina, 'i2', { dx: -60 });
  await visivel(pagina.getByText('Sem o recuo, o item perdeu a marca de hoje e a ligação com o hábito'));
  assert.deepEqual(
    (await linhasDaNota(pagina)).map(([, nivel]) => nivel),
    [0, 0, 0],
  );
  await botao(pagina, 'Desfazer').click();
  assert.deepEqual(
    (await linhasDaNota(pagina)).map(([, nivel]) => nivel),
    [0, 0, 1],
  );
  await pagina.waitForFunction(
    () => document.querySelector('.nota-linha[data-linha="i2"] .elo'),
    null,
    ESPERA,
  );
  const dados = await salvoDe(pagina);
  assert.deepEqual(dados.marcasRotina.porRotina.r, ['i2']);
  assert.equal(dados.rotinas[0].itens[2].habitoId, 'agua');
  assert.deepEqual(erros, []);
});
