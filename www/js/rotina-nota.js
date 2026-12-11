// Nota aberta da aba Rotinas, como uma nota de lista do Google Keep: tela cheia, título grande e
// cada linha sempre editável no lugar (não existe modo de edição nem lápis). Tocar no texto põe o
// cursor; Enter cria a linha de baixo, no mesmo recuo; apagar no começo da linha tira a linha vazia
// e sobe, ou junta a linha com texto à de cima; a linha com o cursor mostra o × que a exclui. A
// alça arrasta para cima e para baixo e, para os lados, muda o recuo (o item principal leva os
// subitens junto). Os marcados descem para "N itens marcados". Embaixo, a barra do Keep, com
// desfazer e refazer. O que é digitado é gravado sozinho; ao fechar, linhas vazias saem e a nota
// vazia é descartada.

import { estado, salvar, marcasDeHoje } from './store.js';
import { uid } from './nucleo/ids.js';
import { LIMITES } from './nucleo/esquema.js';
import { emAreas, moverNaTela } from './nucleo/rotina-ordem.js';
import { inserirDepois, limparVazios, remover } from './nucleo/rotina-edicao.js';
import { lerLinha, textoDaLinha } from './nucleo/rotina-texto.js';
import { juntarComACima, marcasQueMudaram, recuar, tirarRecuo } from './nucleo/nota-lista.js';
import {
  desfazer,
  historicoVazio,
  podeDesfazer,
  podeRefazer,
  refazer,
  registrar,
} from './nucleo/historico.js';
import { descreverDias } from './nucleo/rotina-do-dia.js';
import {
  abrirLigacoes,
  acertarHabitoLigado,
  acertarMarcas,
  alternarMarca,
  alternarSecao,
  copiarRotina,
  desmarcarTudo,
  editarComoTexto,
  escolherDias,
  esquecerLotes,
  excluirMarcados,
  excluirRotinas,
} from './rotina-acoes.js';
import { iconeDaRotina } from './rotina-icones.js';
import {
  h,
  icone,
  abrirMenu,
  avisar,
  avisarComDesfazer,
  guardarVoltar,
  redesenhar,
  reordenavel,
} from './ui.js';

const conteudo = () => document.getElementById('conteudo');
const semMovimento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// --------------------------------------------------------- nota aberta

let aberta = null; // id da rotina aberta
let ativaAntes = null; // rotina do Painel antes de abrir (volta se a nota nova for descartada)
let tirarGuarda = null; // com a nota aberta, o voltar do Android fecha a nota em vez de sair do app
let rolagemDaLista = 0; // ao fechar, a lista de notas volta para onde estava
let focar = null; // { id ('titulo' ou da linha), noFim, posicao }: o cursor no próximo desenho
let marcadosAbertos = true; // a área "N itens marcados" pode ser recolhida

// A rotina aberta, ou null. Se ela deixou de existir (excluída, por exemplo, pelo desfazer de
// outra ação), a nota se fecha sem mais nada: a guarda do voltar não pode ficar sem dono.
export function notaAberta() {
  const rotina = estado.rotinas.find((r) => r.id === aberta) ?? null;
  if (aberta && !rotina) soltarNota();
  return rotina;
}

function soltarNota() {
  tirarGuarda?.();
  tirarGuarda = null;
  aberta = null;
  focar = null;
  historico = historicoVazio();
  clearTimeout(espera);
  pendente = false;
  document.body.classList.remove('nota-aberta');
}

// Abre a nota. nova: a rotina acabou de nascer pelo +; o cursor vai para o título. A rotina
// aberta passa a ser a do Painel, como era ao escolher a rotina na faixa.
export function abrirNota(rotina, { nova = false } = {}) {
  if (!aberta) rolagemDaLista = estado.aba === 'rotinas' ? (conteudo()?.scrollTop ?? 0) : 0;
  if (aberta !== rotina.id) {
    historico = historicoVazio();
    marcadosAbertos = true;
  }
  aberta = rotina.id;
  ativaAntes = estado.rotinaAtiva;
  const mudouAtiva = estado.rotinaAtiva !== rotina.id;
  estado.rotinaAtiva = rotina.id;
  if (mudouAtiva && !nova) salvar();
  tirarGuarda ??= guardarVoltar(fecharNota);
  focar = nova ? { id: 'titulo', noFim: true } : null;
  ligarArraste();
  redesenhar();
  const area = conteudo();
  if (area) area.scrollTop = 0;
}

// Fecha a nota (seta de voltar, voltar do Android ou sair da aba), arrumada como no Keep.
export function fecharNota() {
  const rotina = notaAberta();
  gravarPendente();
  soltarNota();
  if (rotina) arrumarAoFechar(rotina);
  redesenhar();
  const area = conteudo();
  if (area && estado.aba === 'rotinas') area.scrollTop = rolagemDaLista;
}

// Linhas sem texto saem e o título fica aparado. Nota sem título e sem linha é descartada,
// como a nota vazia do Keep. A rotina precisa de nome: sem título, fica "Rotina".
function arrumarAoFechar(rotina) {
  const itens = limparVazios(rotina.itens, LIMITES.textoItem);
  const nome = rotina.nome.replace(/\s+/g, ' ').trim().slice(0, LIMITES.nomeRotina).trim();
  if (!nome && !itens.length) {
    descartar(rotina);
    return;
  }
  rotina.nome = nome || 'Rotina';
  rotina.itens = itens;
  acertarMarcas(rotina);
  salvar();
}

function descartar(rotina) {
  estado.rotinas = estado.rotinas.filter((r) => r !== rotina);
  delete marcasDeHoje()[rotina.id];
  if (estado.rotinaAtiva === rotina.id) {
    const volta = estado.rotinas.some((r) => r.id === ativaAntes) ? ativaAntes : null;
    estado.rotinaAtiva = volta ?? estado.rotinas[0]?.id ?? null;
  }
  salvar();
  avisar('Rotina vazia descartada');
}

// ------------------------------------------------------- gravação contínua

// O texto é gravado enquanto se digita, com uma pequena espera entre as gravações.
let espera = null;
let pendente = false;

function gravarPendente() {
  clearTimeout(espera);
  if (!pendente) return;
  pendente = false;
  salvar();
}

function salvarLogo() {
  pendente = true;
  clearTimeout(espera);
  espera = setTimeout(gravarPendente, 500);
}

// O Android pode encerrar o app logo depois de ele ir para o fundo: o que foi digitado e ainda
// esperava a gravação é gravado na hora.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) gravarPendente();
});
window.addEventListener('pagehide', gravarPendente);

// ------------------------------------------------------ desfazer e refazer

// Uma foto da nota (nome, linhas e marcas de hoje) antes de cada mudança; desfazer e refazer
// andam por elas, como as setas da barra do Keep. Valem enquanto a nota está aberta.
let historico = historicoVazio();

const foto = (rotina) =>
  JSON.stringify({
    nome: rotina.nome,
    itens: rotina.itens,
    marcas: marcasDeHoje()[rotina.id] ?? [],
    dia: estado.marcasRotina.data,
  });

function antesDeMudar(rotina) {
  historico = registrar(historico, foto(rotina));
}

// Põe a foto na nota. As marcas só voltam se a foto é de hoje; o hábito ligado acompanha cada
// item que muda de marca, como ao tocar na caixa.
function porNaNota(rotina, texto) {
  const alvo = JSON.parse(texto);
  const marcas = marcasDeHoje();
  const deHoje = alvo.dia === estado.marcasRotina.data;
  const agora = { itens: rotina.itens, marcas: marcas[rotina.id] ?? [] };
  const mudam = deHoje ? marcasQueMudaram(agora, alvo) : [];
  rotina.nome = alvo.nome;
  rotina.itens = alvo.itens;
  if (deHoje && alvo.marcas.length) marcas[rotina.id] = alvo.marcas;
  else if (deHoje) delete marcas[rotina.id];
  for (const { item, marcou } of mudam) acertarHabitoLigado(item, marcou);
  acertarMarcas(rotina);
  esquecerLotes(rotina);
}

function andar(passo) {
  const rotina = notaAberta();
  if (!rotina) return;
  gravarPendente();
  const resultado = passo(historico, foto(rotina));
  if (!resultado) return;
  historico = resultado.historico;
  porNaNota(rotina, resultado.alvo);
  salvar();
  redesenhar();
}

// Mudança feita por um menu ou botão: foto antes, depois a ação, grava e redesenha.
function mudar(rotina, acao) {
  gravarPendente();
  antesDeMudar(rotina);
  acao();
  salvar();
  redesenhar();
}

// As setas da barra aparecem depois da primeira mudança, como no Keep.
function acertarSetas(rotina) {
  const atual = foto(rotina);
  const pode = { desfazer: podeDesfazer(historico, atual), refazer: podeRefazer(historico, atual) };
  for (const botao of document.querySelectorAll('.nota-barra [data-acao]')) {
    botao.hidden = !pode.desfazer && !pode.refazer;
    botao.disabled = !pode[botao.dataset.acao];
  }
}

// ------------------------------------------------------------- linhas

const novoItem = () => ({ id: uid(), tipo: 'item', texto: '', hora: null, habitoId: null });

function cabeNaRotina(rotina) {
  if (rotina.itens.length < LIMITES.itensPorRotina) return true;
  avisar(`Uma rotina pode ter até ${LIMITES.itensPorRotina} linhas.`);
  return false;
}

// O texto da linha como foi digitado: no item, o horário do começo vai para o campo dele.
function escrever(linha, valor) {
  if (linha.tipo === 'secao') linha.texto = valor;
  else Object.assign(linha, lerLinha(valor));
}

// Sem field-sizing (WebView antiga), o campo cresce pelo código para mostrar o texto inteiro.
const crescePeloCss = () => window.CSS?.supports?.('field-sizing', 'content') ?? false;
function ajustarAltura(campo) {
  if (crescePeloCss()) return;
  campo.style.setProperty('height', 'auto');
  campo.style.setProperty('height', `${campo.scrollHeight}px`);
}

function adicionarNoFim(rotina) {
  if (!cabeNaRotina(rotina)) return;
  gravarPendente();
  antesDeMudar(rotina);
  const novo = novoItem();
  rotina.itens = [...rotina.itens, novo];
  focar = { id: novo.id, noFim: true };
  salvar();
  redesenhar();
}

// Enter: a linha se divide no cursor, como no Keep. O que vem depois do cursor vai para um item
// novo logo abaixo, com o cursor no começo dele. Abaixo de um item principal, o item novo é o
// primeiro subitem dele.
function quebrar(rotina, linha, campo) {
  if (!cabeNaRotina(rotina)) return;
  gravarPendente();
  antesDeMudar(rotina);
  const { value, selectionStart, selectionEnd } = campo;
  escrever(linha, value.slice(0, selectionStart));
  const novo = novoItem();
  escrever(novo, value.slice(selectionEnd));
  rotina.itens = inserirDepois(rotina.itens, linha.id, novo);
  focar = { id: novo.id, noFim: false };
  salvar();
  redesenhar();
}

// Texto com várias linhas (colado): a primeira fica na linha; cada outra vira um item abaixo.
function colar(rotina, linha, valor) {
  gravarPendente();
  antesDeMudar(rotina);
  const [primeira, ...resto] = valor.split(/\r?\n/);
  escrever(linha, primeira);
  let anterior = linha.id;
  for (const texto of resto.map((t) => t.trim()).filter(Boolean)) {
    if (!cabeNaRotina(rotina)) break;
    const novo = novoItem();
    escrever(novo, texto.slice(0, LIMITES.textoItem));
    rotina.itens = inserirDepois(rotina.itens, anterior, novo);
    anterior = novo.id;
  }
  focar = { id: anterior, noFim: true };
  salvar();
  redesenhar();
}

// Tira a linha. subir: o cursor vai para o fim da linha de cima (ou para o título).
function apagar(rotina, linha, { subir = false } = {}) {
  gravarPendente();
  antesDeMudar(rotina);
  if (subir) {
    const campos = [...document.querySelectorAll('.nota-tela textarea[data-id]')];
    const posicao = campos.findIndex((c) => c.dataset.id === linha.id);
    focar = posicao > 0 ? { id: campos[posicao - 1].dataset.id, noFim: true } : null;
  }
  rotina.itens = remover(rotina.itens, linha.id);
  acertarMarcas(rotina); // a marca do dia sai junto; o hábito ligado fica como está
  salvar();
  redesenhar();
}

// Apagar no começo de uma linha com texto, como no Keep: ela se junta à linha de cima, na mesma
// área da nota, e o cursor fica onde as duas se encontram. Na primeira linha não há com quem
// juntar. Devolve se juntou.
function juntarComADeCima(rotina, linha, campo) {
  const campos = [...campo.closest('ul').querySelectorAll('textarea[data-id]')];
  const cima = campos[campos.indexOf(campo) - 1];
  const junta = cima && juntarComACima(rotina.itens, cima.dataset.id, linha.id, LIMITES.textoItem);
  if (!junta) return false;
  gravarPendente();
  antesDeMudar(rotina);
  rotina.itens = junta.itens;
  acertarMarcas(rotina); // a marca do dia da linha que saiu vai junto; o hábito ligado fica
  focar = { id: cima.dataset.id, posicao: junta.cursor };
  salvar();
  redesenhar();
  return true;
}

// Apagar com o cursor no começo da linha: a linha vazia sai e o cursor sobe; a linha com texto se
// junta à de cima. Devolve se tratou; senão, o campo apaga como sempre.
function apagarNoComeco(rotina, linha, campo) {
  if (campo.selectionStart !== 0 || campo.selectionEnd !== 0) return false;
  if (campo.value !== '') return juntarComADeCima(rotina, linha, campo);
  apagar(rotina, linha, { subir: true });
  return true;
}

// Marcar, como no Keep: a caixa preenche e o texto risca no lugar; um instante depois a linha
// desliza para fora e a lista é redesenhada, com o item na área de marcados. A marca é gravada na
// hora: nada depende de a animação terminar.
const MOSTRAR_MARCA_MS = 380;
const SAIR_MS = 260;
let esperaRedesenho = null;
let recemMovido = null; // id da linha que acabou de mudar de área: chega com animação
let pulsarContador = false; // o contador de marcados reage quando ganha um item

function animarMudanca(caixa, marcou) {
  caixa.classList.toggle('feito', marcou);
  caixa.setAttribute('aria-checked', String(marcou));
  caixa.classList.add('marcando');
  const li = caixa.closest('li');
  li.classList.toggle('marcada', marcou);
  li.style.setProperty('height', `${li.offsetHeight}px`);
  li.classList.add('mudando-de-area');
  setTimeout(() => li.classList.add('saindo'), MOSTRAR_MARCA_MS);
  // Um só redesenho, depois do último toque: marcar vários seguidos não corta a animação.
  clearTimeout(esperaRedesenho);
  esperaRedesenho = setTimeout(redesenhar, MOSTRAR_MARCA_MS + SAIR_MS);
}

function marcarItem(rotina, item, caixa) {
  gravarPendente();
  antesDeMudar(rotina);
  const marcou = alternarMarca(rotina, item);
  recemMovido = item.id;
  pulsarContador = marcou;
  if (estado.marcadosNoFim && !semMovimento()) animarMudanca(caixa, marcou);
  else redesenhar();
}

// Caixa do item principal: marca todos os subitens; desmarcar faz o inverso.
function marcarSecao(rotina, bloco, marcar) {
  mudar(rotina, () => alternarSecao(rotina, bloco, marcar));
}

// Marca discreta do item ligado a um hábito: um elo na cor do hábito.
function eloDoHabito(item) {
  const habito = item.habitoId ? estado.habitos.find((x) => x.id === item.habitoId) : null;
  if (!habito) return null;
  return h(
    'span',
    {
      class: 'elo',
      style: { '--cor': `var(--cor-${habito.cor})` },
      title: `Ligado ao hábito ${habito.nome}`,
    },
    icone('elo', { tam: 16 }),
  );
}

const rotuloDaCaixa = (linha, texto, marcada) =>
  linha.tipo === 'secao' ? `${marcada ? 'Desmarcar' : 'Marcar'} a seção ${texto}` : texto || 'Item sem texto';

// O limite de letras vale para o texto guardado: no item, o horário do começo não entra na conta.
const limiteDoCampo = (linha, valor) =>
  linha.tipo === 'secao'
    ? LIMITES.textoItem
    : LIMITES.textoItem + valor.length - lerLinha(valor).texto.length;

function campoDaLinha(rotina, linha, caixa) {
  const campo = h('textarea', {
    class: 'nota-texto',
    rows: 1,
    value: textoDaLinha(linha),
    maxLength: limiteDoCampo(linha, textoDaLinha(linha)),
    enterKeyHint: 'next',
    autocapitalize: 'sentences',
    'aria-label': linha.tipo === 'secao' ? 'Item principal' : 'Item da lista',
    'data-id': linha.id,
  });
  // A foto do desfazer é a de antes de digitar; só entra se algo for digitado.
  let fotoAoFocar = null;
  campo.addEventListener('focus', () => {
    fotoAoFocar = foto(rotina);
  });
  campo.addEventListener('input', () => {
    const primeira = fotoAoFocar !== null;
    if (primeira) historico = registrar(historico, fotoAoFocar);
    fotoAoFocar = null;
    if (campo.value.includes('\n')) {
      colar(rotina, linha, campo.value);
      return;
    }
    escrever(linha, campo.value);
    campo.maxLength = limiteDoCampo(linha, campo.value);
    const marcada = caixa.getAttribute('aria-checked') === 'true';
    caixa.setAttribute('aria-label', rotuloDaCaixa(linha, campo.value, marcada));
    ajustarAltura(campo);
    if (primeira) acertarSetas(rotina); // depois disso, digitar mais não muda as setas
    salvarLogo();
  });
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      quebrar(rotina, linha, campo);
    } else if (e.key === 'Backspace' && !e.isComposing && apagarNoComeco(rotina, linha, campo)) {
      e.preventDefault();
    }
  });
  // No teclado do Android o Enter e o apagar às vezes chegam só como mudança no texto, sem a
  // tecla: quebra de linha e apagar para trás.
  campo.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') {
      e.preventDefault();
      quebrar(rotina, linha, campo);
    } else if (e.inputType === 'deleteContentBackward' && apagarNoComeco(rotina, linha, campo)) {
      e.preventDefault();
    }
  });
  return campo;
}

// bloco: na linha de um item principal, os subitens dele que estão na mesma área da tela.
function linhaDaNota(rotina, linha, { nivel, marcadas, bloco = null, comAlca }) {
  const secao = linha.tipo === 'secao';
  const marcada = secao
    ? bloco.itens.length > 0 && bloco.itens.every((i) => marcadas.has(i.id))
    : marcadas.has(linha.id);
  const caixa = h(
    'button',
    {
      type: 'button',
      class: `nota-caixa${marcada ? ' feito' : ''}`,
      role: 'checkbox',
      'aria-checked': String(marcada),
      'aria-label': rotuloDaCaixa(linha, textoDaLinha(linha), marcada),
      disabled: secao && !bloco.itens.length,
      onclick: (e) =>
        secao ? marcarSecao(rotina, bloco, !marcada) : marcarItem(rotina, linha, e.currentTarget),
    },
    h('span', { class: 'caixa' }, icone('check', { tam: 16 })),
  );
  const classes = ['nota-linha', secao ? 'secao' : 'item'];
  if (marcada) classes.push('marcada');
  if (linha.id === recemMovido) classes.push('chegou');
  return h(
    'li',
    { class: classes.join(' '), 'data-linha': linha.id, 'data-nivel': String(nivel) },
    h(
      'span',
      { class: comAlca ? 'alca' : 'alca vazia', 'aria-hidden': 'true' },
      comAlca ? icone('alca', { tam: 20 }) : null,
    ),
    caixa,
    campoDaLinha(rotina, linha, caixa),
    eloDoHabito(linha),
    h(
      'button',
      {
        type: 'button',
        class: 'nota-apagar',
        'aria-label': secao ? 'Excluir item principal' : 'Excluir item',
        // O toque no × não tira o cursor da linha: o × continua à vista até o clique.
        onpointerdown: (e) => e.preventDefault(),
        onclick: () => apagar(rotina, linha),
      },
      icone('x', { tam: 20 }),
    ),
  );
}

function linhasDosBlocos(rotina, blocos, marcadas, comAlca) {
  return blocos.flatMap((bloco) => [
    ...(bloco.secao ? [linhaDaNota(rotina, bloco.secao, { nivel: 0, marcadas, bloco, comAlca })] : []),
    ...bloco.itens.map((item) =>
      linhaDaNota(rotina, item, { nivel: bloco.secao ? 1 : 0, marcadas, comAlca }),
    ),
  ]);
}

// ------------------------------------------------------------- arrastar

// Linhas que vão junto com um item principal: os subitens dele à vista, logo abaixo.
function subitensDe(linha) {
  const juntas = [];
  for (let el = linha.nextElementSibling; el?.dataset.nivel === '1'; el = el.nextElementSibling)
    juntas.push(el);
  return juntas;
}

// Ao soltar: primeiro o lugar (ver moverNaTela; os marcados, fora da vista, ficam no item
// principal em que estavam), depois o recuo, se o dedo andou para o lado.
function aoSoltar(ids, id, lado) {
  const rotina = notaAberta();
  if (!rotina) return;
  gravarPendente();
  antesDeMudar(rotina);
  const antes = { item: rotina.itens.find((i) => i.id === id), marcada: estaMarcado(rotina, id) };
  let itens = moverNaTela(rotina.itens, ids, id);
  if (lado > 0) itens = recuar(itens, id);
  else if (lado < 0) itens = tirarRecuo(itens, id);
  rotina.itens = itens;
  acertarMarcas(rotina);
  salvar();
  redesenhar();
  avisarSePerdeu(rotina, antes, id);
}

const estaMarcado = (rotina, id) => (marcasDeHoje()[rotina.id] ?? []).includes(id);

// Tirar o recuo faz do subitem um item principal, que no formato de hoje não tem marca nem hábito
// (o principal marca pelos subitens). A perda não fica calada: um aviso diz o que saiu e oferece
// o desfazer, que só vale se a nota não mudou desde então.
function avisarSePerdeu(rotina, antes, id) {
  const depois = rotina.itens.find((i) => i.id === id);
  const perdas = [
    antes.marcada && !estaMarcado(rotina, id) && 'a marca de hoje',
    Boolean(antes.item?.habitoId) && !depois?.habitoId && 'a ligação com o hábito',
  ].filter(Boolean);
  if (!perdas.length) return;
  const agora = foto(rotina);
  avisarComDesfazer(`Sem o recuo, o item perdeu ${perdas.join(' e ')}`, () => {
    if (notaAberta() === rotina && foto(rotina) === agora) andar(desfazer);
  });
}

const LADO_MINIMO = 24; // px para o lado que contam como mudar o recuo

// O arraste mora no #conteudo, que é o mesmo em todas as abas: liga uma vez só. Só a alça
// arrasta, já no primeiro toque: no resto da linha o dedo rola a lista e edita o texto.
let arrasteLigado = false;
function ligarArraste() {
  if (arrasteLigado) return;
  arrasteLigado = true;
  reordenavel(conteudo(), {
    linhas: '.nota-pendentes > li[data-linha]',
    pega: '.alca',
    chave: 'linha',
    imediato: true,
    lados: true,
    junto: (linha) => (linha.classList.contains('secao') ? subitensDe(linha) : []),
    alvos: (linha) => (linha.classList.contains('secao') ? '.nota-linha.secao' : null),
    fim: () => document.querySelector('.nota-pendentes > .nota-adicionar'),
    // Para o lado só conta a partir de LADO_MINIMO px: menos que isso é o dedo tremendo.
    aoSoltar: (depois, id, { dx, mudou }) => {
      const lado = Math.abs(dx) >= LADO_MINIMO ? dx : 0;
      if (mudou || lado) aoSoltar(depois, id, lado);
    },
  });
}

// --------------------------------------------------------------- menus

function abrirCopia(rotina) {
  gravarPendente();
  rotina.itens = limparVazios(rotina.itens, LIMITES.textoItem);
  acertarMarcas(rotina);
  abrirNota(copiarRotina(rotina));
}

function excluirEstaNota(rotina) {
  gravarPendente();
  soltarNota();
  excluirRotinas([rotina]);
}

// O ⋮ ao lado do título: o que vale para a lista, como no Keep, e os dias da rotina.
function menuDaLista(rotina) {
  const temMarcados = Boolean(marcasDeHoje()[rotina.id]?.length);
  const dias = descreverDias(rotina.diasDaSemana);
  abrirMenu(rotina.nome || 'Rotina', [
    {
      rotulo: 'Desmarcar todos',
      desativado: !temMarcados,
      acao: () => mudar(rotina, () => desmarcarTudo(rotina)),
    },
    {
      rotulo: 'Excluir itens marcados',
      perigo: true,
      desativado: !temMarcados,
      acao: () => mudar(rotina, () => excluirMarcados(rotina)),
    },
    { rotulo: 'Fazer uma cópia', acao: () => abrirCopia(rotina) },
    { rotulo: dias ? `Dias da semana: ${dias}` : 'Dias da semana', acao: () => escolherDias(rotina) },
    {
      rotulo: 'Ligar itens a hábitos',
      acao: () => abrirLigacoes(rotina, { antesDeSalvar: () => antesDeMudar(rotina) }),
    },
    {
      rotulo: 'Marcados no fim',
      marcado: estado.marcadosNoFim,
      acao: () => {
        estado.marcadosNoFim = !estado.marcadosNoFim;
        salvar();
        redesenhar();
      },
    },
  ]);
}

// O ⋮ da barra de baixo: o que vale para a nota inteira.
function menuDaNota(rotina) {
  abrirMenu(rotina.nome || 'Rotina', [
    { rotulo: 'Excluir', perigo: true, acao: () => excluirEstaNota(rotina) },
    { rotulo: 'Fazer uma cópia', acao: () => abrirCopia(rotina) },
    {
      rotulo: 'Editar como texto',
      acao: () => editarComoTexto(rotina, { antesDeSalvar: () => antesDeMudar(rotina) }),
    },
  ]);
}

// -------------------------------------------------------------- desenho

function campoDoTitulo(rotina) {
  const campo = h('textarea', {
    class: 'nota-titulo',
    rows: 1,
    value: rotina.nome,
    placeholder: 'Título',
    maxLength: LIMITES.nomeRotina,
    enterKeyHint: 'next',
    autocapitalize: 'sentences',
    'aria-label': 'Título',
    'data-id': 'titulo',
  });
  let fotoAoFocar = null;
  campo.addEventListener('focus', () => {
    fotoAoFocar = foto(rotina);
  });
  campo.addEventListener('input', () => {
    const primeira = fotoAoFocar !== null;
    if (primeira) historico = registrar(historico, fotoAoFocar);
    fotoAoFocar = null;
    if (/\r?\n/.test(campo.value)) campo.value = campo.value.replace(/\r?\n/g, ' ');
    rotina.nome = campo.value;
    ajustarAltura(campo);
    if (primeira) acertarSetas(rotina);
    salvarLogo();
  });
  // Enter no título leva o cursor para a primeira linha (criando uma, se a nota não tem).
  const descer = (e) => {
    e.preventDefault();
    const primeira = rotina.itens[0];
    if (!primeira) {
      adicionarNoFim(rotina);
      return;
    }
    const alvo = document.querySelector(`.nota-tela textarea[data-id="${CSS.escape(primeira.id)}"]`);
    alvo?.focus();
    alvo?.setSelectionRange(alvo.value.length, alvo.value.length);
  };
  campo.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) descer(e);
  });
  campo.addEventListener('beforeinput', (e) => {
    if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') descer(e);
  });
  return campo;
}

function areaDosMarcados(rotina, marcados, marcadas) {
  if (!marcados.length) return [];
  const quantos = marcados.reduce((n, bloco) => n + bloco.itens.length, 0);
  return [
    h(
      'section',
      { class: 'nota-marcados' },
      h(
        'button',
        {
          type: 'button',
          class: `nota-marcados-topo${pulsarContador ? ' pulsa' : ''}`,
          'aria-expanded': String(marcadosAbertos),
          onclick: () => {
            marcadosAbertos = !marcadosAbertos;
            redesenhar();
          },
        },
        icone(marcadosAbertos ? 'cima' : 'baixo', { tam: 20 }),
        `${quantos} ${quantos === 1 ? 'item marcado' : 'itens marcados'}`,
      ),
      marcadosAbertos
        ? h('ul', { class: 'nota-lista-marcados' }, linhasDosBlocos(rotina, marcados, marcadas, false))
        : null,
    ),
  ];
}

function barraDeBaixo(rotina) {
  const atual = foto(rotina);
  const pode = { desfazer: podeDesfazer(historico, atual), refazer: podeRefazer(historico, atual) };
  const seta = (acao, rotulo, passo) =>
    h(
      'button',
      {
        type: 'button',
        class: 'botao-icone',
        'data-acao': acao,
        'aria-label': rotulo,
        hidden: !pode.desfazer && !pode.refazer,
        disabled: !pode[acao],
        onclick: () => andar(passo),
      },
      icone(acao),
    );
  return h(
    'div',
    { class: 'nota-barra' },
    h(
      'button',
      {
        type: 'button',
        class: 'nota-botao',
        'aria-label': 'Adicionar item',
        onclick: () => adicionarNoFim(rotina),
      },
      iconeDaRotina('caixaMais'),
    ),
    h(
      'div',
      { class: 'nota-barra-meio' },
      seta('desfazer', 'Desfazer mudança', desfazer),
      seta('refazer', 'Refazer mudança', refazer),
    ),
    h(
      'button',
      { type: 'button', class: 'nota-botao', 'aria-label': 'Mais opções', onclick: () => menuDaNota(rotina) },
      icone('pontos'),
    ),
  );
}

// Põe o cursor onde a última ação pediu (a linha nova, a de cima, o título), já com a nota na tela.
function aplicarFoco(raiz) {
  if (!focar) return;
  const { id, noFim, posicao = null } = focar;
  focar = null;
  queueMicrotask(() => {
    const campo = raiz.querySelector(`.nota-tela textarea[data-id="${CSS.escape(id)}"]`);
    if (!campo) return;
    campo.focus();
    const onde = posicao ?? (noFim ? campo.value.length : 0);
    campo.setSelectionRange(onde, onde);
  });
}

export function desenharNota(raiz, rotina) {
  document.body.classList.add('nota-aberta');
  const marcadas = new Set(marcasDeHoje()[rotina.id] ?? []);
  const { pendentes, marcados } = emAreas(rotina.itens, marcadas, estado.marcadosNoFim);
  const tela = h(
    'div',
    { class: 'nota-tela' },
    h(
      'div',
      { class: 'nota-topo' },
      h(
        'button',
        { type: 'button', class: 'botao-icone', 'aria-label': 'Voltar', onclick: () => fecharNota() },
        iconeDaRotina('voltar'),
      ),
      h('span', { class: 'espaco' }),
      h(
        'button',
        {
          type: 'button',
          class: 'nota-botao',
          'aria-label': 'Excluir rotina',
          onclick: () => excluirEstaNota(rotina),
        },
        iconeDaRotina('lixeira'),
      ),
    ),
    h(
      'div',
      { class: 'nota-cabeca' },
      campoDoTitulo(rotina),
      h(
        'button',
        {
          type: 'button',
          class: 'botao-icone',
          'aria-label': 'Opções da rotina',
          onclick: () => menuDaLista(rotina),
        },
        icone('pontos'),
      ),
    ),
    h(
      'ul',
      { class: 'nota-pendentes' },
      linhasDosBlocos(rotina, pendentes, marcadas, true),
      h(
        'li',
        { class: 'nota-adicionar' },
        h(
          'button',
          { type: 'button', class: 'nota-adicionar-botao', onclick: () => adicionarNoFim(rotina) },
          icone('mais', { tam: 20 }),
          'Item da lista',
        ),
      ),
    ),
    ...areaDosMarcados(rotina, marcados, marcadas),
    barraDeBaixo(rotina),
  );
  // Na nota o dedo para o lado não troca de aba (no Keep a nota ocupa a tela): o toque não chega
  // ao deslize do #conteudo. Arrastar a alça para o lado muda o recuo.
  tela.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
  raiz.replaceChildren(tela);
  if (!crescePeloCss()) for (const campo of tela.querySelectorAll('textarea')) ajustarAltura(campo);
  aplicarFoco(raiz);
  // As animações de chegada e do contador são só do desenho logo depois do toque.
  recemMovido = null;
  pulsarContador = false;
}
