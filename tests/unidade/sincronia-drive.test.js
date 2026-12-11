import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pedacos } from '../../www/js/nucleo/mesclar.js';
import { estadoInicial } from '../../www/js/nucleo/estado.js';
import {
  ERRO,
  FORMATO,
  NOME_DO_ARQUIVO,
  PAUSA_APOS_MUDANCA_MS,
  RESULTADO,
  VERSAO_DO_ARQUIVO,
  deArquivo,
  descreverSituacao,
  juntar,
  lerSincro,
  ligarSincro,
  paraArquivo,
  registrarMudancas,
  sincroDesligada,
} from '../../www/js/nucleo/sincronia-drive.js';

let n = 0;
const gerarId = () => `id${++n}`;
const contexto = { dia: '2026-12-11', gerarId };
const c = (...partes) => JSON.stringify(partes);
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

function estadoCom(tarefas) {
  const estado = estadoInicial({ dia: '2026-12-11', gerarId: () => 'l1' });
  estado.tarefas = tarefas;
  return estado;
}

test('nome, formato e pausa são os do contrato com o Foco Web', () => {
  assert.equal(NOME_DO_ARQUIVO, 'foco-sync.json');
  assert.equal(FORMATO, 'foco-sync');
  assert.equal(VERSAO_DO_ARQUIVO, 1);
  assert.equal(PAUSA_APOS_MUDANCA_MS, 5000);
});

test('estado guardado: só vale "ligada" com texto válido; o resto é desligada', () => {
  assert.deepEqual(sincroDesligada(), { ligada: false, carimbos: {}, ultima: null });
  assert.deepEqual(ligarSincro(), { ligada: true, carimbos: {}, ultima: null });
  for (const texto of [null, '', 'não é json', '[]', '"x"', '{"ligada":false}', '{"ligada":"sim"}']) {
    assert.deepEqual(lerSincro(texto), sincroDesligada(), String(texto));
  }
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":{"a":5},"ultima":1700000000000}'), {
    ligada: true,
    carimbos: { a: 5 },
    ultima: 1700000000000,
  });
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":[1],"ultima":-3}'), ligarSincro());
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":"x","ultima":1.5}'), ligarSincro());
});

test('registrar: carimba o que mudou e diz se mudou algo', () => {
  const antes = pedacos(estadoCom([tarefa('t1', 'A')]));
  const igual = registrarMudancas({}, antes, estadoCom([tarefa('t1', 'A')]), 100);
  assert.equal(igual.mudou, false);
  assert.deepEqual(igual.carimbos, {});

  const editou = registrarMudancas({}, antes, estadoCom([tarefa('t1', 'B')]), 100);
  assert.equal(editou.mudou, true);
  assert.deepEqual(editou.carimbos, { [c('item', 'tarefas', 't1')]: 100 });

  const novo = registrarMudancas({}, antes, estadoCom([tarefa('t1', 'A'), tarefa('t2', 'C')]), 100);
  assert.equal(novo.mudou, true);
  assert.equal(novo.carimbos[c('item', 'tarefas', 't2')], 100);

  const apagou = registrarMudancas({}, antes, estadoCom([]), 100);
  assert.equal(apagou.mudou, true);
  assert.equal(apagou.carimbos[c('item', 'tarefas', 't1')], 100);
  assert.ok(!apagou.pedacos.has(c('item', 'tarefas', 't1')));
});

test('arquivo: ida e volta, e só o formato e a versão conhecidos entram', () => {
  const copia = { pedacos: new Map([['p', '1']]), carimbos: { p: 7 } };
  const texto = paraArquivo(copia);
  assert.deepEqual(JSON.parse(texto), {
    formato: 'foco-sync',
    versao: 1,
    pedacos: { p: '1' },
    carimbos: { p: 7 },
  });
  assert.deepEqual(deArquivo(texto), copia);

  for (const ruim of ['', 'x', '[]', '{}', '{"formato":"outro","versao":1}', '{"formato":"foco-sync"}']) {
    assert.equal(deArquivo(ruim), null, ruim);
  }
  assert.equal(deArquivo('{"formato":"foco-sync","versao":2}'), null);
  assert.equal(deArquivo('{"formato":"foco-sync","versao":1.5}'), null);
  const torto = deArquivo('{"formato":"foco-sync","versao":1,"pedacos":{"a":"1","b":2},"carimbos":[1]}');
  assert.deepEqual(torto, { pedacos: new Map([['a', '1']]), carimbos: {} });
  const sem = deArquivo('{"formato":"foco-sync","versao":1,"pedacos":[],"carimbos":{"a":1}}');
  assert.deepEqual(sem, { pedacos: new Map(), carimbos: { a: 1 } });
});

test('juntar: sem arquivo no Drive, o Drive recebe tudo e nada muda aqui', () => {
  const estado = estadoCom([tarefa('t1', 'A')]);
  const carimbos = registrarMudancas({}, new Map(), estado, 100).carimbos;
  const feito = juntar({ estado, carimbos, textoRemoto: null, contexto });
  assert.equal(feito.resultado, RESULTADO.OK);
  assert.equal(feito.estado, null);
  assert.deepEqual(feito.carimbos, carimbos);
  assert.ok(deArquivo(feito.arquivo).pedacos.has(c('item', 'tarefas', 't1')));
});

test('juntar: edição remota e edição local entram as duas, sem perder nenhuma', () => {
  const comum = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const carimbosComuns = registrarMudancas({}, new Map(), comum, 100).carimbos;
  // O outro lado mudou t1 e criou t3.
  const outro = estadoCom([tarefa('t1', 'A remoto'), tarefa('t2', 'B'), tarefa('t3', 'C remoto')]);
  const remoto = juntar({
    estado: outro,
    carimbos: registrarMudancas(carimbosComuns, pedacos(comum), outro, 200).carimbos,
    textoRemoto: null,
    contexto,
  });
  // Aqui mudou t2.
  const local = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B local')]);
  const carimbosLocais = registrarMudancas(carimbosComuns, pedacos(comum), local, 150).carimbos;

  const feito = juntar({ estado: local, carimbos: carimbosLocais, textoRemoto: remoto.arquivo, contexto });
  const titulos = Object.fromEntries(feito.estado.tarefas.map((t) => [t.id, t.titulo]));
  assert.deepEqual(titulos, { t1: 'A remoto', t2: 'B local', t3: 'C remoto' });
  assert.ok(feito.arquivo, 'o Drive também recebe a edição local');
  assert.equal(feito.estado.aba, local.aba, 'o que é só deste aparelho continua');

  // Rodar de novo com o resultado não muda nada.
  const outra = juntar({
    estado: feito.estado,
    carimbos: feito.carimbos,
    textoRemoto: feito.arquivo,
    contexto,
  });
  assert.equal(outra.estado, null);
  assert.equal(outra.arquivo, null);
});

test('juntar: arquivo de versão maior ou de outro formato é recusado e nada é gravado', () => {
  const estado = estadoCom([tarefa('t1', 'A')]);
  for (const texto of ['{"formato":"foco-sync","versao":2,"pedacos":{},"carimbos":{}}', 'lixo']) {
    assert.deepEqual(juntar({ estado, carimbos: {}, textoRemoto: texto, contexto }), {
      resultado: RESULTADO.RECUSADO,
    });
  }
});

test('situação em texto', () => {
  const hora = new Date(2026, 11, 11, 8, 5).getTime();
  const base = { ligada: true, rodando: false, ultima: hora, erro: null };
  assert.equal(descreverSituacao({ ...base, ligada: false }), 'Desligada. Nada sai deste aparelho.');
  assert.equal(descreverSituacao({ ...base, ligada: false, erro: ERRO.ENTRAR }), 'Não foi possível entrar.');
  assert.equal(descreverSituacao({ ...base, rodando: true }), 'Sincronizando...');
  assert.equal(descreverSituacao(base), 'Sincronizado às 08:05');
  assert.equal(descreverSituacao({ ...base, ultima: null }), 'Ainda não sincronizou.');
  assert.equal(descreverSituacao({ ...base, erro: ERRO.REDE }), 'Sem internet');
  assert.equal(descreverSituacao({ ...base, erro: ERRO.ENTRAR }), 'Entre de novo');
  assert.match(descreverSituacao({ ...base, erro: ERRO.VERSAO }), /versão mais nova/);
});
