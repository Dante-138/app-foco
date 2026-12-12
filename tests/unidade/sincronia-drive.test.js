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
  corpoDeGravacao,
  deArquivo,
  descreverSituacao,
  idDaBusca,
  juntar,
  lerSincro,
  ligarSincro,
  paraArquivo,
  registrarMudancas,
  sincroDesligada,
  textoSemSincronia,
  urlDeBusca,
  urlDeGravacao,
  urlDeLeitura,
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

test('estado guardado: só vale "ligada" com texto válido; os carimbos ficam mesmo desligada', () => {
  assert.deepEqual(sincroDesligada(), { ligada: false, carimbos: {}, ultima: null });
  for (const texto of [null, '', 'não é json', '[]', '"x"', '{}', '{"ligada":false}', '{"ligada":"sim"}']) {
    assert.deepEqual(lerSincro(texto), sincroDesligada(), String(texto));
  }
  assert.deepEqual(lerSincro('{"ligada":false,"carimbos":{"a":5},"ultima":9}'), {
    ligada: false,
    carimbos: { a: 5 },
    ultima: null,
  });
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":{"a":5},"ultima":1700000000000}'), {
    ligada: true,
    carimbos: { a: 5 },
    ultima: 1700000000000,
  });
  const ligadaSemNada = { ligada: true, carimbos: {}, ultima: null };
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":[1],"ultima":-3}'), ligadaSemNada);
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":"x","ultima":1.5}'), ligadaSemNada);
});

test('ligar: só o pedaço sem carimbo recebe a hora de ligar; o que já tem carimbo mantém o seu', () => {
  const estado = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const ligada = ligarSincro({ [c('item', 'tarefas', 't1')]: 100 }, estado, 300);
  assert.equal(ligada.ligada, true);
  assert.equal(ligada.ultima, null);
  assert.equal(ligada.carimbos[c('item', 'tarefas', 't1')], 100);
  assert.equal(ligada.carimbos[c('item', 'tarefas', 't2')], 300);
  assert.equal(ligada.carimbos[c('ordem', 'tarefas')], 300);
  // Lápide (carimbo sem pedaço) não é tocada.
  const comLapide = ligarSincro({ [c('item', 'tarefas', 't9')]: 50 }, estado, 300);
  assert.equal(comLapide.carimbos[c('item', 'tarefas', 't9')], 50);
});

test('ligar (a): edição daqui sem carimbo não se perde para uma cópia do site mais antiga', () => {
  const estado = estadoCom([tarefa('t1', 'Daqui')]);
  const remoto = paraArquivo({
    pedacos: pedacos(estadoCom([tarefa('t1', 'Do site')])),
    carimbos: { [c('item', 'tarefas', 't1')]: 200, [c('ordem', 'tarefas')]: 200 },
  });
  const { carimbos } = ligarSincro({}, estado, 300);
  const feito = juntar({ estado, carimbos, textoRemoto: remoto, contexto });
  assert.equal(feito.estado, null, 'nada muda aqui');
  assert.equal(
    deArquivo(feito.arquivo).pedacos.get(c('item', 'tarefas', 't1')),
    JSON.stringify(tarefa('t1', 'Daqui')),
  );
});

test('ligar (b): edição do site mais nova que a daqui vence, e o que não tem carimbo continua daqui', () => {
  const estado = estadoCom([tarefa('t1', 'Daqui 1'), tarefa('t2', 'Daqui 2')]);
  // Só a t1 foi editada aqui antes de entrar (carimbo 100).
  const { carimbos } = ligarSincro({ [c('item', 'tarefas', 't1')]: 100 }, estado, 300);
  const remoto = paraArquivo({
    pedacos: pedacos(estadoCom([tarefa('t1', 'Site 1'), tarefa('t2', 'Site 2')])),
    carimbos: { [c('item', 'tarefas', 't1')]: 150, [c('item', 'tarefas', 't2')]: 200 },
  });
  const feito = juntar({ estado, carimbos, textoRemoto: remoto, contexto });
  const titulos = Object.fromEntries(feito.estado.tarefas.map((t) => [t.id, t.titulo]));
  assert.deepEqual(titulos, { t1: 'Site 1', t2: 'Daqui 2' });
});

test('ligar (c): o que só existe de um lado continua existindo dos dois depois da junção', () => {
  const estado = estadoCom([tarefa('t1', 'Só daqui')]);
  const remoto = paraArquivo({
    pedacos: pedacos(estadoCom([tarefa('t3', 'Só do site')])),
    carimbos: { [c('item', 'tarefas', 't3')]: 400 },
  });
  const { carimbos } = ligarSincro({}, estado, 300);
  const feito = juntar({ estado, carimbos, textoRemoto: remoto, contexto });
  assert.equal(feito.carimbos[c('item', 'tarefas', 't1')], 300);
  assert.deepEqual(feito.estado.tarefas.map((t) => t.id).sort(), ['t1', 't3']);
  assert.ok(deArquivo(feito.arquivo).pedacos.has(c('item', 'tarefas', 't1')));
  assert.ok(deArquivo(feito.arquivo).pedacos.has(c('item', 'tarefas', 't3')));
});

test('ligar (d): exclusão feita aqui antes de entrar não ressuscita com a cópia mais velha do site', () => {
  const estado = estadoCom([tarefa('t2', 'Ficou')]);
  // A t1 foi apagada aqui (lápide com carimbo 200); o site ainda tem a t1 de 150.
  const { carimbos } = ligarSincro({ [c('item', 'tarefas', 't1')]: 200 }, estado, 300);
  const remoto = paraArquivo({
    pedacos: pedacos(estadoCom([tarefa('t1', 'Apagada')])),
    carimbos: { [c('item', 'tarefas', 't1')]: 150 },
  });
  const feito = juntar({ estado, carimbos, textoRemoto: remoto, contexto });
  assert.equal(feito.carimbos[c('item', 'tarefas', 't2')], 300);
  assert.ok(!feito.estado || !feito.estado.tarefas.some((t) => t.id === 't1'));
  assert.ok(!deArquivo(feito.arquivo).pedacos.has(c('item', 'tarefas', 't1')), 'a lápide vai para o Drive');
  assert.equal(deArquivo(feito.arquivo).carimbos[c('item', 'tarefas', 't1')], 200);
});

test('juntar: caminho desconhecido no arquivo é descartado e o arquivo é regravado limpo', () => {
  const estado = estadoCom([]);
  const sujo = JSON.stringify({
    formato: 'foco-sync',
    versao: 1,
    pedacos: { lixo: '1' },
    carimbos: { lixo: 4 },
  });
  const feito = juntar({ estado, carimbos: {}, textoRemoto: sujo, contexto });
  assert.equal(feito.resultado, RESULTADO.OK);
  assert.ok(feito.arquivo);
  const limpo = deArquivo(feito.arquivo);
  assert.ok(!limpo.pedacos.has('lixo'));
  assert.ok(!('lixo' in limpo.carimbos));
});

test('endereços do Drive (appDataFolder)', () => {
  assert.equal(
    urlDeBusca(),
    "https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=name%3D'foco-sync.json'&fields=files(id)",
  );
  assert.equal(urlDeLeitura('abc/1'), 'https://www.googleapis.com/drive/v3/files/abc%2F1?alt=media');
  assert.equal(urlDeGravacao(null), 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart');
  assert.equal(
    urlDeGravacao('abc'),
    'https://www.googleapis.com/upload/drive/v3/files/abc?uploadType=multipart',
  );
});

test('id da busca: o do primeiro arquivo, e resposta torta vale como "não existe"', () => {
  assert.equal(idDaBusca('{"files":[{"id":"x1"},{"id":"x2"}]}'), 'x1');
  for (const ruim of [
    'não é json',
    'null',
    '[]',
    '{}',
    '{"files":"x"}',
    '{"files":[]}',
    '{"files":[{}]}',
    '{"files":[{"id":3}]}',
    '{"files":[{"id":""}]}',
  ]) {
    assert.equal(idDaBusca(ruim), null, ruim);
  }
});

test('corpo multipart: na criação leva o nome e a pasta oculta; na troca, metadados vazios', () => {
  const montar = (metadados) =>
    [
      '--L',
      'Content-Type: application/json; charset=UTF-8',
      '',
      metadados,
      '--L',
      'Content-Type: application/json',
      '',
      '{"a":1}',
      '--L--',
    ].join('\r\n');
  assert.equal(
    corpoDeGravacao(null, '{"a":1}', 'L'),
    montar('{"name":"foco-sync.json","parents":["appDataFolder"]}'),
  );
  assert.equal(corpoDeGravacao('abc', '{"a":1}', 'L'), montar('{}'));
});

test('texto da seção quando não dá para sincronizar: app Android sem o plugin ou navegador', () => {
  assert.equal(textoSemSincronia(true), 'A sincronia chega com a próxima versão instalada do app.');
  assert.match(textoSemSincronia(false), /funciona no Android/);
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
