// Menos texto: estado vazio só com o título e aviso curto, sem a frase que ensina onde tocar.
// Na tela do celular (501 px).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHAVE, ESPERA, aviso, botao, lerSalvo, porCima, prepararNavegador, visivel } from './apoio.js';

const abrir = prepararNavegador();

const semear = (extra) => JSON.stringify({ versao: 11, ...extra });

// O estado vazio é um bloco só, com o título e mais nada.
async function soOTitulo(pagina, titulo) {
  const vazio = pagina.locator('.sem-conteudo');
  await visivel(vazio.getByText(titulo, { exact: true }));
  assert.deepEqual(await vazio.locator('p').allTextContents(), [titulo]);
}

test('lista vazia de hábitos mostra só o título', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear({ aba: 'habitos' }), celular: true });
  await soOTitulo(pagina, 'Nenhum hábito');
  assert.deepEqual(erros, []);
});

test('lista vazia de rotinas mostra só o título', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear({ aba: 'rotinas' }), celular: true });
  await soOTitulo(pagina, 'Nenhuma rotina');
  assert.deepEqual(erros, []);
});

test('lista vazia de tarefas mostra só o título, também com tudo concluído', async (t) => {
  const listas = [{ id: 'p', nome: 'Minhas tarefas' }];
  const vazia = await abrir(t, { salvo: semear({ aba: 'tarefas', listas, tarefas: [] }), celular: true });
  await soOTitulo(vazia.pagina, 'Nenhuma tarefa');
  assert.deepEqual(vazia.erros, []);

  const feita = {
    id: 'a',
    listaId: 'p',
    titulo: 'Água',
    notas: '',
    prazo: null,
    estrela: false,
    feita: true,
    criadaEm: 1,
    feitaEm: 2,
  };
  const salvo = semear({ aba: 'tarefas', listas, listaAtiva: 'p', tarefas: [feita] });
  const concluida = await abrir(t, { salvo, celular: true });
  await soOTitulo(concluida.pagina, 'Tudo concluído');
  assert.deepEqual(concluida.erros, []);
});

test('filtro sem hábito visível mostra só o título', async (t) => {
  const habitos = [{ id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao', arquivado: true }];
  const salvo = semear({ aba: 'habitos', habitos, ocultarArquivados: true });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  await soOTitulo(pagina, 'Nenhum hábito ativo');
  assert.deepEqual(erros, []);
});

test('arquivar um hábito avisa só "Hábito arquivado"', async (t) => {
  const habitos = [{ id: 'h1', nome: 'Leitura', cor: 'azul', tipo: 'simnao' }];
  const salvo = semear({ aba: 'habitos', habitos, ocultarArquivados: true });
  const { pagina, erros } = await abrir(t, { salvo, celular: true });
  await botao(pagina, 'Leitura').click();
  await pagina.getByRole('dialog', { name: 'Leitura' }).getByRole('button', { name: 'Mais opções' }).click();
  await pagina.getByRole('menuitem', { name: 'Arquivar' }).click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
  await porCima(aviso(pagina).filter({ hasText: /^Hábito arquivado$/ }));
  assert.equal(JSON.parse(await lerSalvo(pagina, CHAVE)).habitos[0].arquivado, true);
  assert.deepEqual(erros, []);
});

test('Editar como texto guarda uma linha de ajuda só; a sintaxe fica no exemplo do campo', async (t) => {
  const { pagina, erros } = await abrir(t, { salvo: semear({ aba: 'rotinas' }), celular: true });
  await botao(pagina, 'Nova rotina').click();
  await pagina.getByRole('textbox', { name: 'Título' }).fill('Manhã');
  await botao(pagina, 'Mais opções').click();
  await botao(pagina, 'Editar como texto').click();
  await visivel(pagina.getByRole('heading', { name: 'Editar como texto' }));
  const folha = pagina.locator('form.folha-form').filter({ has: pagina.getByLabel('Itens') });
  assert.deepEqual(await folha.locator('p.dica').allTextContents(), ['Uma linha por item.']);
  // O item principal (#) e a hora no começo da linha aparecem no exemplo do campo vazio.
  const exemplo = await folha.getByLabel('Itens').getAttribute('placeholder');
  assert.match(exemplo, /^# \S/m);
  assert.match(exemplo, /^\d\d:\d\d \S/m);
  assert.deepEqual(erros, []);
});
