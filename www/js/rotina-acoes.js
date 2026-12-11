// Ações das rotinas que valem na nota aberta, na lista de notas e no Painel: marcar e desmarcar
// (com o hábito ligado), desfazer a marca, excluir os marcados, copiar e excluir rotinas, os dias
// da semana, a ligação com hábitos e a edição como texto. Quem chama redesenha a tela.

import { estado, salvar, marcasDeHoje } from './store.js';
import { uid } from './nucleo/ids.js';
import { hoje } from './nucleo/datas.js';
import { registroAposItem, sugerirHabito } from './nucleo/ligacao.js';
import { LIMITES } from './nucleo/esquema.js';
import { textoDaLinha, textoParaItens, itensParaTexto } from './nucleo/rotina-texto.js';
import { desmarcarBloco, marcarBloco, semAsUltimas } from './nucleo/rotina-ordem.js';
import { devolver } from './nucleo/rotina-edicao.js';
import { devolver as devolverNaLista, retirar } from './nucleo/desfazer.js';
import { definirDias } from './nucleo/rotina-do-dia.js';
import { marcasValidas } from './nucleo/nota-lista.js';
import { seletorDeDias } from './dias-da-semana.js';
import { h, abrirFolha, avisar, avisarComDesfazer, confirmar, campo, redesenhar, vibrar } from './ui.js';

// ---------------------------------------------------------------- marcas

// Quantos outros itens ligados ao mesmo hábito estão marcados hoje, em qualquer rotina.
function outrosMarcadosDoHabito(item) {
  const marcas = marcasDeHoje();
  let quantos = 0;
  for (const rotina of estado.rotinas) {
    const marcadas = new Set(marcas[rotina.id] ?? []);
    for (const outro of rotina.itens) {
      if (outro.id !== item.id && outro.habitoId === item.habitoId && marcadas.has(outro.id)) quantos += 1;
    }
  }
  return quantos;
}

// Item ligado a um hábito: marcar ou desmarcar o item acerta o registro de hoje do hábito.
// Chamar depois de atualizar as marcas do dia.
export function acertarHabitoLigado(item, marcou) {
  const habito = item.habitoId ? estado.habitos.find((x) => x.id === item.habitoId) : null;
  if (!habito) return;
  const dia = hoje();
  const registro = (estado.registros[habito.id] ??= {});
  const novo = registroAposItem(habito, registro[dia], marcou, outrosMarcadosDoHabito(item));
  if (novo === null) delete registro[dia];
  else registro[dia] = novo;
  if (!Object.keys(registro).length) delete estado.registros[habito.id];
}

// Desfazer do Painel, por lotes: marcar um item é um lote de 1; marcar a seção inteira é um lote
// do tamanho dela. Os lotes valem enquanto o app está aberto; sem eles (app reaberto, ou depois
// de desmarcar algo à mão), o desfazer volta uma marca por vez. A nota aberta tem o histórico
// dela (desfazer e refazer na barra de baixo, como no Keep).
const lotes = new Map(); // id da rotina -> tamanhos dos lotes, do mais antigo ao mais novo
const anotarLote = (rotina, tamanho) => lotes.set(rotina.id, [...(lotes.get(rotina.id) ?? []), tamanho]);
export const esquecerLotes = (rotina) => lotes.delete(rotina.id);

// Marca ou desmarca um item, com o hábito ligado e a resposta tátil, e grava. Devolve se marcou.
export function alternarMarca(rotina, item) {
  const marcas = marcasDeHoje();
  const atuais = new Set(marcas[rotina.id] ?? []);
  const marcou = !atuais.has(item.id);
  if (marcou) atuais.add(item.id);
  else atuais.delete(item.id);
  if (marcou) anotarLote(rotina, 1);
  else lotes.delete(rotina.id);
  marcas[rotina.id] = [...atuais]; // a ordem da lista é a ordem em que os itens foram marcados
  acertarHabitoLigado(item, marcou);
  // Fechar a rotina do dia ganha o efeito de sucesso; as outras marcas, um toque leve.
  const totalDeItens = rotina.itens.filter((i) => i.tipo === 'item').length;
  if (!marcou) vibrar('desmarcar');
  else vibrar(atuais.size === totalDeItens ? 'concluido' : 'marcar');
  salvar();
  return marcou;
}

// Desfazer do Painel: volta a última marca, ou a seção inteira quando ela foi marcada de uma vez.
export function desfazerUltimaMarca(rotina) {
  const marcas = marcasDeHoje();
  const atuais = marcas[rotina.id] ?? [];
  const quantas = Math.min(lotes.get(rotina.id)?.pop() ?? 1, atuais.length);
  const desfeitas = atuais.slice(atuais.length - quantas).reverse();
  marcas[rotina.id] = semAsUltimas(atuais, quantas);
  for (const id of desfeitas) {
    const item = rotina.itens.find((i) => i.id === id);
    if (item) acertarHabitoLigado(item, false);
  }
  vibrar('desmarcar');
  salvar();
  redesenhar();
}

// Caixa do item principal (a seção): marca de uma vez os itens do bloco, ou desmarca todos.
export function alternarSecao(rotina, bloco, marcar) {
  const marcas = marcasDeHoje();
  const atuais = marcas[rotina.id] ?? [];
  const antes = new Set(atuais);
  const mudam = bloco.itens.filter((item) => antes.has(item.id) !== marcar);
  marcas[rotina.id] = marcar ? marcarBloco(atuais, bloco) : desmarcarBloco(atuais, bloco);
  for (const item of mudam) acertarHabitoLigado(item, marcar);
  if (marcar && mudam.length) anotarLote(rotina, mudam.length);
  if (!marcar) lotes.delete(rotina.id);
  vibrar(marcar ? 'concluido' : 'desmarcar');
  salvar();
}

// Depois de tirar linhas ou trocar item por seção: saem as marcas do dia de quem não é mais item.
// O hábito ligado continua como está: tirar o item da lista não desfaz o que já foi feito.
export function acertarMarcas(rotina) {
  const marcas = marcasDeHoje();
  const atuais = marcas[rotina.id];
  if (!atuais) return;
  const validas = marcasValidas(rotina.itens, atuais);
  if (validas.length === atuais.length) return;
  if (validas.length) marcas[rotina.id] = validas;
  else delete marcas[rotina.id];
  lotes.delete(rotina.id);
}

export function desmarcarTudo(rotina) {
  const marcas = marcasDeHoje();
  const marcadas = new Set(marcas[rotina.id] ?? []);
  delete marcas[rotina.id];
  lotes.delete(rotina.id);
  for (const item of rotina.itens) if (marcadas.has(item.id)) acertarHabitoLigado(item, false);
  salvar();
}

// "Excluir itens marcados", como no Keep: tira da rotina os itens marcados hoje, sem perguntar.
// Um aviso com "Desfazer" fica alguns segundos na tela.
export function excluirMarcados(rotina) {
  const marcas = marcasDeHoje();
  const marcasDeAntes = marcas[rotina.id] ?? [];
  const marcadas = new Set(marcasDeAntes);
  const removidos = rotina.itens.filter((i) => marcadas.has(i.id)).map((i) => i.id);
  const n = removidos.length;
  if (!n) return;

  const antes = {
    itens: rotina.itens,
    removidos,
    marcas: marcasDeAntes,
    lote: lotes.get(rotina.id),
    dia: estado.marcasRotina.data,
  };
  rotina.itens = rotina.itens.filter((i) => !marcadas.has(i.id));
  delete marcas[rotina.id];
  lotes.delete(rotina.id);
  salvar();
  avisarComDesfazer(n === 1 ? '1 item excluído' : `${n} itens excluídos`, () =>
    desfazerExclusao(rotina, antes),
  );
}

// Devolve os itens excluídos ao lugar que tinham e, se ainda é o mesmo dia, as marcas deles.
// O que mudou na rotina depois da exclusão fica como está (ver "devolver").
function desfazerExclusao(rotina, antes) {
  if (!estado.rotinas.includes(rotina)) return; // a rotina foi excluída nesse meio-tempo
  const itens = devolver(rotina.itens, antes.itens, antes.removidos);
  if (itens.length > LIMITES.itensPorRotina) {
    avisar(`Uma rotina pode ter até ${LIMITES.itensPorRotina} linhas.`);
    return;
  }
  rotina.itens = itens;

  const marcas = marcasDeHoje();
  if (estado.marcasRotina.data === antes.dia) {
    const deAgora = marcas[rotina.id] ?? [];
    marcas[rotina.id] = [...new Set([...antes.marcas, ...deAgora])];
    // O desfazer por lote (seção marcada de uma vez) só volta se nada foi marcado depois.
    if (antes.lote && !deAgora.length) lotes.set(rotina.id, antes.lote);
  }
  salvar();
  redesenhar();
}

// --------------------------------------------------------------- rotinas

// Excluir rotinas, como no Keep: sem perguntar, com "Desfazer" no aviso. Desfazer devolve cada
// rotina ao lugar dela e, se ainda é o mesmo dia, as marcas dela.
export function excluirRotinas(lista) {
  const ids = new Set(lista.map((r) => r.id));
  const { restantes, removidos } = retirar(estado.rotinas, (r) => ids.has(r.id));
  if (!removidos.length) return;
  const marcas = marcasDeHoje();
  const marcasDeAntes = Object.fromEntries([...ids].filter((id) => marcas[id]).map((id) => [id, marcas[id]]));
  const dia = estado.marcasRotina.data;
  const ativa = estado.rotinaAtiva;
  estado.rotinas = restantes;
  for (const id of ids) delete marcas[id];
  if (ids.has(estado.rotinaAtiva)) estado.rotinaAtiva = estado.rotinas[0]?.id ?? null;
  salvar();
  redesenhar();
  const n = removidos.length;
  avisarComDesfazer(n === 1 ? 'Rotina excluída' : `${n} rotinas excluídas`, () => {
    estado.rotinas = devolverNaLista(estado.rotinas, removidos);
    if (dia === hoje()) Object.assign(marcasDeHoje(), marcasDeAntes);
    estado.rotinaAtiva = ativa;
    salvar();
    redesenhar();
  });
}

// "Fazer uma cópia", como no Keep: mesmos itens e ligações, ids novos, sem as marcas do dia e sem
// os dias da semana (cada dia fica com uma rotina só). A cópia entra logo depois da original.
// Devolve a cópia; quem chama decide se ela abre.
export function copiarRotina(rotina) {
  const copia = {
    id: uid(),
    nome: `${rotina.nome} (cópia)`.slice(0, LIMITES.nomeRotina),
    diasDaSemana: [],
    itens: rotina.itens.map((item) => ({ ...item, id: uid() })),
  };
  estado.rotinas.splice(estado.rotinas.indexOf(rotina) + 1, 0, copia);
  salvar();
  return copia;
}

// Dias da semana em que a rotina abre sozinha. O dia escolhido aqui sai das outras rotinas.
export function escolherDias(rotina) {
  const dias = seletorDeDias(rotina.diasDaSemana, { atalhos: ['uteis', 'fimDeSemana', 'nenhum'] });

  const aoSalvar = (e) => {
    e.preventDefault();
    definirDias(estado.rotinas, rotina, dias.ler());
    salvar();
    fechar();
    redesenhar();
  };

  const fechar = abrirFolha({
    titulo: 'Dias da semana',
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      h('div', { class: 'rotulo' }, 'Abrir sozinha nestes dias', dias.grupo, dias.atalhos),
      h(
        'p',
        { class: 'dica' },
        'Ao virar o dia, o app abre a rotina do dia. Cada dia da semana fica com uma rotina só: escolher um dia aqui tira esse dia das outras.',
      ),
      h(
        'div',
        { class: 'linha-botoes' },
        h('span', { class: 'espaco' }),
        h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Cancelar'),
        h('button', { type: 'submit', class: 'botao cheio' }, 'Salvar'),
      ),
    ),
  });
}

// Folha "Ligar itens a hábitos": um seletor de hábito para cada item da rotina.
// antesDeSalvar: chamado logo antes de gravar (a nota guarda a foto para o desfazer).
export function abrirLigacoes(rotina, { antesDeSalvar = () => {} } = {}) {
  const itens = rotina.itens.filter((i) => i.tipo === 'item');
  // Hábitos arquivados só aparecem se já estiverem ligados a algum item desta rotina.
  const emUso = new Set(itens.map((i) => i.habitoId));
  const habitos = estado.habitos.filter((x) => !x.arquivado || emUso.has(x.id));
  if (!habitos.length || !itens.length) {
    avisar(habitos.length ? 'Esta rotina não tem itens.' : 'Crie um hábito na aba Hábitos para poder ligar.');
    return;
  }

  const seletores = new Map();
  const linhas = itens.map((item) => {
    const seletor = h(
      'select',
      { class: 'entrada', 'aria-label': `Hábito de ${item.texto}` },
      h('option', { value: '' }, 'Sem hábito'),
      habitos.map((x) => h('option', { value: x.id }, x.nome)),
    );
    seletor.value = habitos.some((x) => x.id === item.habitoId) ? item.habitoId : '';
    seletores.set(item.id, seletor);
    return h('div', { class: 'ligacao' }, h('span', {}, textoDaLinha(item)), seletor);
  });

  const sugerir = () => {
    let novas = 0;
    for (const item of itens) {
      const seletor = seletores.get(item.id);
      const sugestao = seletor.value ? null : sugerirHabito(item.texto, habitos);
      if (sugestao) {
        seletor.value = sugestao;
        novas += 1;
      }
    }
    avisar(
      novas
        ? `${novas} ${novas === 1 ? 'sugestão' : 'sugestões'}. Confira e salve.`
        : 'Nenhum nome parecido.',
    );
  };

  const aoSalvar = (e) => {
    e.preventDefault();
    antesDeSalvar();
    for (const item of itens) item.habitoId = seletores.get(item.id).value || null;
    salvar();
    fechar();
    redesenhar();
  };

  const fechar = abrirFolha({
    titulo: 'Ligar itens a hábitos',
    fecharNoFundo: false,
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      h(
        'p',
        { class: 'dica' },
        'Marcar um item ligado marca o hábito no dia; desmarcar desfaz. Em hábito numérico, cada item marcado soma 1.',
      ),
      h(
        'div',
        { class: 'linha-botoes inicio' },
        h('button', { type: 'button', class: 'botao contorno', onclick: sugerir }, 'Sugerir pelo nome'),
      ),
      h('div', { class: 'ligacoes' }, linhas),
      h(
        'div',
        { class: 'linha-botoes' },
        h('button', { type: 'button', class: 'botao', onclick: () => fechar() }, 'Cancelar'),
        h('button', { type: 'submit', class: 'botao cheio' }, 'Salvar'),
      ),
    ),
  });
}

// "Editar como texto": a rotina inteira num campo só, uma linha por item, para colar uma lista
// pronta. antesDeSalvar: chamado logo antes de gravar.
export function editarComoTexto(rotina, { antesDeSalvar = () => {} } = {}) {
  const nome = h('input', {
    class: 'entrada',
    type: 'text',
    value: rotina.nome,
    placeholder: 'Ex.: Home Office',
    maxLength: LIMITES.nomeRotina,
  });
  const texto = h('textarea', {
    class: 'entrada editor',
    value: itensParaTexto(rotina.itens),
    placeholder: '# MANHÃ\n06:30 Acordar\n06:35 Arrumar a cama\n\n# TRABALHO\n09:00 Bater o ponto',
    spellcheck: false,
    autocapitalize: 'sentences',
  });

  const aoSalvar = (e) => {
    e.preventDefault();
    antesDeSalvar();
    rotina.nome = nome.value.trim().slice(0, LIMITES.nomeRotina);
    rotina.itens = textoParaItens(texto.value, rotina.itens);
    acertarMarcas(rotina); // itens que deixaram de existir levam a marca do dia junto
    salvar();
    fechar();
    redesenhar();
  };

  // O texto pode ser longo: sair sem salvar pede confirmação se algo mudou.
  const original = { nome: nome.value, texto: texto.value };
  const tentarFechar = async () => {
    const mudou = nome.value !== original.nome || texto.value !== original.texto;
    if (!mudou || (await confirmar('Descartar as alterações?', 'Descartar'))) fechar();
  };

  const fechar = abrirFolha({
    titulo: 'Editar como texto',
    fecharNoFundo: false,
    aoTentarFechar: tentarFechar,
    corpo: h(
      'form',
      { class: 'folha-form', onsubmit: aoSalvar },
      campo('Nome', nome),
      campo('Itens', texto),
      h(
        'p',
        { class: 'dica' },
        'Uma linha por item. ',
        h('code', {}, '# Nome'),
        ' abre um item principal; as linhas de baixo são os subitens dele. Horário no começo é opcional: ',
        h('code', {}, '22:30 Chegar em casa'),
        '.',
      ),
      h(
        'div',
        { class: 'linha-botoes' },
        h('button', { type: 'button', class: 'botao', onclick: tentarFechar }, 'Cancelar'),
        h('button', { type: 'submit', class: 'botao cheio' }, 'Salvar'),
      ),
    ),
  });
}
