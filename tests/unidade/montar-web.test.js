import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { crc32, inflateRawSync } from 'node:zlib';
import { montar, prepararServiceWorker, resumir, zipar } from '../../tools/montar-web.mjs';
import { lerAnuncio } from '../../www/js/nucleo/atualizacao.js';

const pastaNova = (t) => {
  const pasta = mkdtempSync(join(tmpdir(), 'foco-web-'));
  t.after(() => rmSync(pasta, { recursive: true, force: true, maxRetries: 3 }));
  return pasta;
};

// Leitor mínimo de zip, pelo diretório central, como o do Android: confere as assinaturas, o
// método, o tamanho e o CRC de cada arquivo e devolve { nome: conteúdo }.
function lerZip(zip) {
  const fim = zip.length - 22;
  assert.equal(zip.readUInt32LE(fim), 0x06054b50, 'fim do diretório central');
  const total = zip.readUInt16LE(fim + 10);
  let posicao = zip.readUInt32LE(fim + 16);
  const arquivos = {};
  for (let i = 0; i < total; i++) {
    assert.equal(zip.readUInt32LE(posicao), 0x02014b50, 'entrada do diretório central');
    const tamanhoDoNome = zip.readUInt16LE(posicao + 28);
    const nome = zip.toString('utf8', posicao + 46, posicao + 46 + tamanhoDoNome);
    const local = zip.readUInt32LE(posicao + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50, `cabeçalho local de ${nome}`);
    assert.equal(zip.readUInt16LE(local + 8), 8, `${nome} em deflate`);
    const comprimido = zip.readUInt32LE(local + 18);
    const inicio = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const dados = inflateRawSync(zip.subarray(inicio, inicio + comprimido));
    assert.equal(dados.length, zip.readUInt32LE(local + 22), `tamanho de ${nome}`);
    assert.equal(crc32(dados), zip.readUInt32LE(local + 14), `CRC de ${nome}`);
    arquivos[nome] = dados;
    posicao += 46 + tamanhoDoNome + zip.readUInt16LE(posicao + 30) + zip.readUInt16LE(posicao + 32);
  }
  return arquivos;
}

test('service worker: as marcas do repositório viram a versão e a lista do build', () => {
  const fonte = "const VERSAO = 'dev';\nconst ARQUIVOS = [];\nself.resto = 1;\n";
  assert.equal(
    prepararServiceWorker(fonte, 'abc123', ['index.html', 'js/app.js']),
    'const VERSAO = "abc123";\nconst ARQUIVOS = ["index.html","js/app.js"];\nself.resto = 1;\n',
  );
  assert.throws(() => prepararServiceWorker('const ARQUIVOS = [];', 'x', []), /sw\.js sem as marcas/);
  assert.throws(() => prepararServiceWorker("const VERSAO = 'dev';", 'x', []), /sw\.js sem as marcas/);
});

test('montar: copia o app, carimba o build e lista no service worker tudo menos ele mesmo', (t) => {
  const destino = pastaNova(t);
  const { versao, arquivos } = montar(destino);

  assert.match(versao, /^[0-9a-f]{12}$/);
  for (const esperado of [
    'index.html',
    'manifest.webmanifest',
    'icone-192.png',
    'icone-512.png',
    'js/app.js',
  ]) {
    assert.ok(arquivos.includes(esperado), `${esperado} fora da lista`);
  }
  assert.ok(!arquivos.includes('sw.js'));
  assert.ok(
    arquivos.every((arquivo) => !arquivo.includes('\\')),
    'caminho com barra invertida',
  );
  assert.deepEqual(arquivos, [...arquivos].sort());

  const sw = readFileSync(join(destino, 'sw.js'), 'utf8');
  assert.ok(sw.includes(`const VERSAO = "${versao}";`));
  assert.ok(sw.includes(`const ARQUIVOS = ${JSON.stringify(arquivos)};`));

  // Lido como texto: importar o módulo de uma pasta temporária, fora do package.json do projeto,
  // faz o Node avisar que não sabe o tipo do módulo.
  const carimbo = readFileSync(join(destino, 'js', 'build-info.js'), 'utf8');
  const build = JSON.parse(carimbo.match(/Object\.freeze\((\{.*\})\);/)[1]);
  assert.match(build.commit, /^[0-9a-f]{7,}\+?$/); // só o build carimbado registra o service worker
});

test('montar: o pacote do APK é o app inteiro num zip, com o anúncio que o app aceita', (t) => {
  const destino = pastaNova(t);
  const { versao, arquivos, anuncio } = montar(destino);

  const pasta = join(destino, 'atualizacao');
  assert.deepEqual(readdirSync(pasta).sort(), [`foco-${versao}.zip`, 'versao.json']);
  const publicado = JSON.parse(readFileSync(join(pasta, 'versao.json'), 'utf8'));
  assert.deepEqual(publicado, anuncio);
  assert.equal(publicado.formato, 1);
  assert.ok(lerAnuncio(publicado), 'o app recusaria o anúncio');

  // O mesmo momento e a mesma parte nativa do carimbo que vai dentro do pacote.
  const carimbo = readFileSync(join(destino, 'js', 'build-info.js'), 'utf8');
  const build = JSON.parse(carimbo.match(/Object\.freeze\((\{.*\})\);/)[1]);
  assert.equal(publicado.quando, build.quando);
  assert.equal(publicado.nativo, build.nativo);
  assert.equal(publicado.versao, versao);

  const zip = readFileSync(join(pasta, publicado.arquivo));
  assert.equal(createHash('sha256').update(zip).digest('hex'), publicado.sha256);
  const conteudo = lerZip(zip);
  assert.deepEqual(Object.keys(conteudo), [...arquivos, 'sw.js'].sort());
  for (const [nome, dados] of Object.entries(conteudo)) {
    assert.ok(dados.equals(readFileSync(join(destino, nome))), `${nome} diferente no zip`);
  }

  // O anúncio vem sempre da rede: fora da lista do service worker.
  assert.ok(arquivos.every((arquivo) => !arquivo.startsWith('atualizacao/')));
});

test('zipar: o mesmo conteúdo dá o mesmo zip, e nome com acento e pasta funcionam', (t) => {
  const pasta = pastaNova(t);
  mkdirSync(join(pasta, 'js'));
  writeFileSync(join(pasta, 'index.html'), '<p>Foco</p>'.repeat(50));
  writeFileSync(join(pasta, 'js', 'ação.js'), '');
  const arquivos = ['index.html', 'js/ação.js'];
  const zip = zipar(pasta, arquivos);
  assert.ok(zip.equals(zipar(pasta, arquivos)));
  const conteudo = lerZip(zip);
  assert.deepEqual(Object.keys(conteudo), arquivos);
  assert.equal(conteudo['index.html'].toString(), '<p>Foco</p>'.repeat(50));
  assert.equal(conteudo['js/ação.js'].length, 0);
});

test('versão: muda quando muda o conteúdo ou o nome de um arquivo, e só então', (t) => {
  const pasta = pastaNova(t);
  writeFileSync(join(pasta, 'a.js'), 'um');
  writeFileSync(join(pasta, 'b.js'), 'dois');
  const original = resumir(pasta, ['a.js', 'b.js']);
  assert.match(original, /^[0-9a-f]{12}$/);
  assert.equal(resumir(pasta, ['a.js', 'b.js']), original);

  writeFileSync(join(pasta, 'b.js'), 'doiz');
  assert.notEqual(resumir(pasta, ['a.js', 'b.js']), original);
  writeFileSync(join(pasta, 'b.js'), 'dois');
  assert.equal(resumir(pasta, ['a.js', 'b.js']), original);

  // O separador impede que nome e conteúdo se confundam: "a.js" + "um" não vira "a.j" + "sum".
  writeFileSync(join(pasta, 'a.j'), 'sum');
  assert.notEqual(resumir(pasta, ['a.j', 'b.js']), original);
});

test('montar: recusa pasta que já tem arquivos, sem apagar nada', (t) => {
  const destino = pastaNova(t);
  writeFileSync(join(destino, 'meu-arquivo.txt'), 'não apagar');
  assert.throws(() => montar(destino), /já tem arquivos/);
  assert.equal(readFileSync(join(destino, 'meu-arquivo.txt'), 'utf8'), 'não apagar');
});
