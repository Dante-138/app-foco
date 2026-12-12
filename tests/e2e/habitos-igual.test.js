// Aba Hábitos igual ao Loop Habit Tracker: a barra do topo (+, filtro e ⋮), o cabeçalho dos dias,
// a ordem da lista, o modo de seleção, a tela do hábito e a criação que pergunta o tipo.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAVE,
  ESPERA,
  aviso,
  botao,
  lerSalvo,
  porCima,
  prepararNavegador,
  recarregar,
  visivel,
} from './apoio.js';

const abrir = prepararNavegador();

const habito = (id, nome, cor, extra = {}) => ({ id, nome, cor, tipo: 'simnao', ...extra });
const comHabitos = (habitos, extra = {}) => JSON.stringify({ versao: 11, aba: 'habitos', habitos, ...extra });
const salvoDe = async (pagina) => JSON.parse(await lerSalvo(pagina, CHAVE));
const nomes = (pagina) => pagina.locator('.habito-nome > span:nth-of-type(2)').allTextContents();
const segurar = (alvo) => alvo.click({ delay: 800 });
const nomeDo = (pagina, nome) => pagina.locator('.habito-nome', { hasText: nome });
const classeDe = (pagina, id) => pagina.locator(`.habito[data-id="${id}"]`).getAttribute('class');

// Segura o meio de "de" até a linha levantar, leva o dedo um pouco acima do meio de "ate" e solta.
async function arrastar(pagina, de, ate) {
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

// Abre o filtro e devolve a caixa de marcar "Ocultar arquivado".
async function ocultarArquivado(pagina) {
  await botao(pagina, 'Filtro').click();
  return pagina.getByRole('menuitemcheckbox', { name: 'Ocultar arquivado' });
}

// Abre a tela do hábito, escolhe "opcao" no ⋮ dela e espera a tela fechar.
async function pelaTela(pagina, nome, opcao) {
  await botao(pagina, nome).click();
  await pagina.getByRole('dialog', { name: nome }).getByRole('button', { name: 'Mais opções' }).click();
  await pagina.getByRole('menuitem', { name: opcao }).click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
}

test('lista do Loop: +, filtro e ⋮ no topo, sem o + flutuante, e "SEX." e o dia em 6 colunas', async (t) => {
  const salvo = comHabitos([habito('h1', 'Leitura', 'azul')]);
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  await visivel(botao(pagina, 'Leitura'));

  // Barra do topo: título do tamanho da barra, os três botões e nada de Ajustes nem + flutuante.
  assert.equal(await pagina.locator('#titulo').evaluate((el) => getComputedStyle(el).fontSize), '20px');
  for (const nome of ['Novo hábito', 'Filtro', 'Mais opções']) await visivel(botao(pagina, nome));
  assert.equal(await pagina.locator('#fab').isVisible(), false);
  assert.equal(await pagina.locator('#ajustes').isVisible(), false);

  // Cabeçalho: dia da semana em maiúsculas com ponto e o número embaixo; o mais recente à esquerda.
  const dias = await pagina
    .locator('.grade-cab .dia')
    .evaluateAll((els) => els.map((el) => [...el.children].map((filho) => filho.textContent)));
  assert.equal(dias.length, 6);
  const hoje = await pagina.evaluate(() => {
    const d = new Date();
    return [['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SÁB'][d.getDay()], String(d.getDate())];
  });
  assert.deepEqual(dias[0], [`${hoje[0]}.`, hoje[1]]);
  for (const [semana] of dias) assert.match(semana, /^[A-ZÁ]{3}\.$/);

  // Nome em peso normal; o ⋮ do topo leva aos Ajustes.
  assert.equal(await nomeDo(pagina, 'Leitura').evaluate((el) => getComputedStyle(el).fontWeight), '400');
  await botao(pagina, 'Mais opções').click();
  await pagina.getByRole('menuitem', { name: 'Ajustes' }).click();
  await visivel(pagina.getByRole('heading', { name: 'Ajustes' }));

  // Nas outras abas o + flutuante e o botão de Ajustes voltam.
  await pagina.keyboard.press('Escape');
  await botao(pagina, 'Tarefas').click();
  await visivel(pagina.locator('#fab'));
  await visivel(pagina.locator('#ajustes'));
  assert.deepEqual(erros, []);
});

test('filtro do Loop: ordenar por nome e por cor, de novo inverte, e a ordem fica no aparelho', async (t) => {
  const salvo = comHabitos([
    habito('h1', 'Leitura', 'verde'),
    habito('h2', 'água', 'azul'),
    habito('h3', 'Correr', 'amarelo'),
  ]);
  const { pagina, erros } = await abrir(t, { salvo });
  const ordenar = async (opcao) => {
    await botao(pagina, 'Filtro').click();
    await pagina.getByRole('menuitem', { name: 'Ordenar' }).click();
    await pagina.getByRole('menuitemradio', { name: opcao }).click();
  };
  await visivel(botao(pagina, 'Leitura'));
  assert.deepEqual(await nomes(pagina), ['Leitura', 'água', 'Correr']);

  await ordenar('Por nome');
  assert.deepEqual(await nomes(pagina), ['água', 'Correr', 'Leitura']);
  await ordenar('Por nome');
  assert.deepEqual(await nomes(pagina), ['Leitura', 'Correr', 'água']);
  await ordenar('Por cor');
  assert.deepEqual(await nomes(pagina), ['Correr', 'água', 'Leitura']); // amarelo, azul, verde

  // A escolha vale depois de recarregar, e a ordem guardada nos dados não muda.
  await recarregar(pagina);
  await visivel(botao(pagina, 'Leitura'));
  assert.deepEqual(await nomes(pagina), ['Correr', 'água', 'Leitura']);
  assert.deepEqual(
    (await salvoDe(pagina)).habitos.map((x) => x.id),
    ['h1', 'h2', 'h3'],
  );
  await ordenar('Manualmente');
  assert.deepEqual(await nomes(pagina), ['Leitura', 'água', 'Correr']);
  assert.deepEqual(erros, []);
});

test('segurar o nome seleciona: barra de ação, toque soma, Mudar cor, Excluir e o voltar sai', async (t) => {
  const salvo = comHabitos([
    habito('h1', 'Leitura', 'azul'),
    habito('h2', 'Água', 'azul'),
    habito('h3', 'Correr', 'azul'),
  ]);
  const { pagina, erros } = await abrir(t, { salvo });
  const barra = pagina.locator('.barra-selecao');

  await segurar(nomeDo(pagina, 'Leitura'));
  await visivel(barra);
  assert.equal(await barra.locator('.barra-selecao-contagem').textContent(), '1');
  await visivel(botao(pagina, 'Editar'));
  assert.match(await pagina.locator('.habito[data-id="h1"]').getAttribute('class'), /selecionado/);
  assert.equal(await pagina.locator('dialog[open]').count(), 0); // segurar não abre a tela do hábito

  // Toque curto em outro nome soma à seleção; com dois, o lápis sai.
  await nomeDo(pagina, 'Água').click();
  assert.equal(await barra.locator('.barra-selecao-contagem').textContent(), '2');
  assert.equal(await botao(pagina, 'Editar').count(), 0);

  // Mudar cor vale para os dois e termina a seleção.
  await botao(pagina, 'Mudar cor').click();
  await pagina.getByRole('radio', { name: 'Rosa' }).click();
  await pagina.waitForFunction(() => document.querySelector('.barra-selecao').hidden, null, ESPERA);
  assert.deepEqual(
    (await salvoDe(pagina)).habitos.map((x) => x.cor),
    ['rosa', 'rosa', 'azul'],
  );

  // O voltar do Android sai da seleção sem sair do app.
  await segurar(nomeDo(pagina, 'Correr'));
  await visivel(barra);
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.goBack();
  await pagina.waitForFunction(() => document.querySelector('.barra-selecao').hidden, null, ESPERA);
  await visivel(botao(pagina, 'Correr'));

  // Excluir pergunta antes e oferece desfazer.
  await segurar(nomeDo(pagina, 'Correr'));
  await barra.getByRole('button', { name: 'Mais opções' }).click();
  await pagina.getByRole('menuitem', { name: 'Excluir' }).click();
  await visivel(pagina.getByText('Excluir o hábito "Correr" e todo o histórico dele?'));
  await pagina.locator('dialog[open]').last().getByRole('button', { name: 'Excluir', exact: true }).click();
  await visivel(pagina.getByText('Hábito excluído'));
  assert.deepEqual(await nomes(pagina), ['Leitura', 'Água']);
  assert.deepEqual(erros, []);
});

test('tela do hábito: tela cheia com as seções do Loop, EDITAR marca no calendário e voltar volta', async (t) => {
  const salvo = comHabitos([habito('h1', 'Leitura', 'azul', { lembrete: '06:30' })]);
  const { pagina, erros } = await abrir(t, { salvo });
  const tela = pagina.getByRole('dialog', { name: 'Leitura' });

  await botao(pagina, 'Leitura').click();
  await visivel(tela);
  assert.deepEqual(await tela.locator('.tela-secao-titulo').allTextContents(), [
    'Visão geral',
    'Estabilidade',
    'Histórico',
    'Calendário',
    'Correntes mais longas',
    'Frequência',
  ]);
  await visivel(tela.getByText('Todo dia'));
  await visivel(tela.getByText('06:30'));
  // Ocupa a tela toda, barra de abas inclusive.
  const caixa = await tela.boundingBox();
  const janela = pagina.viewportSize();
  assert.deepEqual([Math.round(caixa.width), Math.round(caixa.height)], [janela.width, janela.height]);

  // EDITAR liga o toque nos dias do calendário: hoje vira feito, como na lista.
  await tela.getByRole('button', { name: 'Editar calendário' }).click();
  const hoje = await pagina.evaluate(() => {
    const d = new Date();
    const meses = [
      'jan.',
      'fev.',
      'mar.',
      'abr.',
      'mai.',
      'jun.',
      'jul.',
      'ago.',
      'set.',
      'out.',
      'nov.',
      'dez.',
    ];
    return `${d.getDate()} de ${meses[d.getMonth()]}`;
  });
  await tela.getByRole('button', { name: `${hoje}: não feito` }).click();
  await visivel(tela.getByRole('button', { name: `${hoje}: feito` }));
  assert.deepEqual(await tela.locator('.visao-numero b').allTextContents(), ['5%', '+5%', '+5%', '1']);

  // O voltar do Android volta para a lista, que já mostra a marca.
  await pagina.waitForFunction(() => window.history.state?.folha === true, null, ESPERA);
  await pagina.goBack();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  await visivel(botao(pagina, 'Leitura, hoje: feito'));
  assert.deepEqual(erros, []);
});

test('o + pergunta o tipo; Mensurável tem meta e unidade, e a edição não muda o tipo', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: comHabitos([]) });

  await botao(pagina, 'Novo hábito').click();
  await visivel(botao(pagina, 'Sim ou não'));
  await botao(pagina, 'Mensurável').click();
  await visivel(pagina.getByRole('dialog', { name: 'Criar hábito' }));
  await pagina.getByLabel('Nome').fill('Água');
  await pagina.getByLabel('Meta').fill('8');
  await pagina.getByLabel('Unidade').fill('copos');
  await botao(pagina, 'Salvar').click();
  await visivel(botao(pagina, 'Água, hoje: 0 copos'));
  const [agua] = (await salvoDe(pagina)).habitos;
  assert.deepEqual([agua.tipo, agua.meta, agua.unidade], ['numero', 8, 'copos']);

  // Na edição não há escolha de tipo, como no Loop.
  await botao(pagina, 'Água').click();
  await botao(pagina, 'Editar').click();
  await visivel(pagina.getByRole('dialog', { name: 'Editar hábito' }));
  assert.equal(await botao(pagina, 'Sim ou não').count(), 0);
  assert.equal(await pagina.getByLabel('Meta').inputValue(), '8');
  assert.deepEqual(erros, []);
});

test('segurar e arrastar com "Por nome" passa para Manualmente, grava a ordem da tela e sai da seleção', async (t) => {
  const salvo = comHabitos([
    habito('h1', 'Leitura', 'azul'),
    habito('h2', 'Água', 'azul'),
    habito('h3', 'Correr', 'azul'),
  ]);
  const { pagina, erros } = await abrir(t, { salvo });
  await visivel(botao(pagina, 'Leitura'));
  await botao(pagina, 'Filtro').click();
  await pagina.getByRole('menuitem', { name: 'Ordenar' }).click();
  await pagina.getByRole('menuitemradio', { name: 'Por nome' }).click();
  assert.deepEqual(await nomes(pagina), ['Água', 'Correr', 'Leitura']);

  // Correr vai para o alto: a lista fica na ordem que se vê, agora manual.
  await arrastar(pagina, nomeDo(pagina, 'Correr'), nomeDo(pagina, 'Água'));
  assert.deepEqual(await nomes(pagina), ['Correr', 'Água', 'Leitura']);
  assert.deepEqual(
    (await salvoDe(pagina)).habitos.map((x) => x.id),
    ['h3', 'h2', 'h1'],
  );
  assert.equal(JSON.parse(await lerSalvo(pagina, 'foco:habitos-ordem')).primaria, 'manual');

  // O arraste termina a seleção que o segurar começou, como no Loop.
  assert.equal(await pagina.locator('.barra-selecao').isHidden(), true);
  assert.equal(await pagina.locator('.habito.selecionado').count(), 0);
  await visivel(botao(pagina, 'Novo hábito'));

  // O menu mostra Manualmente, e a ordem vale depois de recarregar.
  await botao(pagina, 'Filtro').click();
  await pagina.getByRole('menuitem', { name: 'Ordenar' }).click();
  assert.equal(
    await pagina.getByRole('menuitemradio', { name: 'Manualmente' }).getAttribute('aria-checked'),
    'true',
  );
  await recarregar(pagina);
  await visivel(botao(pagina, 'Leitura'));
  assert.deepEqual(await nomes(pagina), ['Correr', 'Água', 'Leitura']);
  assert.deepEqual(erros, []);
});

test('arquivar pela tela do hábito volta para a lista; Ocultar arquivado marca e desmarca', async (t) => {
  const salvo = comHabitos([habito('h1', 'Leitura', 'azul'), habito('h2', 'Água', 'azul')], {
    ocultarArquivados: true,
  });
  const { pagina, erros } = await abrir(t, { salvo });
  await visivel(botao(pagina, 'Leitura'));

  // Arquivar fecha a tela, e o aviso aparece na lista, de onde o hábito saiu.
  await pelaTela(pagina, 'Leitura', 'Arquivar');
  await porCima(aviso(pagina).filter({ hasText: /^Hábito arquivado$/ }));
  assert.deepEqual(await nomes(pagina), ['Água']);
  assert.equal((await salvoDe(pagina)).habitos[0].arquivado, true);

  // Desmarcar mostra o arquivado, apagado; marcar de novo esconde.
  let caixa = await ocultarArquivado(pagina);
  assert.equal(await caixa.getAttribute('aria-checked'), 'true');
  await caixa.click();
  await visivel(botao(pagina, 'Leitura'));
  assert.match(await classeDe(pagina, 'h1'), /arquivado/);
  assert.equal((await salvoDe(pagina)).ocultarArquivados, false);

  caixa = await ocultarArquivado(pagina);
  assert.equal(await caixa.getAttribute('aria-checked'), 'false');
  await caixa.click();
  await pagina.waitForFunction(() => !document.querySelector('.habito[data-id="h1"]'), null, ESPERA);
  assert.deepEqual(await nomes(pagina), ['Água']);
  assert.equal((await salvoDe(pagina)).ocultarArquivados, true);

  // Com o arquivado à vista, Desarquivar pela tela também volta para a lista.
  await (await ocultarArquivado(pagina)).click();
  await pelaTela(pagina, 'Leitura', 'Desarquivar');
  assert.doesNotMatch(await classeDe(pagina, 'h1'), /arquivado/);
  assert.equal((await salvoDe(pagina)).habitos[0].arquivado, false);
  assert.deepEqual(erros, []);
});

test('trocar o período do gráfico mostra o mais recente; outro redesenho mantém a rolagem', async (t) => {
  // Um registro de 150 dias atrás: o gráfico por dia fica bem mais largo que a tela.
  const antigo = new Date(Date.now() - 150 * 86_400_000).toISOString().slice(0, 10);
  const salvo = comHabitos([habito('h1', 'Leitura', 'azul')], { registros: { h1: { [antigo]: 'feito' } } });
  const { pagina, erros } = await abrir(t, { salvo });
  const tela = pagina.getByRole('dialog', { name: 'Leitura' });
  const secao = tela.locator('.tela-secao').filter({
    has: pagina.locator('.tela-secao-titulo', { hasText: /^Estabilidade$/ }),
  });
  const rola = secao.locator('.rola-x');
  const faltaParaOFim = () => rola.evaluate((el) => el.scrollWidth - el.clientWidth - el.scrollLeft);

  await botao(pagina, 'Leitura').click();
  await visivel(rola);
  assert.ok((await faltaParaOFim()) <= 1, 'abre no mais recente');

  // Rolado até o começo, trocar Semana por Dia volta para o mais recente, como no Loop.
  await rola.evaluate((el) => {
    el.scrollLeft = 0;
  });
  await secao.getByRole('button', { name: 'Período: Semana' }).click();
  await pagina.getByRole('menuitemradio', { name: 'Dia' }).click();
  await visivel(secao.getByRole('button', { name: 'Período: Dia' }));
  assert.ok((await rola.evaluate((el) => el.scrollLeft)) > 0);
  assert.ok((await faltaParaOFim()) <= 1, 'Dia mostra o mais recente');

  // Redesenhar sem trocar o período (ligar o EDITAR do calendário) não mexe na rolagem.
  await rola.evaluate((el) => {
    el.scrollLeft = 200;
  });
  await tela.getByRole('button', { name: 'Editar calendário' }).click();
  await visivel(tela.getByRole('button', { name: 'Editar calendário', pressed: true }));
  assert.equal(await tela.getByText('Toque nos dias para mudar a marca.').count(), 0);
  assert.equal(await rola.evaluate((el) => Math.round(el.scrollLeft)), 200);
  assert.deepEqual(erros, []);
});
