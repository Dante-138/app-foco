// Monta o app web para publicar no GitHub Pages: copia www/ para <destino>, grava o carimbo do
// build (versão, commit e data) e preenche no service worker a lista de arquivos e a versão, que é
// o resumo do conteúdo: qualquer arquivo diferente gera uma versão nova, e o navegador troca tudo
// de uma vez. Monta também o pacote que o APK baixa para se atualizar pela internet: o mesmo app
// num zip, em atualizacao/, com o anúncio versao.json ao lado (www/js/nucleo/atualizacao.js diz
// como o app o lê). Sem dependências.
//
// Uso: node tools/montar-web.mjs <destino>
//   <destino>  pasta nova ou vazia (no CI, _site). Nunca é apagada: pasta com conteúdo é recusada.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const WWW = join(RAIZ, 'www');
const MARCA_VERSAO = "const VERSAO = 'dev';";
const MARCA_ARQUIVOS = 'const ARQUIVOS = [];';
const PASTA_DO_PACOTE = 'atualizacao';
const FORMATO_DO_ANUNCIO = 1; // o mesmo de www/js/nucleo/atualizacao.js

// Troca as duas marcas do sw.js do repositório pela versão e pela lista do build.
export function prepararServiceWorker(fonte, versao, arquivos) {
  if (!fonte.includes(MARCA_VERSAO) || !fonte.includes(MARCA_ARQUIVOS)) {
    throw new Error(`sw.js sem as marcas "${MARCA_VERSAO}" e "${MARCA_ARQUIVOS}"`);
  }
  return fonte
    .replace(MARCA_VERSAO, `const VERSAO = ${JSON.stringify(versao)};`)
    .replace(MARCA_ARQUIVOS, `const ARQUIVOS = ${JSON.stringify(arquivos)};`);
}

// Todos os arquivos da pasta, com caminho relativo e barra normal, em ordem fixa.
export function listarArquivos(pasta) {
  return readdirSync(pasta, { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile())
    .map((item) => relative(pasta, join(item.parentPath, item.name)).split(sep).join('/'))
    .sort();
}

// A versão do build: resumo do nome e do conteúdo de cada arquivo. Muda com qualquer arquivo
// diferente, inclusive o carimbo (commit e data): cada publicação é uma versão nova.
export function resumir(pasta, arquivos) {
  const resumo = createHash('sha256');
  for (const arquivo of arquivos) {
    resumo.update(arquivo).update('\0');
    resumo.update(readFileSync(join(pasta, arquivo)));
  }
  return resumo.digest('hex').slice(0, 12);
}

// Zip só com o que o Node traz: cada arquivo comprimido (deflate), com o tamanho no cabeçalho
// (sem descritor no fim, que nem todo leitor entende), data fixa (o mesmo conteúdo dá o mesmo zip)
// e o diretório central no fim, como o formato pede.
export function zipar(pasta, arquivos) {
  const DATA_FIXA = 0x21; // 01/01/1980, a menor data do formato
  const UTF8 = 0x0800; // nomes em UTF-8
  const DEFLATE = 8;
  const locais = [];
  const centrais = [];
  let posicao = 0;
  for (const arquivo of arquivos) {
    const dados = readFileSync(join(pasta, arquivo));
    const comprimido = deflateRawSync(dados, { level: 9 });
    const nome = Buffer.from(arquivo, 'utf8');
    const crc = crc32(dados);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); // versão do formato para extrair
    local.writeUInt16LE(UTF8, 6);
    local.writeUInt16LE(DEFLATE, 8);
    local.writeUInt16LE(DATA_FIXA, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(comprimido.length, 18);
    local.writeUInt32LE(dados.length, 22);
    local.writeUInt16LE(nome.length, 26);
    locais.push(local, nome, comprimido);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4); // versão de quem gravou
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(UTF8, 8);
    central.writeUInt16LE(DEFLATE, 10);
    central.writeUInt16LE(DATA_FIXA, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(comprimido.length, 20);
    central.writeUInt32LE(dados.length, 24);
    central.writeUInt16LE(nome.length, 28);
    central.writeUInt32LE(posicao, 42);
    centrais.push(central, nome);

    posicao += local.length + nome.length + comprimido.length;
  }
  const diretorio = Buffer.concat(centrais);
  const fim = Buffer.alloc(22);
  fim.writeUInt32LE(0x06054b50, 0);
  fim.writeUInt16LE(arquivos.length, 8);
  fim.writeUInt16LE(arquivos.length, 10);
  fim.writeUInt32LE(diretorio.length, 12);
  fim.writeUInt32LE(posicao, 16);
  return Buffer.concat([...locais, diretorio, fim]);
}

// O carimbo gravado no build-info.js da cópia, lido como texto (importar o módulo de fora do
// projeto faz o Node avisar que não sabe o tipo dele).
export function lerCarimbo(arquivo) {
  return JSON.parse(readFileSync(arquivo, 'utf8').match(/Object\.freeze\((\{.*\})\);/)[1]);
}

// Grava em <destino>/atualizacao o zip do app (todos os arquivos, o service worker junto) e o
// anúncio. O zip leva a versão no nome: o anúncio novo nunca aponta para um zip velho em cache.
export function montarPacote(destino, arquivos, versao) {
  const { quando, nativo } = lerCarimbo(join(destino, 'js', 'build-info.js'));
  const zip = zipar(destino, arquivos);
  const arquivo = `foco-${versao}.zip`;
  const anuncio = {
    formato: FORMATO_DO_ANUNCIO,
    quando,
    nativo,
    versao,
    arquivo,
    sha256: createHash('sha256').update(zip).digest('hex'),
  };
  const pasta = join(destino, PASTA_DO_PACOTE);
  mkdirSync(pasta);
  writeFileSync(join(pasta, arquivo), zip);
  writeFileSync(join(pasta, 'versao.json'), `${JSON.stringify(anuncio, null, 2)}\n`, 'utf8');
  return anuncio;
}

export function montar(destino) {
  if (existsSync(destino) && readdirSync(destino).length > 0) {
    throw new Error(`${destino} já tem arquivos: use uma pasta nova ou vazia.`);
  }
  cpSync(WWW, destino, { recursive: true });
  const carimbador = join(RAIZ, 'tools', 'carimbar-build.mjs');
  execFileSync(process.execPath, [carimbador, '--hora-do-commit', join(destino, 'js', 'build-info.js')], {
    stdio: 'inherit',
  });

  const arquivos = listarArquivos(destino).filter((arquivo) => arquivo !== 'sw.js');
  const versao = resumir(destino, arquivos);

  const sw = join(destino, 'sw.js');
  writeFileSync(sw, prepararServiceWorker(readFileSync(sw, 'utf8'), versao, arquivos), 'utf8');

  // Fora da lista do service worker: o anúncio tem que vir sempre da rede.
  const anuncio = montarPacote(destino, [...arquivos, 'sw.js'].sort(), versao);
  return { versao, arquivos, anuncio };
}

// Executado direto pela linha de comando (e não importado por um teste).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const destino = process.argv[2];
  if (!destino) {
    console.error('Uso: node tools/montar-web.mjs <destino>');
    process.exit(1);
  }
  const { versao, arquivos, anuncio } = montar(resolve(destino));
  console.log(`App web montado em ${destino}: versão ${versao}, ${arquivos.length} arquivos.`);
  console.log(`Pacote do APK: ${PASTA_DO_PACOTE}/${anuncio.arquivo} (nativo ${anuncio.nativo}).`);
}
