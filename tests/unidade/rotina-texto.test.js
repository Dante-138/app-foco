import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerLinha, textoDaLinha, textoParaItens, itensParaTexto } from '../../www/js/nucleo/rotina-texto.js';
import { LIMITES } from '../../www/js/nucleo/esquema.js';

// Gerador de ids previsível: n1, n2, n3...
function contador() {
  let n = 0;
  return () => {
    n += 1;
    return `n${n}`;
  };
}

const ler = (texto, antigos = []) => textoParaItens(texto, antigos, contador());
const semId = (itens) => itens.map(({ tipo, texto, hora }) => ({ tipo, texto, hora }));
const textos = (entrada) => ler(entrada).map((i) => i.texto);

test('linhas viram itens, "#" abre seção e linhas em branco são ignoradas', () => {
  const itens = ler('# MANHÃ\n\nAcordar\n   \nArrumar a cama');
  assert.deepEqual(semId(itens), [
    { tipo: 'secao', texto: 'MANHÃ', hora: null },
    { tipo: 'item', texto: 'Acordar', hora: null },
    { tipo: 'item', texto: 'Arrumar a cama', hora: null },
  ]);
});

test('sem gerador informado, os ids vêm do gerador padrão e são únicos', () => {
  const itens = textoParaItens('Um\nDois\nTrês', []);
  assert.equal(new Set(itens.map((i) => i.id)).size, 3);
});

test('horário no começo da linha vira o campo hora, com zero à esquerda', () => {
  assert.deepEqual(semId(ler('22:30 Chegar em casa\n9:05 Bater o ponto')), [
    { tipo: 'item', texto: 'Chegar em casa', hora: '22:30' },
    { tipo: 'item', texto: 'Bater o ponto', hora: '09:05' },
  ]);
});

test('hífen entre o horário e o texto é descartado', () => {
  assert.deepEqual(semId(ler('22:31 - Guardar a chave')), [
    { tipo: 'item', texto: 'Guardar a chave', hora: '22:31' },
  ]);
});

test('horário impossível fica como texto comum', () => {
  assert.deepEqual(semId(ler('25:00 Dormir\n10:75 Almoçar')), [
    { tipo: 'item', texto: '25:00 Dormir', hora: null },
    { tipo: 'item', texto: '10:75 Almoçar', hora: null },
  ]);
});

test('horário sem texto depois não vira item vazio', () => {
  assert.deepEqual(semId(ler('22:30\n22:31 -')), [
    { tipo: 'item', texto: '22:30', hora: null },
    { tipo: 'item', texto: '22:31 -', hora: null },
  ]);
});

test('marcadores de checklist colado de outro app são removidos', () => {
  const itens = ler('[ ] Leitura\n[x] 22:00 Sair\n- Banho\n• Jantar\n☐ Dormir\n[] Estudar\n* Treinar');
  assert.deepEqual(
    itens.map((i) => [i.hora, i.texto]),
    [
      [null, 'Leitura'],
      ['22:00', 'Sair'],
      [null, 'Banho'],
      [null, 'Jantar'],
      [null, 'Dormir'],
      [null, 'Estudar'],
      [null, 'Treinar'],
    ],
  );
});

test('lista de tarefas em Markdown ("- [ ] item") perde o hífen e a caixa', () => {
  assert.deepEqual(semId(ler('- [ ] 22:30 Chegar em casa\n- [x] Leitura\n* [ ] Banho')), [
    { tipo: 'item', texto: 'Chegar em casa', hora: '22:30' },
    { tipo: 'item', texto: 'Leitura', hora: null },
    { tipo: 'item', texto: 'Banho', hora: null },
  ]);
});

test('hífen ou asterisco sem espaço depois faz parte do texto', () => {
  assert.deepEqual(textos('-5 graus lá fora\n*importante*'), ['-5 graus lá fora', '*importante*']);
});

test('linha só com marcadores é ignorada', () => {
  assert.deepEqual(textos('- \n[ ]\n- [ ] \nItem'), ['Item']);
});

test('quebra de linha do Windows (CRLF) é aceita', () => {
  assert.equal(ler('Um\r\nDois\r\n').length, 2);
});

test('"#" sozinho não cria seção sem nome', () => {
  assert.deepEqual(textos('#\n##   \nItem'), ['Item']);
});

test('texto de item e de seção é cortado no limite', () => {
  const longo = 'a'.repeat(LIMITES.textoItem + 50);
  const itens = ler(`${longo}\n# ${longo}\n10:00 ${longo}`);
  assert.deepEqual(
    itens.map((i) => i.texto.length),
    [LIMITES.textoItem, LIMITES.textoItem, LIMITES.textoItem],
  );
});

test('linhas além do limite de itens da rotina são descartadas', () => {
  const texto = Array.from({ length: LIMITES.itensPorRotina + 30 }, (_, n) => `Item ${n}`).join('\n');
  assert.equal(ler(texto).length, LIMITES.itensPorRotina);
});

test('editar preserva o id de quem manteve o texto, mesmo mudando o horário', () => {
  const antes = ler('# NOITE\n22:00 Sair\n22:30 Chegar');
  const depois = textoParaItens('# NOITE\n22:05 Sair\nItem novo\n22:30 Chegar', antes, () => 'novo');
  assert.deepEqual(
    depois.map((i) => i.id),
    [antes[0].id, antes[1].id, 'novo', antes[2].id],
  );
  assert.equal(depois[1].hora, '22:05');
});

test('editar preserva a ligação com o hábito de quem manteve o texto; item novo nasce sem ligação', () => {
  const antigos = [
    { id: 'a', tipo: 'item', texto: 'Arrumar a cama', hora: '06:35', habitoId: 'cama' },
    { id: 'b', tipo: 'item', texto: 'Beber água', hora: null, habitoId: null },
  ];
  const itens = textoParaItens('07:00 Arrumar a cama\nBeber água\nItem novo', antigos, contador());
  assert.deepEqual(
    itens.map((i) => [i.id, i.hora, i.habitoId]),
    [
      ['a', '07:00', 'cama'],
      ['b', null, null],
      ['n1', null, null],
    ],
  );

  // Uma linha no lugar de duas: ambíguo, então a linha nasce nova e a ligação não acompanha.
  const renomeado = textoParaItens('Fazer a cama', antigos, contador());
  assert.deepEqual([renomeado[0].id, renomeado[0].habitoId], ['n1', null]);
});

// Rotina de referência dos testes de reescrita: o item "a" está ligado ao hábito "cama".
const manha = () => [
  { id: 'a', tipo: 'item', texto: 'Arrumar a cama', hora: '06:35', habitoId: 'cama' },
  { id: 'b', tipo: 'item', texto: 'Beber água', hora: null, habitoId: 'agua' },
  { id: 'c', tipo: 'item', texto: 'Café', hora: null, habitoId: null },
];
const marcas = (texto, antigos = manha()) =>
  textoParaItens(texto, antigos, contador()).map((i) => [i.id, i.hora, i.habitoId]);

test('reescrever a primeira linha mantém o id, a hora some com a linha e a ligação fica', () => {
  assert.deepEqual(marcas('Fazer a cama\nBeber água\nCafé'), [
    ['a', null, 'cama'],
    ['b', null, 'agua'],
    ['c', null, null],
  ]);
});

test('reescrever o texto e o horário juntos mantém o id e a ligação com o horário novo', () => {
  assert.deepEqual(marcas('07:00 Fazer a cama\nBeber água\nCafé'), [
    ['a', '07:00', 'cama'],
    ['b', null, 'agua'],
    ['c', null, null],
  ]);
});

test('reescrever a linha do meio mantém os ids e as ligações', () => {
  assert.deepEqual(marcas('06:35 Arrumar a cama\nÁgua\nCafé'), [
    ['a', '06:35', 'cama'],
    ['b', null, 'agua'],
    ['c', null, null],
  ]);
});

test('reescrever a última linha mantém os ids e as ligações', () => {
  assert.deepEqual(marcas('06:35 Arrumar a cama\nBeber água\nCafé coado'), [
    ['a', '06:35', 'cama'],
    ['b', null, 'agua'],
    ['c', null, null],
  ]);
});

test('reescrever todas as linhas com a mesma quantidade mantém ids e ligações nas mesmas posições', () => {
  assert.deepEqual(marcas('Fazer a cama\nÁgua\nCafé coado'), [
    ['a', null, 'cama'],
    ['b', null, 'agua'],
    ['c', null, null],
  ]);
});

test('linha nova antes de tudo não atrapalha o trecho seguinte', () => {
  assert.deepEqual(marcas('Novo\n06:35 Arrumar a cama\nÁgua\nCafé'), [
    ['n1', null, null],
    ['a', '06:35', 'cama'],
    ['b', null, 'agua'],
    ['c', null, null],
  ]);
});

test('duas linhas no lugar de uma é ambíguo: as duas nascem novas', () => {
  assert.deepEqual(marcas('06:35 Arrumar a cama\nÁgua\nNovo\nCafé'), [
    ['a', '06:35', 'cama'],
    ['n1', null, null],
    ['n2', null, null],
    ['c', null, null],
  ]);
});

test('uma linha no lugar de duas é ambíguo: a linha nasce nova e o par do fim fica', () => {
  assert.deepEqual(marcas('Fazer a cama\nCafé'), [
    ['n1', null, null],
    ['c', null, null],
  ]);
});

test('mudar de texto e de lugar ao mesmo tempo é âncora diferente: nasce nova', () => {
  assert.deepEqual(marcas('06:35 Arrumar a cama\nCafé\nÁgua'), [
    ['a', '06:35', 'cama'],
    ['c', null, null],
    ['n1', null, null],
  ]);
});

test('item que vira seção não herda o id nem a ligação', () => {
  assert.deepEqual(marcas('# Fazer a cama\nBeber água\nCafé'), [
    ['n1', null, null],
    ['b', null, 'agua'],
    ['c', null, null],
  ]);
});

test('seção e item reescritos no lugar mantêm os ids', () => {
  const antigos = [
    { id: 's', tipo: 'secao', texto: 'MANHÃ', hora: null, habitoId: null },
    { id: 'a', tipo: 'item', texto: 'Acordar', hora: null, habitoId: 'acordar' },
  ];
  assert.deepEqual(marcas('# CEDO\nLevantar', antigos), [
    ['s', null, null],
    ['a', null, 'acordar'],
  ]);
});

test('seção e item que trocam de posição e de texto nascem novos', () => {
  const antigos = [
    { id: 's', tipo: 'secao', texto: 'MANHÃ', hora: null, habitoId: null },
    { id: 'a', tipo: 'item', texto: 'Acordar', hora: null, habitoId: 'acordar' },
  ];
  assert.deepEqual(marcas('Levantar\n# CEDO', antigos), [
    ['n1', null, null],
    ['n2', null, null],
  ]);
});

test('num trecho de tipos mistos, só a linha do mesmo tipo herda', () => {
  const antigos = [
    { id: 's', tipo: 'secao', texto: 'MANHÃ', hora: null, habitoId: null },
    { id: 'a', tipo: 'item', texto: 'Acordar', hora: null, habitoId: 'acordar' },
  ];
  assert.deepEqual(marcas('# CEDO\n# TARDE', antigos), [
    ['s', null, null],
    ['n1', null, null],
  ]);
});

test('o trecho depois de um par só casa com o trecho antigo da mesma âncora e do mesmo tamanho', () => {
  const antigos = [
    { id: 'a', tipo: 'item', texto: 'Arrumar a cama', hora: null, habitoId: null },
    { id: 'b', tipo: 'item', texto: 'Beber água', hora: null, habitoId: 'agua' },
    { id: 'c', tipo: 'item', texto: 'Café', hora: null, habitoId: null },
    { id: 'd', tipo: 'item', texto: 'Dentes', hora: null, habitoId: 'dentes' },
  ];
  // Depois do "Beber água" havia duas linhas (c, d) e agora há uma: ambíguo, nasce nova.
  assert.deepEqual(marcas('Arrumar a cama\nBeber água\nEscovar', antigos), [
    ['a', null, null],
    ['b', null, 'agua'],
    ['n1', null, null],
  ]);
  // Com duas linhas novas no mesmo trecho (a mesma quantidade de c e d), cada uma herda a sua.
  assert.deepEqual(marcas('Arrumar a cama\nBeber água\nCoado\nEscovar', antigos), [
    ['a', null, null],
    ['b', null, 'agua'],
    ['c', null, null],
    ['d', null, 'dentes'],
  ]);
});

test('o corte no limite vem antes do pareamento: linha cortada não leva o id de ninguém', () => {
  const novas = Array.from({ length: LIMITES.itensPorRotina }, (_, n) => `Novo ${n}`);
  const itens = textoParaItens([...novas, 'Beber água'].join('\n'), manha(), contador());
  assert.equal(itens.length, LIMITES.itensPorRotina);
  assert.deepEqual(
    itens.map((i) => i.id),
    novas.map((_, n) => `n${n + 1}`),
  );
});

test('itens com o mesmo texto recebem ids diferentes e são reaproveitados em ordem', () => {
  const antes = ler('Escovar os dentes\nAlmoço\nEscovar os dentes');
  assert.notEqual(antes[0].id, antes[2].id);

  const depois = textoParaItens(
    'Escovar os dentes\nEscovar os dentes\nEscovar os dentes',
    antes,
    () => 'novo',
  );
  assert.deepEqual(
    depois.map((i) => i.id),
    [antes[0].id, antes[2].id, 'novo'],
  );
});

test('seção e item com o mesmo texto não trocam de id entre si', () => {
  const antes = ler('# Estudo\nEstudo');
  const depois = textoParaItens('Estudo\n# Estudo', antes, () => 'novo');
  assert.deepEqual(
    depois.map((i) => i.id),
    [antes[1].id, antes[0].id],
  );
});

test('itensParaTexto separa as seções com linha em branco', () => {
  const texto = '# MANHÃ\n06:30 Acordar\nArrumar a cama\n\n# TRABALHO\n09:00 Bater o ponto';
  assert.equal(itensParaTexto(ler(texto)), texto);
});

test('texto -> itens -> texto -> itens mantém o conteúdo', () => {
  const itens = ler('- [ ] 7:00 Café\n# TARDE\n- Estudar\n25:00 Hora inválida\n-5 graus');
  assert.deepEqual(semId(ler(itensParaTexto(itens))), semId(itens));
});

test('linha da nota: o horário aparece no começo do texto, como foi digitado', () => {
  assert.equal(textoDaLinha({ texto: 'Acordar', hora: '08:00' }), '08:00 Acordar');
  assert.equal(textoDaLinha({ texto: 'Arrumar a cama', hora: null }), 'Arrumar a cama');
});

test('linha editada na nota: horário no começo vira o horário do item; o resto fica como está', () => {
  assert.deepEqual(lerLinha('8:00 Acordar'), { hora: '08:00', texto: 'Acordar' });
  assert.deepEqual(lerLinha('23:59 - Dormir '), { hora: '23:59', texto: '- Dormir ' });
  // Sem texto depois do horário, horário inválido ou horário no meio: tudo é texto.
  for (const texto of ['8:00', '8:00 ', '24:00 Tarde', '7:60 Cedo', 'Sair 8:00', '', 'Ler']) {
    assert.deepEqual(lerLinha(texto), { hora: null, texto });
  }
});
