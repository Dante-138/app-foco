import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carimbar, pedacos } from '../../www/js/nucleo/mesclar.js';
import { estadoInicial } from '../../www/js/nucleo/estado.js';
import {
  ERRO,
  FORMATO,
  PAUSA_APOS_MUDANCA_MS,
  PISO_AO_VOLTAR_MS,
  RESULTADO,
  VERSAO_DO_ARQUIVO,
  conferir,
  deArquivo,
  descreverSituacao,
  deveSincronizarAoVoltar,
  entrarNaSincro,
  horaDoCarimbo,
  iniciarSincro,
  juntar,
  lerSincro,
  paraArquivo,
  registrarMudancas,
  sairDaSincro,
  sincroDesligada,
  textoSemSincronia,
} from '../../www/js/nucleo/sincronia-firebase.js';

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

test('os tipos de erro e de resultado têm valores próprios e estáveis', () => {
  assert.deepEqual(ERRO, {
    REDE: 'rede',
    CREDENCIAIS: 'credenciais',
    DESATIVADA: 'desativada',
    TENTATIVAS: 'tentativas',
    EXPIRADA: 'expirada',
    RECUSADO: 'recusado',
    STATUS: 'status',
    GRANDE: 'grande',
    SEM_COMPRESSAO: 'sem-compressao',
    ARQUIVO: 'arquivo',
    VERSAO: 'versao',
    TOKEN: 'token',
    PARADA: 'parada',
  });
  assert.deepEqual(RESULTADO, { OK: 'ok', RECUSADO: 'recusado' });
  assert.equal(Object.isFrozen(ERRO) && Object.isFrozen(RESULTADO), true);
});

test('formato e pausa são os do contrato com o Foco Web', () => {
  assert.equal(FORMATO, 'foco-sync');
  assert.equal(VERSAO_DO_ARQUIVO, 1);
  assert.equal(PAUSA_APOS_MUDANCA_MS, 5000);
  assert.equal(PISO_AO_VOLTAR_MS, 30_000);
});

test('estado guardado: só vale "ligada" com texto válido; os carimbos ficam mesmo desligada', () => {
  assert.deepEqual(sincroDesligada(), { ligada: false, carimbos: {}, ultima: null, desde: null });
  for (const texto of [null, '', 'não é json', '[]', '"x"', '{}', '{"ligada":false}', '{"ligada":"sim"}']) {
    assert.deepEqual(lerSincro(texto), sincroDesligada(), String(texto));
  }
  assert.deepEqual(lerSincro('{"ligada":false,"carimbos":{"a":5},"ultima":9}'), {
    ligada: false,
    carimbos: { a: 5 },
    ultima: null,
    desde: null,
  });
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":{"a":5},"ultima":1700000000000,"desde":300}'), {
    ligada: true,
    carimbos: { a: 5 },
    ultima: 1700000000000,
    desde: 300,
  });
  // "desde" 0 (instalação nova) é um valor; ausente, negativo, fração ou texto é "ainda não houve".
  assert.equal(lerSincro('{"desde":0}').desde, 0);
  // A hora da última rodada é positiva: 0 não vale.
  assert.equal(lerSincro('{"ligada":true,"ultima":0}').ultima, null);
  assert.equal(lerSincro('{"ligada":true,"ultima":1}').ultima, 1);
  for (const ruim of ['', ',"desde":-1', ',"desde":1.5', ',"desde":"9"', ',"desde":null']) {
    assert.equal(lerSincro(`{"ligada":false${ruim}}`).desde, null, ruim);
  }
  const ligadaSemNada = { ligada: true, carimbos: {}, ultima: null, desde: null };
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":[1],"ultima":-3}'), ligadaSemNada);
  assert.deepEqual(lerSincro('{"ligada":true,"carimbos":"x","ultima":1.5}'), ligadaSemNada);
});

const T1 = c('item', 'tarefas', 't1');
const T2 = c('item', 'tarefas', 't2');
const T3 = c('item', 'tarefas', 't3');
const ORDEM = c('ordem', 'tarefas');
const remotoCom = (tarefas, carimbos) => paraArquivo({ pedacos: pedacos(estadoCom(tarefas)), carimbos });
const titulosDe = (estado) => Object.fromEntries(estado.tarefas.map((t) => [t.id, t.titulo]));

test('primeira execução: guarda "desde" e não carimba pedaço nenhum; a segunda não muda nada', () => {
  const estado = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  assert.ok(pedacos(estado).size > 2, 'há dados que existiam antes');
  const primeira = iniciarSincro(sincroDesligada(), 500, false);
  assert.equal(primeira.desde, 500);
  assert.equal(primeira.ligada, false);
  assert.deepEqual(primeira.carimbos, {});

  // Depois de guardar e ler de novo (o app fechou e abriu), mais tarde: nada muda.
  const lida = lerSincro(JSON.stringify(primeira));
  assert.equal(lida.desde, 500);
  const segunda = iniciarSincro(lida, 900, false);
  assert.equal(segunda, lida);
  assert.equal(segunda.desde, 500);
  // Nem a instalação nova da segunda vez muda.
  assert.equal(iniciarSincro(lida, 900, true), lida);
  // Instalação nova: "desde" 0 e nenhum carimbo.
  assert.deepEqual(iniciarSincro(sincroDesligada(), 900, true), { ...sincroDesligada(), desde: 0 });
});

test('primeira execução: carimbo que já existe (edição de verdade) não é tocado', () => {
  const inicio = iniciarSincro({ ...sincroDesligada(), carimbos: { [T1]: 120 } }, 500, false);
  assert.deepEqual(inicio.carimbos, { [T1]: 120 });
  assert.equal(inicio.desde, 500);
});

test('entrar dá "desde" aos pedaços sem carimbo, não muda o carimbo de edição e liga a sincronia', () => {
  const estado = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const antes = { ...iniciarSincro(sincroDesligada(), 500, false), ultima: null };
  const editado = { ...antes, carimbos: { [T1]: 700 } };
  const dentro = entrarNaSincro(editado, estado);
  assert.equal(dentro.ligada, true);
  assert.equal(dentro.ultima, null);
  assert.equal(dentro.desde, 500);
  assert.equal(dentro.carimbos[T1], 700);
  for (const caminho of pedacos(estado).keys()) {
    assert.equal(dentro.carimbos[caminho], caminho === T1 ? 700 : 500, caminho);
  }
  // Já ligada: nada muda.
  assert.equal(entrarNaSincro(dentro, estado), dentro);
});

test('entrar: pedaço que aparecer sem carimbo recebe "desde", nunca a hora de entrar', () => {
  const estado = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const guardado = { ...sincroDesligada(), carimbos: { [T1]: 700 }, desde: 500 };
  const dentro = entrarNaSincro(guardado, estado);
  assert.equal(dentro.carimbos[T1], 700);
  assert.equal(dentro.carimbos[T2], 500);
  assert.equal(dentro.carimbos[ORDEM], 500);
  // Lápide (carimbo sem pedaço) não é tocada.
  const comLapide = entrarNaSincro({ ...guardado, carimbos: { [T3]: 50 } }, estado);
  assert.equal(comLapide.carimbos[T3], 50);
  // Sem "desde" (não deveria acontecer): vale 0, o mesmo que não ter carimbo.
  assert.equal(entrarNaSincro(sincroDesligada(), estado).carimbos[T1], 0);
});

test('edição conferida antes de entrar fica com a hora da conferência; o resto fica com "desde"', () => {
  const inicial = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const guardado = iniciarSincro(sincroDesligada(), 100, false);
  const editado = estadoCom([tarefa('t1', 'A editada'), tarefa('t2', 'B')]);
  const conferido = conferir(guardado, pedacos(inicial), editado, 250);
  assert.deepEqual(conferido.guardado.carimbos, { [T1]: 250 });
  const dentro = entrarNaSincro(conferido.guardado, editado);
  assert.equal(dentro.carimbos[T1], 250, 'a hora da conferência, e não "desde"');
  assert.equal(dentro.carimbos[T2], 100);
  assert.equal(dentro.carimbos[ORDEM], 100);
  // Sem a conferência, a mesma edição sairia com "desde": é o que a ordem de entrar evita.
  assert.equal(entrarNaSincro(guardado, editado).carimbos[T1], 100);
});

test('conferir: só o que mudou desde a conferência anterior é carimbado, e só ligada pede rodada', () => {
  const inicial = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const guardado = iniciarSincro(sincroDesligada(), 100, false);
  const base = pedacos(inicial);
  // Três edições seguidas, uma conferência só: os três pedaços ganham a hora da conferência.
  const editado = estadoCom([tarefa('t1', 'A2'), tarefa('t2', 'B2'), tarefa('t3', 'C2')]);
  const feito = conferir(guardado, base, editado, 400);
  assert.deepEqual(feito.guardado.carimbos, { [T1]: 400, [T2]: 400, [T3]: 400, [ORDEM]: 400 });
  assert.equal(feito.gravar, true);
  assert.equal(feito.rodar, false, 'desligada: carimba, mas não começa rodada');
  assert.deepEqual(feito.pedacos, pedacos(editado));
  // Conferir de novo, sem mudança, não carimba nem pede nada.
  const outra = conferir(feito.guardado, feito.pedacos, editado, 900);
  assert.equal(outra.guardado, feito.guardado);
  assert.equal(outra.gravar, false);
  assert.equal(outra.rodar, false);
  // Ligada e com mudança: pede rodada.
  const ligada = { ...feito.guardado, ligada: true };
  assert.equal(conferir(ligada, base, editado, 900).rodar, true);
});

test('juntar com os pedaços já calculados dá o mesmo resultado que calculá-los', () => {
  const estado = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const remoto = remotoCom([tarefa('t1', 'A do site'), tarefa('t3', 'C')], { [T1]: 300, [T3]: 300 });
  const carimbos = { [T1]: 200, [T2]: 200 };
  const sem = juntar({ estado, carimbos, textoRemoto: remoto, contexto });
  const com = juntar({ estado, carimbos, textoRemoto: remoto, contexto, pedacos: pedacos(estado) });
  assert.deepEqual(com, sem);
  // Os pedaços entregues é que valem para o lado de cá (a conferência acabou de calculá-los).
  const outros = new Map([[T1, JSON.stringify(tarefa('t1', 'Só nos pedaços'))]]);
  const usados = juntar({ estado, carimbos: { [T1]: 900 }, textoRemoto: null, contexto, pedacos: outros });
  assert.equal(deArquivo(usados.arquivo).pedacos.get(T1), outros.get(T1));
});

test('sair desliga e esquece a última rodada, mas mantém os carimbos e o "desde"', () => {
  const sai = sairDaSincro({ ligada: true, carimbos: { [T1]: 700 }, ultima: 900, desde: 500 });
  assert.deepEqual(sai, { ligada: false, carimbos: { [T1]: 700 }, ultima: null, desde: 500 });
});

test('regra do carimbo (a): edição daqui antes de entrar vence cópia remota mais antiga e perde para a mais nova', () => {
  const inicial = estadoCom([tarefa('t1', 'A'), tarefa('t2', 'B')]);
  const guardado = iniciarSincro(sincroDesligada(), 100, false);
  // As duas tarefas são editadas aqui às 200, com a sincronia desligada.
  const editado = estadoCom([tarefa('t1', 'A daqui'), tarefa('t2', 'B daqui')]);
  const salvo = conferir(guardado, pedacos(inicial), editado, 200);
  const dentro = entrarNaSincro(salvo.guardado, editado);
  const remoto = remotoCom([tarefa('t1', 'A do site'), tarefa('t2', 'B do site')], { [T1]: 150, [T2]: 250 });
  const feito = juntar({ estado: editado, carimbos: dentro.carimbos, textoRemoto: remoto, contexto });
  assert.deepEqual(titulosDe(feito.estado), { t1: 'A daqui', t2: 'B do site' });
  assert.equal(deArquivo(feito.arquivo).pedacos.get(T1), JSON.stringify(tarefa('t1', 'A daqui')));
});

test('regra do carimbo (b): edição do site feita depois de "desde", em pedaço que o celular não tocou, vence ao entrar', () => {
  const estado = estadoCom([tarefa('t1', 'Daqui 1'), tarefa('t2', 'Daqui 2')]);
  const guardado = iniciarSincro(sincroDesligada(), 100, false);
  // O site editou a t1 às 200 (depois de "desde"); a t2 o site também tem, mas de antes do app.
  const remoto = remotoCom([tarefa('t1', 'Site 1'), tarefa('t2', 'Site 2')], { [T1]: 200, [T2]: 40 });
  const dentro = entrarNaSincro(guardado, estado);
  const feito = juntar({ estado, carimbos: dentro.carimbos, textoRemoto: remoto, contexto });
  assert.deepEqual(titulosDe(feito.estado), { t1: 'Site 1', t2: 'Daqui 2' });
  assert.equal(feito.carimbos[T1], 200);
  assert.equal(feito.carimbos[T2], 100);
});

test('regra do carimbo (c): cópia remota mais antiga que "desde" perde para o celular', () => {
  const estado = estadoCom([tarefa('t1', 'Daqui')]);
  const guardado = iniciarSincro(sincroDesligada(), 300, false);
  const remoto = remotoCom([tarefa('t1', 'Site velho')], { [T1]: 299, [ORDEM]: 299 });
  const dentro = entrarNaSincro(guardado, estado);
  const feito = juntar({ estado, carimbos: dentro.carimbos, textoRemoto: remoto, contexto });
  assert.equal(feito.estado, null, 'nada muda aqui');
  assert.equal(deArquivo(feito.arquivo).pedacos.get(T1), JSON.stringify(tarefa('t1', 'Daqui')));
});

test('regra do carimbo (d): o que só existe de um lado continua existindo dos dois', () => {
  const estado = estadoCom([tarefa('t1', 'Só daqui')]);
  const guardado = iniciarSincro(sincroDesligada(), 300, false);
  const remoto = remotoCom([tarefa('t3', 'Só do site')], { [T3]: 400 });
  const dentro = entrarNaSincro(guardado, estado);
  const feito = juntar({ estado, carimbos: dentro.carimbos, textoRemoto: remoto, contexto });
  assert.deepEqual(feito.estado.tarefas.map((t) => t.id).sort(), ['t1', 't3']);
  assert.ok(deArquivo(feito.arquivo).pedacos.has(T1));
  assert.ok(deArquivo(feito.arquivo).pedacos.has(T3));
});

test('regra do carimbo (e): exclusão feita aqui não ressuscita com a cópia mais velha do site', () => {
  const inicial = estadoCom([tarefa('t1', 'Apagada'), tarefa('t2', 'Ficou')]);
  const guardado = iniciarSincro(sincroDesligada(), 100, false);
  const depois = estadoCom([tarefa('t2', 'Ficou')]);
  const salvo = conferir(guardado, pedacos(inicial), depois, 200); // a t1 vira lápide com 200
  const remoto = remotoCom([tarefa('t1', 'Apagada')], { [T1]: 150 });
  const dentro = entrarNaSincro(salvo.guardado, depois);
  const feito = juntar({ estado: depois, carimbos: dentro.carimbos, textoRemoto: remoto, contexto });
  assert.ok(!feito.estado || !feito.estado.tarefas.some((t) => t.id === 't1'));
  assert.ok(!deArquivo(feito.arquivo).pedacos.has(T1), 'a lápide vai para o Firebase');
  assert.equal(deArquivo(feito.arquivo).carimbos[T1], 200);
});

test('instalação nova: nada carimbado, "desde" 0, tudo do Firebase vence o estado de fábrica e a 1ª edição ganha carimbo de verdade', () => {
  const fabrica = estadoInicial({ dia: '2026-12-11', gerarId: () => 'lista-nova' });
  const guardado = iniciarSincro(sincroDesligada(), 500, true);
  assert.equal(guardado.desde, 0);
  assert.deepEqual(guardado.carimbos, {});

  // O Firebase tem dados de verdade: uma tarefa, a preferência "lembretes" desligada e a ordem.
  const noFirebase = estadoCom([tarefa('t1', 'Do Firebase')]);
  noFirebase.lembretes = false;
  const carimbosDoFirebase = carimbarTudo(noFirebase, 400);
  const remoto = paraArquivo({ pedacos: pedacos(noFirebase), carimbos: carimbosDoFirebase });

  const dentro = entrarNaSincro(guardado, fabrica);
  assert.equal(fabrica.lembretes, true);
  const feito = juntar({ estado: fabrica, carimbos: dentro.carimbos, textoRemoto: remoto, contexto });
  assert.equal(feito.estado.lembretes, false, 'a preferência de fábrica não passa por cima do Firebase');
  assert.deepEqual(titulosDe(feito.estado), { t1: 'Do Firebase' });

  // A primeira edição depois disso tem a hora de verdade e vence a cópia do Firebase.
  const editado = { ...feito.estado, tarefas: [{ ...feito.estado.tarefas[0], titulo: 'Editada aqui' }] };
  const salvo = conferir({ ...dentro, carimbos: feito.carimbos }, pedacos(feito.estado), editado, 900);
  assert.equal(salvo.guardado.carimbos[T1], 900);
  const outra = juntar({
    estado: editado,
    carimbos: salvo.guardado.carimbos,
    textoRemoto: feito.arquivo,
    contexto,
  });
  assert.equal(deArquivo(outra.arquivo).pedacos.get(T1), JSON.stringify(editado.tarefas[0]));
});

function carimbarTudo(estado, quando) {
  const p = pedacos(estado);
  return carimbar({}, new Map(), p, quando);
}

test('sequência salvar desligada, entrar, juntar e sair: os carimbos nascem e sobrevivem', () => {
  const inicial = estadoCom([tarefa('t1', 'A')]);
  let guardado = iniciarSincro(sincroDesligada(), 100, false);

  // Salvar com a sincronia desligada carimba, pede para guardar e não marca rodada.
  const editado = estadoCom([tarefa('t1', 'A editada')]);
  const salvo = conferir(guardado, pedacos(inicial), editado, 200);
  assert.equal(salvo.guardado.carimbos[T1], 200);
  assert.equal(salvo.gravar, true);
  assert.equal(salvo.rodar, false);
  guardado = salvo.guardado;

  // Entrar não muda carimbo; juntar com um Firebase vazio grava tudo e guarda os carimbos juntos.
  guardado = entrarNaSincro(guardado, editado);
  assert.equal(guardado.carimbos[T1], 200);
  const feito = juntar({ estado: editado, carimbos: guardado.carimbos, textoRemoto: null, contexto });
  guardado = { ...guardado, carimbos: feito.carimbos };
  assert.equal(guardado.carimbos[T1], 200);

  // Salvar com a sincronia ligada marca uma rodada.
  const ligado = conferir(guardado, salvo.pedacos, estadoCom([tarefa('t1', 'A de novo')]), 300);
  assert.equal(ligado.rodar, true);
  assert.equal(ligado.guardado.carimbos[T1], 300);
  guardado = ligado.guardado;

  // Sair mantém os carimbos e o "desde"; salvar depois de sair continua carimbando.
  guardado = sairDaSincro(guardado);
  assert.equal(guardado.ligada, false);
  assert.equal(guardado.carimbos[T1], 300);
  assert.equal(guardado.desde, 100);
  const depois = conferir(guardado, ligado.pedacos, estadoCom([tarefa('t1', 'A fora')]), 400);
  assert.equal(depois.guardado.carimbos[T1], 400);
  assert.equal(depois.rodar, false);
});

test('salvar sem mudança nos dados não carimba, não grava e não marca rodada', () => {
  const estado = estadoCom([tarefa('t1', 'A')]);
  const guardado = { ...entrarNaSincro(iniciarSincro(sincroDesligada(), 100, false), estado) };
  const feito = conferir(guardado, pedacos(estado), estadoCom([tarefa('t1', 'A')]), 200);
  assert.equal(feito.guardado, guardado);
  assert.equal(feito.gravar, false);
  assert.equal(feito.rodar, false);
});

test('hora do carimbo: a da última gravação por conferir; sem gravação, a da conferência', () => {
  assert.equal(horaDoCarimbo(200, 5200), 200);
  assert.equal(horaDoCarimbo(null, 5200), 5200);
});

test('edição gravada às 200 e conferida às 5200 perde para a edição do site feita às 2000', () => {
  const inicial = estadoCom([tarefa('t1', 'A')]);
  let guardado = { ...iniciarSincro(sincroDesligada(), 100, false), ligada: true };
  const editado = estadoCom([tarefa('t1', 'A daqui')]);
  const conferido = conferir(guardado, pedacos(inicial), editado, horaDoCarimbo(200, 5200));
  assert.equal(conferido.guardado.carimbos[T1], 200);
  guardado = conferido.guardado;

  const textoRemoto = paraArquivo({
    pedacos: pedacos(estadoCom([tarefa('t1', 'A do site')])),
    carimbos: { [T1]: 2000 },
  });
  const feito = juntar({ estado: editado, carimbos: guardado.carimbos, textoRemoto, contexto });
  assert.equal(feito.estado.tarefas[0].titulo, 'A do site');
  assert.equal(feito.carimbos[T1], 2000);
});

test('ao voltar ao app: só sincroniza se a última tentativa foi há 30 s ou mais, ou se o relógio voltou', () => {
  assert.equal(deveSincronizarAoVoltar(null, 1000), true, 'nunca tentou');
  assert.equal(deveSincronizarAoVoltar(100_000, 100_000), false, 'agora mesmo');
  assert.equal(deveSincronizarAoVoltar(100_000, 129_999), false, 'há 29,999 s');
  assert.equal(deveSincronizarAoVoltar(100_000, 130_000), true, 'há 30 s');
  assert.equal(deveSincronizarAoVoltar(100_000, 99_999), true, 'o relógio voltou no tempo');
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

test('juntar: sem arquivo no Firebase, o Firebase recebe tudo e nada muda aqui', () => {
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
  assert.ok(feito.arquivo, 'o Firebase também recebe a edição local');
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

test('texto da seção enquanto falta a configuração do Firebase', () => {
  assert.equal(textoSemSincronia(), 'Sincronia em preparo: falta a configuração do Firebase.');
});

test('situação em texto', () => {
  const hora = new Date(2026, 11, 11, 8, 5).getTime();
  const base = { ligada: true, rodando: false, ultima: hora, erro: null, detalhe: null };
  assert.equal(descreverSituacao({ ...base, ligada: false }), 'Desligada. Nada sai deste aparelho.');
  assert.equal(descreverSituacao({ ...base, rodando: true }), 'Sincronizando...');
  assert.equal(descreverSituacao(base), 'Sincronizado às 08:05');
  assert.equal(descreverSituacao({ ...base, ultima: null }), 'Ainda não sincronizou.');
  const textos = {
    [ERRO.REDE]: 'Sem internet',
    [ERRO.CREDENCIAIS]: 'E-mail ou senha incorretos.',
    [ERRO.DESATIVADA]: 'Esta conta está desativada.',
    [ERRO.TENTATIVAS]: 'Muitas tentativas. Tente mais tarde.',
    [ERRO.EXPIRADA]: 'A sessão expirou. Entre de novo.',
    [ERRO.RECUSADO]: 'O Firebase recusou o acesso. Confira as regras do banco.',
    [ERRO.GRANDE]: 'Dados grandes demais para sincronizar (limite de 1 MB).',
    [ERRO.SEM_COMPRESSAO]: 'Este navegador não consegue comprimir os dados para sincronizar.',
    [ERRO.ARQUIVO]: 'O arquivo no Firebase não pôde ser lido. Nada foi alterado.',
    [ERRO.VERSAO]: 'O arquivo no Firebase é de uma versão mais nova do Foco. Atualize o app.',
  };
  for (const [erro, texto] of Object.entries(textos)) {
    assert.equal(descreverSituacao({ ...base, erro }), texto, erro);
    if (erro !== ERRO.REDE) assert.equal(descreverSituacao({ ...base, ligada: false, erro }), texto, erro);
  }
  // Fora da conta, a falha de rede é a do login.
  assert.equal(
    descreverSituacao({ ...base, ligada: false, erro: ERRO.REDE }),
    'Sem conexão com o Firebase agora.',
  );
  // O número da resposta vale dentro e fora da conta.
  assert.equal(descreverSituacao({ ...base, erro: ERRO.STATUS, detalhe: 503 }), 'O Firebase respondeu 503.');
  assert.equal(
    descreverSituacao({ ...base, ligada: false, erro: ERRO.STATUS, detalhe: 500 }),
    'O Firebase respondeu 500.',
  );
});
