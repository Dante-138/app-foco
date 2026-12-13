// Entrada de fora: o texto compartilhado por outro app e os atalhos do ícone abrem a folha "Nova
// tarefa" já preenchida. Este módulo é a regra pura (sem tela, sem relógio) e o contrato único das
// duas portas por onde a entrada chega: o endereço da página (?nova=ideia, ?texto=...) e o evento
// foco:entrada. Nada é gravado aqui nem pela entrada: ela só preenche a folha.
//
// O contrato é um objeto simples com os campos nova, titulo, texto e url, todos opcionais. Só valor
// do tipo texto conta; campo de outro tipo vale como ausente; campo desconhecido é ignorado.

import { LIMITES } from './esquema.js';
import { LISTA_IDEIAS, LISTA_PROBLEMAS, cortarEmFimDePalavra } from './fluxo.js';

// O modo da folha para a tarefa comum. A folha (tarefa-nova.js) usa esta mesma constante.
export const MODO_TAREFA = 'tarefa';

// O que o campo "nova" pede, e o modo da folha que cada pedido abre.
const MODOS_PEDIDOS = new Map([
  ['tarefa', MODO_TAREFA],
  ['ideia', LISTA_IDEIAS],
  ['problema', LISTA_PROBLEMAS],
]);

// Os campos do contrato: a tela os usa para ler e para limpar o endereço.
export const CAMPOS_DE_ENTRADA = Object.freeze(['nova', 'titulo', 'texto', 'url']);

const RETICENCIAS = '…';

// Valor de um parâmetro do endereço: + vira espaço e %XX vira o caractere (UTF-8). Sequência
// malformada não lança: fica como veio.
const decodificar = (cru) =>
  cru.replace(/\+/g, ' ').replace(/(?:%[0-9a-f]{2})+/gi, (sequencia) => {
    try {
      return decodeURIComponent(sequencia);
    } catch {
      return sequencia;
    }
  });

// Separa do endereço (a parte "?a=1&b=2", que pode vir vazia) os campos da entrada. Devolve
// { bruto, resto }: bruto tem só os campos conhecidos que estavam lá (a primeira ocorrência de cada
// um), ou é null se não havia nenhum; resto é a busca sem esses campos, vazia ou começando por "?",
// com as outras chaves e valores como estavam.
export function separarEntrada(busca) {
  const bruto = {};
  const restantes = [];
  for (const parte of busca.replace(/^\?/, '').split('&')) {
    if (parte === '') continue;
    const igual = parte.indexOf('=');
    const chave = decodificar(igual === -1 ? parte : parte.slice(0, igual));
    if (!CAMPOS_DE_ENTRADA.includes(chave)) {
      restantes.push(parte);
    } else if (!Object.hasOwn(bruto, chave)) {
      bruto[chave] = decodificar(igual === -1 ? '' : parte.slice(igual + 1));
    }
  }
  return {
    bruto: Object.keys(bruto).length > 0 ? bruto : null,
    resto: restantes.length > 0 ? `?${restantes.join('&')}` : '',
  };
}

const objetoSimples = (valor) => {
  if (typeof valor !== 'object' || valor === null) return false;
  const proto = Object.getPrototypeOf(valor);
  return proto === Object.prototype || proto === null;
};

// Quebra de linha vira \n; saem os caracteres de controle (U+0000 a U+001F, menos \n e \t, e
// U+007F); pontas aparadas. Campo que não é texto vale como vazio.
function limpar(valor) {
  if (typeof valor !== 'string') return '';
  let limpo = '';
  for (const letra of valor.replace(/\r\n?/g, '\n')) {
    const codigo = letra.codePointAt(0);
    const controle = (codigo < 0x20 && letra !== '\n' && letra !== '\t') || codigo === 0x7f;
    if (!controle) limpo += letra;
  }
  return limpo.trim();
}

// O texto inteiro, uma parte por linha: o título (se não repete a primeira linha do texto), o texto
// e o endereço (se não aparece no texto nem repete o título).
function montar(bruto) {
  const titulo = limpar(bruto.titulo);
  const texto = limpar(bruto.texto);
  const url = limpar(bruto.url);
  const partes = [];
  if (titulo !== '' && titulo !== texto.split('\n')[0].trim()) partes.push(titulo);
  if (texto !== '') partes.push(texto);
  // url vazia está "dentro" de qualquer texto: não entra.
  if (!texto.includes(url) && url !== titulo) partes.push(url);
  return partes.join('\n');
}

// Cabe nas notas: acima do limite corta em fim de palavra e termina com reticências, que entram na
// conta do limite. Devolve { inteiro, cortado }.
function caberNasNotas(inteiro) {
  if (inteiro.length <= LIMITES.notasTarefa) return { inteiro, cortado: false };
  const cabe = cortarEmFimDePalavra(inteiro, LIMITES.notasTarefa - RETICENCIAS.length);
  return { inteiro: `${cabe}${RETICENCIAS}`, cortado: true };
}

// Os dois campos da folha. O título é a primeira linha, até o limite de título, cortada como
// dividirTexto corta. Se ela coube inteira, as notas são o que vem depois dela; se foi cortada, as
// notas são o texto inteiro, para nada se perder.
function dividir(inteiro) {
  const fim = inteiro.indexOf('\n');
  const primeira = (fim === -1 ? inteiro : inteiro.slice(0, fim)).trim();
  const titulo = cortarEmFimDePalavra(primeira, LIMITES.tituloTarefa);
  return { titulo, notas: titulo === primeira ? inteiro.slice(primeira.length).trim() : inteiro };
}

// Lê a entrada de fora. Devolve null (nada a abrir) ou { modo, titulo, notas, cortado }: o modo da
// folha, os dois campos já prontos e se o texto passou do limite e foi cortado. Nunca lança.
//   - nova: "tarefa", "ideia" ou "problema" (exatos) pedem o modo; outro valor vale como ausente.
//   - Só o modo, sem texto (o atalho): título e notas vazios. Sem modo e sem texto: null.
//   - Texto sem modo pedido abre como ideia.
export function lerEntrada(bruto) {
  if (!objetoSimples(bruto)) return null;
  const pedido = MODOS_PEDIDOS.get(bruto.nova);
  const { inteiro, cortado } = caberNasNotas(montar(bruto));
  if (inteiro === '') return pedido ? { modo: pedido, titulo: '', notas: '', cortado: false } : null;
  return { modo: pedido ?? LISTA_IDEIAS, ...dividir(inteiro), cortado };
}
