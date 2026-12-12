// Sincronia pelo Google Drive: a parte sem rede e sem relógio. Junta os dados do app com o arquivo
// foco-sync.json da pasta oculta do app no Drive (o mesmo que o Foco Web lê e grava), pelo mesmo
// algoritmo de nucleo/mesclar.js. Quem fala com o Drive e com o plugin do Google é
// www/js/sincronia-drive.js.
//
// Arquivo: { formato: "foco-sync", versao: 1, pedacos: { caminho: texto JSON }, carimbos: { caminho: ms } }
// Arquivo de versão maior (ou de outro formato): este lado não junta nem grava por cima.

import { carimbar, mesclar, pedacos, remontar } from './mesclar.js';
import { sanear } from './esquema.js';

export const NOME_DO_ARQUIVO = 'foco-sync.json';
export const FORMATO = 'foco-sync';
export const VERSAO_DO_ARQUIVO = 1;
export const PAUSA_APOS_MUDANCA_MS = 5000;
// Ao voltar ao app, não sincroniza de novo se a última tentativa foi há menos que isto.
export const PISO_AO_VOLTAR_MS = 30_000;

export const RESULTADO = Object.freeze({
  OK: 'ok',
  RECUSADO: 'recusado', // arquivo de versão maior ou de outro formato: nada é tocado
});

export const ERRO = Object.freeze({
  REDE: 'rede',
  ENTRAR: 'entrar',
  VERSAO: 'versao',
  PARADA: 'parada', // interna: a pessoa saiu no meio da rodada
});

const ehObjeto = (valor) => valor !== null && typeof valor === 'object' && !Array.isArray(valor);

// O que o app guarda da sincronia, fora dos dados e fora do backup (não é do formato v11):
// { ligada, carimbos, ultima, desde }. Os carimbos são guardados mesmo com a sincronia desligada:
// toda edição é carimbada na conferência (5 s depois da última gravação, ao ir para o fundo, ao
// entrar e no começo da rodada), para valer na primeira rodada. Só edição carimba: o que já existia
// quando a sincronia chegou fica sem carimbo até alguém entrar. "desde" é a hora da primeira
// execução com a sincronia, guardada uma vez só (0 na instalação nova, que não tem nada daqui
// para valer); null = essa execução ainda não houve.
// Texto ilegível ou de tipo errado vale como "desligada", sem carimbos.
export const sincroDesligada = () => ({ ligada: false, carimbos: {}, ultima: null, desde: null });

// Texto JSON lido, ou null se não for JSON (dado de fora nunca derruba a sincronia).
function lerJson(texto) {
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export function lerSincro(texto) {
  const dados = lerJson(texto);
  if (!ehObjeto(dados)) return sincroDesligada();
  const ligada = dados.ligada === true;
  return {
    ligada,
    carimbos: ehObjeto(dados.carimbos) ? dados.carimbos : {},
    ultima: ligada && Number.isSafeInteger(dados.ultima) && dados.ultima > 0 ? dados.ultima : null,
    desde: Number.isSafeInteger(dados.desde) && dados.desde >= 0 ? dados.desde : null,
  };
}

// Dá "hora" aos pedaços dos dados que ainda não têm carimbo; os que têm ficam como estão.
function carimbarOsSemHora(carimbos, estado, hora) {
  const novos = { ...carimbos };
  for (const c of pedacos(estado).keys()) if (!Object.hasOwn(novos, c)) novos[c] = hora;
  return novos;
}

// Primeira execução com a sincronia (guardado sem "desde"): só guarda "desde" (agora), uma vez só.
// Nenhum pedaço é carimbado aqui: carimbar os milhares de células de hábito pesaria em toda
// gravação sem a sincronia estar ligada. Quem dá "desde" aos pedaços sem carimbo é entrarNaSincro.
// Assim uma edição do site feita depois disso, em pedaço que este aparelho não tocou, vence; e uma
// cópia velha do site perde para a daqui. Instalação nova (não havia dado gravado antes desta
// execução): "desde" fica 0, e quem entrar recebe tudo do Drive por cima do estado de fábrica.
export function iniciarSincro(guardado, agora, instalacaoNova) {
  if (guardado.desde !== null) return guardado;
  return { ...guardado, desde: instalacaoNova ? 0 : agora };
}

// Entrar: liga a sincronia e não muda carimbo de edição nenhum. Todo pedaço ainda sem carimbo (o
// que existia antes da primeira execução e ninguém editou) recebe "desde", nunca a hora de
// entrar. A edição ainda não conferida precisa ser conferida antes (conferir), para ficar com a
// hora dela.
export function entrarNaSincro(guardado, estado) {
  if (guardado.ligada) return guardado;
  return {
    ...guardado,
    ligada: true,
    ultima: null,
    carimbos: carimbarOsSemHora(guardado.carimbos, estado, guardado.desde ?? 0),
  };
}

// Sair: desliga e esquece a última rodada, mas mantém os carimbos e o "desde": a sincronia
// desligada continua carimbando as edições.
export const sairDaSincro = (guardado) => ({
  ...sincroDesligada(),
  carimbos: guardado.carimbos,
  desde: guardado.desde,
});

const mudou = (antes, depois) => {
  if (antes.size !== depois.size) return true;
  for (const [c, texto] of depois) if (antes.get(c) !== texto) return true;
  return false;
};

// "antes" são os pedaços da conferência anterior (Map). Devolve { carimbos, pedacos, mudou }, com
// carimbo novo nos pedaços que mudaram, apareceram ou sumiram.
export function registrarMudancas(carimbos, antes, estado, agora) {
  const depois = pedacos(estado);
  return { carimbos: carimbar(carimbos, antes, depois, agora), pedacos: depois, mudou: mudou(antes, depois) };
}

// A hora que a conferência põe no carimbo: a da última gravação ainda não conferida, porque a
// edição aconteceu até ali e a conferência só roda depois (até 5 s). Com a hora da conferência,
// uma edição do site feita nesse intervalo perderia para a daqui, que é mais velha. Sem gravação
// por conferir (null), vale a hora da conferência.
export const horaDoCarimbo = (ultimaGravacao, agora) => ultimaGravacao ?? agora;

// A conferência. Roda quando a espera de 5 s depois da última gravação vence, ao ir para o fundo,
// ao entrar e no começo de cada rodada; nunca a cada gravação. Compara os pedaços de agora com os
// da conferência anterior ("antes") e carimba com "agora" (quem chama passa horaDoCarimbo) o que
// mudou, ligada ou não. Devolve
// { guardado, pedacos, gravar, rodar }: o estado da sincronia depois da conferência, os pedaços
// para a próxima comparação, se o estado da sincronia precisa ser guardado e se uma rodada deve
// começar (só com a sincronia ligada e algo mudado).
export function conferir(guardado, antes, estado, agora) {
  const registro = registrarMudancas(guardado.carimbos, antes, estado, agora);
  return {
    guardado: registro.mudou ? { ...guardado, carimbos: registro.carimbos } : guardado,
    pedacos: registro.pedacos,
    gravar: registro.mudou,
    rodar: registro.mudou && guardado.ligada,
  };
}

// Ao voltar ao app: sincroniza se não houve tentativa ainda, se a última foi há 30 s ou mais, ou
// se o relógio voltou no tempo (a conta não vale).
export function deveSincronizarAoVoltar(ultimaTentativa, agora) {
  if (ultimaTentativa === null) return true;
  const passou = agora - ultimaTentativa;
  return passou < 0 || passou >= PISO_AO_VOLTAR_MS;
}

// ------------------------------------------------------------- endereços e corpo (Drive v3)

const API = 'https://www.googleapis.com';

export const urlDeBusca = () =>
  `${API}/drive/v3/files?spaces=appDataFolder&q=${encodeURIComponent(`name='${NOME_DO_ARQUIVO}'`)}&fields=files(id)`;

export const urlDeLeitura = (id) => `${API}/drive/v3/files/${encodeURIComponent(id)}?alt=media`;

// Sem id cria o arquivo (POST); com id troca o conteúdo (PATCH). Os dois em multipart.
export const urlDeGravacao = (id) =>
  `${API}/upload/drive/v3/files${id === null ? '' : `/${encodeURIComponent(id)}`}?uploadType=multipart`;

// O id do primeiro arquivo da resposta da busca, ou null se não há ou se a resposta é torta.
export function idDaBusca(texto) {
  const id = lerJson(texto)?.files?.[0]?.id;
  return typeof id === 'string' && id !== '' ? id : null;
}

// Corpo multipart/related: metadados (na criação, o nome e a pasta oculta) e o conteúdo.
export function corpoDeGravacao(id, conteudo, limite) {
  const metadados = id === null ? { name: NOME_DO_ARQUIVO, parents: ['appDataFolder'] } : {};
  return [
    `--${limite}`,
    'Content-Type: application/json; charset=UTF-8',
    '',
    JSON.stringify(metadados),
    `--${limite}`,
    'Content-Type: application/json',
    '',
    conteudo,
    `--${limite}--`,
  ].join('\r\n');
}

// ------------------------------------------------------------- arquivo

export const paraArquivo = (copia) =>
  JSON.stringify({
    formato: FORMATO,
    versao: VERSAO_DO_ARQUIVO,
    pedacos: Object.fromEntries(copia.pedacos),
    carimbos: copia.carimbos,
  });

// A cópia lida do arquivo, ou null se não for do formato ou for de versão maior.
export function deArquivo(texto) {
  const dados = lerJson(texto);
  if (!ehObjeto(dados) || dados.formato !== FORMATO) return null;
  if (!Number.isInteger(dados.versao) || dados.versao > VERSAO_DO_ARQUIVO) return null;
  const lidos = ehObjeto(dados.pedacos) ? Object.entries(dados.pedacos) : [];
  return {
    pedacos: new Map(lidos.filter(([, conteudo]) => typeof conteudo === 'string')),
    carimbos: ehObjeto(dados.carimbos) ? dados.carimbos : {},
  };
}

const iguais = (a, b) => {
  const chaves = new Set([...Object.keys(a.carimbos), ...Object.keys(b.carimbos)]);
  return !mudou(a.pedacos, b.pedacos) && [...chaves].every((c) => a.carimbos[c] === b.carimbos[c]);
};

// Uma rodada de sincronia, sem rede. estado: os dados daqui (já validados); carimbos: os da
// sincronia; textoRemoto: o arquivo lido do Drive, ou null se ainda não existe;
// contexto: { dia, gerarId } da validação. Devolve:
//   { resultado: RECUSADO }
//   { resultado: OK, carimbos, estado, arquivo }
// carimbos: os novos, para guardar; estado: os dados juntos e validados, ou null se nada mudou
// aqui; arquivo: o texto para gravar no Drive, ou null se o Drive já está igual.
// prontos (opcional): os pedaços de "estado" que a conferência acabou de calcular, para não
// calcular duas vezes; sem eles, são calculados aqui.
export function juntar({ estado, carimbos, textoRemoto, contexto, pedacos: prontos }) {
  const local = { pedacos: prontos ?? pedacos(estado), carimbos };
  const remoto = textoRemoto === null ? { pedacos: new Map(), carimbos: {} } : deArquivo(textoRemoto);
  if (remoto === null) return { resultado: RESULTADO.RECUSADO };

  const juntos = mesclar(local, remoto);
  return {
    resultado: RESULTADO.OK,
    carimbos: juntos.carimbos,
    estado: iguais(juntos, local) ? null : sanear(remontar(juntos.pedacos, estado), contexto).estado,
    arquivo: iguais(juntos, remoto) ? null : paraArquivo(juntos),
  };
}

// ------------------------------------------------------------- texto da tela

const doisDigitos = (n) => String(n).padStart(2, '0');

const hora = (ms) => {
  const data = new Date(ms);
  return `${doisDigitos(data.getHours())}:${doisDigitos(data.getMinutes())}`;
};

const TEXTO_DO_ERRO = {
  [ERRO.REDE]: 'Sem internet',
  [ERRO.ENTRAR]: 'Entre de novo',
  [ERRO.VERSAO]: 'O arquivo no Drive é de uma versão mais nova do Foco. Atualize o app.',
};

// A linha de estado da seção de Ajustes. s: { ligada, rodando, ultima, erro }.
export function descreverSituacao(s) {
  if (!s.ligada)
    return s.erro === ERRO.ENTRAR ? 'Não foi possível entrar.' : 'Desligada. Nada sai deste aparelho.';
  if (s.rodando) return 'Sincronizando...';
  if (s.erro) return TEXTO_DO_ERRO[s.erro];
  return s.ultima === null ? 'Ainda não sincronizou.' : `Sincronizado às ${hora(s.ultima)}`;
}

// O que a seção de Ajustes diz quando não dá para sincronizar. nativo: a tela roda dentro do app
// Android (a tela chega pela atualização pela internet, mas o plugin só vem com o APK instalado).
export const textoSemSincronia = (nativo) =>
  nativo
    ? 'A sincronia chega com a próxima versão instalada do app.'
    : 'A sincronia do app funciona no Android; no computador use o Foco Web.';
