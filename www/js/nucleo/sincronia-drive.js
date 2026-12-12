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
// { ligada, carimbos, ultima }. Texto ilegível ou de tipo errado vale como "desligada".
export const sincroDesligada = () => ({ ligada: false, carimbos: {}, ultima: null });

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
  if (!ehObjeto(dados) || dados.ligada !== true) return sincroDesligada();
  return {
    ligada: true,
    carimbos: ehObjeto(dados.carimbos) ? dados.carimbos : {},
    ultima: Number.isSafeInteger(dados.ultima) && dados.ultima > 0 ? dados.ultima : null,
  };
}

export const ligarSincro = () => ({ ligada: true, carimbos: {}, ultima: null });

const mudou = (antes, depois) => {
  if (antes.size !== depois.size) return true;
  for (const [c, texto] of depois) if (antes.get(c) !== texto) return true;
  return false;
};

// Chamado a cada gravação dos dados: "antes" são os pedaços da gravação anterior (Map). Devolve
// { carimbos, pedacos, mudou }, com carimbo novo nos pedaços que mudaram, apareceram ou sumiram.
export function registrarMudancas(carimbos, antes, estado, agora) {
  const depois = pedacos(estado);
  return { carimbos: carimbar(carimbos, antes, depois, agora), pedacos: depois, mudou: mudou(antes, depois) };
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
export function juntar({ estado, carimbos, textoRemoto, contexto }) {
  const local = { pedacos: pedacos(estado), carimbos };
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
