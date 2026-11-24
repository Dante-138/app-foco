// Grava o carimbo do build (versão, commit, data, momento e parte nativa) na cópia do app web que
// vai para dentro do APK. Roda depois do "npx cap sync android", que é quem cria essa cópia; o
// arquivo do repositório (www/js/build-info.js) não é tocado. Também carimba o app web do GitHub
// Pages (tools/montar-web.mjs), que é o mesmo pacote que o APK baixa para se atualizar. Sem
// dependências.
//
// Uso: node tools/carimbar-build.mjs [--publicacao] [<destino>]
//   --publicacao  o pacote publicado no GitHub Pages (tools/montar-web.mjs): o momento é a hora
//                 do commit. Sem a opção (o APK), é a hora do build, se for depois da do commit.
//   <destino>     arquivo a regravar (padrão: a cópia dentro do projeto Android). Precisa existir.

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const DESTINO_PADRAO = `${RAIZ}android/app/src/main/assets/public/js/build-info.js`;

const git = (...argumentos) => execFileSync('git', argumentos, { cwd: RAIZ, encoding: 'utf8' }).trim();

// Hora local de quem compila, até o minuto: 'AAAA-MM-DDTHH:MM'. É a que a tela mostra.
function agora() {
  const d = new Date();
  const dois = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T${dois(d.getHours())}:${dois(d.getMinutes())}`;
}

// Um instante em UTC, até o segundo: 'AAAAMMDDTHHMMSSZ'. É o que o atualizador compara
// (www/js/nucleo/atualizacao.js): o mesmo relógio no PC e no CI, e a ordem do texto é a do tempo.
export function momento(data) {
  return data
    .toISOString()
    .replace(/\.\d{3}/, '')
    .replace(/[-:]/g, '');
}

// O momento do código carimbado. Na publicação, é a hora do commit: refazer o build de um commit
// antigo (reexecutar um workflow velho do Pages) dá o momento antigo, e o app não o toma por versão
// nova. No APK, é a hora do build quando ela vem depois: o APK de teste recém-instalado vale até a
// próxima publicação, mesmo feito de um branch atrás da main ou com mudança fora de commit.
export function momentoDoCodigo(horaDoCommit, horaDoBuild, publicacao) {
  return momento(publicacao || horaDoBuild < horaDoCommit ? horaDoCommit : horaDoBuild);
}

// Resumo da parte nativa: o que só muda com APK novo. Entram o projeto Android e a configuração do
// Capacitor (a árvore do commit, em `git ls-tree -r`) e a versão instalada de cada dependência do
// app, que são os plugins (do package-lock). As de desenvolvimento ficam fora: trocar o ESLint
// não pede APK. Da árvore do commit, e não do disco: o "cap sync" regrava arquivos do Android e o
// fim de linha do disco muda com o sistema.
export function resumirNativo(arvore, pacote, trava) {
  const { dependencies = {} } = JSON.parse(pacote);
  const { packages = {} } = JSON.parse(trava);
  const instaladas = Object.keys(dependencies)
    .sort()
    .map((nome) => `${nome}@${packages[`node_modules/${nome}`]?.version ?? '?'}`);
  return createHash('sha256')
    .update(arvore)
    .update('\0')
    .update(instaladas.join('\n'))
    .digest('hex')
    .slice(0, 12);
}

function principal() {
  const argumentos = process.argv.slice(2);
  const publicacao = argumentos.includes('--publicacao');
  const destino = argumentos.find((argumento) => argumento !== '--publicacao') ?? DESTINO_PADRAO;
  if (!existsSync(destino)) {
    console.error(`Não achei ${destino}. Rode "npx cap sync android" antes.`);
    return 1;
  }
  const { version: versao } = JSON.parse(readFileSync(`${RAIZ}package.json`, 'utf8'));
  // "+" no fim: havia mudança não gravada em commit na hora do build.
  const commit = git('rev-parse', '--short', 'HEAD') + (git('status', '--porcelain') ? '+' : '');
  const nativo = resumirNativo(
    git('ls-tree', '-r', 'HEAD', '--', 'android', 'capacitor.config.json'),
    git('show', 'HEAD:package.json'),
    git('show', 'HEAD:package-lock.json'),
  );
  const horaDoCommit = new Date(Number(git('show', '-s', '--format=%ct', 'HEAD')) * 1000);
  const quando = momentoDoCodigo(horaDoCommit, new Date(), publicacao);
  const build = { versao, commit, data: agora(), quando, nativo };
  writeFileSync(
    destino,
    `// Gerado por tools/carimbar-build.mjs no build. Não editar.\nexport const BUILD = Object.freeze(${JSON.stringify(build)});\n`,
    'utf8',
  );
  console.log(`Carimbo do build: ${versao} ${commit} ${build.data} (nativo ${nativo})`);
  return 0;
}

// Executado direto pela linha de comando (e não importado por um teste).
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exitCode = principal();
