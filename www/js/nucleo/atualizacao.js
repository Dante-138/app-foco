// Atualização do app pela internet, no APK. A cada merge na main o CI publica no GitHub Pages o
// pacote do app web (um zip) e um anúncio (atualizacao/versao.json, de tools/montar-web.mjs) com o
// momento do build, a parte nativa para a qual ele foi montado e o SHA-256 do zip. Aqui só se
// decide; quem baixa e troca é www/js/atualizador.js, pelo plugin @capgo/capacitor-updater.
//
// A regra: entra sempre o código mais novo entre o que veio no APK e os pacotes baixados, desde
// que montado para a mesma parte nativa (plugins, configuração e projeto Android). Código web que
// chama um plugin novo num APK antigo quebraria: mudança nativa pede APK novo. E um APK de teste,
// montado depois da última publicação, não é trocado pelo pacote da main até a próxima.

export const FORMATO_DO_ANUNCIO = 1;

const QUANDO = /^\d{8}T\d{6}Z$/; // UTC, do carimbo: AAAAMMDDTHHMMSSZ (a ordem do texto é a do tempo)
const RESUMO = /^[0-9a-f]{12}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const NOME_DO_PACOTE = /^(\d{8}T\d{6}Z)-([0-9a-f]{12})$/;
const NO_APK = 'builtin'; // como o plugin chama o código que veio no APK

const casa = (padrao, valor) => typeof valor === 'string' && padrao.test(valor);

// Carimbo que permite atualizar: o de um build de verdade, com o momento e a parte nativa. O do
// repositório (servidor de desenvolvimento) não tem nenhum dos dois.
export const carimbado = (build) => casa(QUANDO, build?.quando) && casa(RESUMO, build?.nativo);

// O carimbo gravado no build-info.js (tools/carimbar-build.mjs), lido como texto: é assim que o
// APK o entrega quando a página em uso é um pacote baixado. null se não for um carimbo de build.
export function lerCarimbo(texto) {
  const json = typeof texto === 'string' ? texto.match(/Object\.freeze\((\{.*\})\);/)?.[1] : undefined;
  if (!json) return null;
  try {
    const build = JSON.parse(json);
    return carimbado(build) ? build : null;
  } catch {
    return null;
  }
}

// O anúncio publicado, conferido campo a campo; null se não for um que este código entende.
export function lerAnuncio(dado) {
  if (dado === null || typeof dado !== 'object') return null;
  const { formato, quando, nativo, versao, arquivo, sha256 } = dado;
  const valido =
    formato === FORMATO_DO_ANUNCIO &&
    casa(QUANDO, quando) &&
    casa(RESUMO, nativo) &&
    casa(RESUMO, versao) &&
    arquivo === `foco-${versao}.zip` &&
    casa(SHA256, sha256);
  return valido ? { quando, nativo, versao, arquivo, sha256 } : null;
}

// Nome do pacote baixado (a "version" do plugin): o momento e a parte nativa, para a escolha da
// abertura não depender da rede.
export const nomeDoPacote = ({ quando, nativo }) => `${quando}-${nativo}`;

// Na abertura: o id do que deve estar em uso, entre o código do APK (NO_APK) e os pacotes já
// baixados. Fica o mais novo dos pacotes íntegros (baixados e sem falha registrada) feitos para a
// parte nativa deste APK, se for mais novo que o próprio APK.
export function escolherPacote(pacotes, apk) {
  let escolhido = { id: NO_APK, quando: apk.quando };
  for (const { id, version, status } of pacotes) {
    const [, quando, nativo] = NOME_DO_PACOTE.exec(version) ?? [];
    const integro = status === 'success' || status === 'pending';
    if (integro && nativo === apk.nativo && quando > escolhido.quando) escolhido = { id, quando };
  }
  return escolhido.id;
}

// Depois da escolha: o anúncio pede download? Quando é para a parte nativa deste APK, é mais novo
// que o código em uso e ainda não foi baixado. Um pacote com o mesmo nome que falhou não volta a
// ser baixado: só a próxima publicação.
export function precisaBaixar(anuncio, apk, emUso, pacotes) {
  if (!anuncio || anuncio.nativo !== apk.nativo || !(anuncio.quando > emUso.quando)) return false;
  const nome = nomeDoPacote(anuncio);
  return !pacotes.some((pacote) => pacote.version === nome);
}
