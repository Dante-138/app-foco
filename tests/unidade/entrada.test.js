import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { LIMITES } from '../../www/js/nucleo/esquema.js';
import { LISTA_IDEIAS, LISTA_PROBLEMAS, textoDaCaptura } from '../../www/js/nucleo/fluxo.js';
import { CAMPOS_DE_ENTRADA, MODO_TAREFA, lerEntrada, separarEntrada } from '../../www/js/nucleo/entrada.js';

// O teste de mutação reduz os casos (stryker.config.mjs): ele roda este arquivo uma vez por mutante.
const OPCOES = { seed: 20261213, numRuns: Number(process.env.FOCO_CASOS_POR_PROPRIEDADE) || 500 };

const URL_A = 'https://exemplo.test/a';

// Frase de palavras de 5 letras separadas por um espaço, sem espaço no fim.
const frase = (tamanho) =>
  'abcde '
    .repeat(Math.ceil(tamanho / 6))
    .slice(0, tamanho)
    .trimEnd();

test('os campos do contrato', () => {
  assert.deepEqual([...CAMPOS_DE_ENTRADA], ['nova', 'titulo', 'texto', 'url']);
  assert.ok(Object.isFrozen(CAMPOS_DE_ENTRADA));
  assert.equal(MODO_TAREFA, 'tarefa');
});

// ------------------------------------------------------------------ lerEntrada

test('so o modo (o atalho): abre a folha no modo, sem texto', () => {
  const vazio = { titulo: '', notas: '', cortado: false };
  assert.deepEqual(lerEntrada({ nova: 'problema' }), { modo: LISTA_PROBLEMAS, ...vazio });
  assert.deepEqual(lerEntrada({ nova: 'ideia' }), { modo: LISTA_IDEIAS, ...vazio });
  assert.deepEqual(lerEntrada({ nova: 'tarefa' }), { modo: MODO_TAREFA, ...vazio });
  // Texto só de espaço e de controle não conta como texto.
  assert.deepEqual(lerEntrada({ nova: 'tarefa', texto: ' \u0000\n ', titulo: '\t', url: '' }), {
    modo: MODO_TAREFA,
    ...vazio,
  });
});

test('o que nao vale vira null, sem lancar', () => {
  for (const bruto of [
    { nova: 'x' },
    { nova: 'Ideia' },
    { nova: 'constructor' },
    { nova: 'toString', texto: 7 },
    {},
    null,
    undefined,
    [],
    [{ texto: 'a' }],
    'a',
    7,
    true,
    { texto: 7 },
    { nova: 7, titulo: null, texto: [], url: {} },
    new Map([['texto', 'a']]),
    new Date(),
  ]) {
    assert.equal(lerEntrada(bruto), null, JSON.stringify(bruto));
  }
  // Campo de outro tipo vale como ausente; o desconhecido é ignorado.
  assert.deepEqual(lerEntrada({ texto: 'Ler', titulo: 9, url: false, outro: 'x' }), {
    modo: LISTA_IDEIAS,
    titulo: 'Ler',
    notas: '',
    cortado: false,
  });
  // Instância de classe e Map com campos não são objeto simples, mesmo com texto dentro.
  class Entrada {
    texto = 'a';
  }
  assert.equal(lerEntrada(new Entrada()), null);
  assert.equal(lerEntrada(Object.assign(new Map(), { texto: 'a' })), null);
  assert.equal(lerEntrada(Object.assign([], { texto: 'a' })), null);
  // Objeto sem protótipo também é objeto simples.
  assert.equal(lerEntrada(Object.assign(Object.create(null), { texto: 'a' })).titulo, 'a');
});

test('os exemplos da regra', () => {
  const ideia = (titulo, notas) => ({ modo: LISTA_IDEIAS, titulo, notas, cortado: false });
  assert.deepEqual(lerEntrada({ texto: 'Ler o capítulo 3' }), ideia('Ler o capítulo 3', ''));
  assert.deepEqual(lerEntrada({ titulo: 'Artigo', texto: URL_A }), ideia('Artigo', URL_A));
  assert.deepEqual(
    lerEntrada({ titulo: 'Artigo', texto: 'Artigo\nresumo', url: URL_A }),
    ideia('Artigo', `resumo\n${URL_A}`),
  );
  const veja = `veja ${URL_A}`;
  assert.deepEqual(lerEntrada({ texto: veja, url: URL_A }), ideia(veja, ''));
  assert.deepEqual(lerEntrada({ nova: 'tarefa', texto: 'Pagar a conta' }), {
    modo: MODO_TAREFA,
    titulo: 'Pagar a conta',
    notas: '',
    cortado: false,
  });
  assert.deepEqual(lerEntrada({ texto: 'a\u0000b\r\nc' }), ideia('ab', 'c'));
});

test('a montagem: titulo, texto e url, uma parte por linha', () => {
  const ideia = (titulo, notas) => ({ modo: LISTA_IDEIAS, titulo, notas, cortado: false });
  // O título que repete a primeira linha do texto não entra duas vezes; o que difere entra antes.
  assert.deepEqual(lerEntrada({ titulo: 'A', texto: 'A' }), ideia('A', ''));
  assert.deepEqual(lerEntrada({ titulo: 'A', texto: 'A\nB' }), ideia('A', 'B'));
  assert.deepEqual(lerEntrada({ titulo: 'B', texto: 'A\nB' }), ideia('B', 'A\nB'));
  assert.deepEqual(lerEntrada({ titulo: 'A', texto: 'B' }), ideia('A', 'B'));
  // Só o titulo, só a url, titulo igual a url.
  assert.deepEqual(lerEntrada({ titulo: 'A' }), ideia('A', ''));
  assert.deepEqual(lerEntrada({ url: URL_A }), ideia(URL_A, ''));
  assert.deepEqual(lerEntrada({ titulo: URL_A, url: URL_A }), ideia(URL_A, ''));
  assert.deepEqual(lerEntrada({ titulo: 'A', url: URL_A }), ideia('A', URL_A));
  // A url que aparece no texto não se repete, em qualquer ponto dele.
  assert.deepEqual(lerEntrada({ texto: `x\n${URL_A}\ny`, url: URL_A }), ideia('x', `${URL_A}\ny`));
  // A url é aparada e limpa como o resto.
  assert.deepEqual(lerEntrada({ texto: 'A', url: `  ${URL_A}\u0007\r\n` }), ideia('A', URL_A));
  // O título é aparado antes de comparar com a primeira linha.
  assert.deepEqual(lerEntrada({ titulo: ' A ', texto: ' A \nB' }), ideia('A', 'B'));
});

test('a limpeza: quebras de linha, controles e pontas', () => {
  const ideia = (titulo, notas) => ({ modo: LISTA_IDEIAS, titulo, notas, cortado: false });
  assert.deepEqual(lerEntrada({ texto: 'a\r\nb\rc\nd' }), ideia('a', 'b\nc\nd'));
  assert.deepEqual(lerEntrada({ texto: 'a\r\r\nb' }), ideia('a', 'b'));
  // Tab fica; os demais controles (e o DEL) saem; U+0080 e acima não são controle para a regra.
  assert.deepEqual(
    lerEntrada({ texto: 'a\tb\u0001\u0008\u000b\u000c\u001f\u007fc\u0080d' }),
    ideia('a\tbc\u0080d', ''),
  );
  assert.deepEqual(lerEntrada({ texto: '\u0000 \n  olá  \n\n  mundo \u0000' }), ideia('olá', 'mundo'));
  // Emoji (par substituto) e acento passam inteiros.
  assert.deepEqual(lerEntrada({ texto: 'ideia 💡 é boa' }), ideia('ideia 💡 é boa', ''));
});

test('o titulo e a primeira linha; as notas, o que vem depois', () => {
  const r = lerEntrada({ texto: 'primeira\n\n  segunda\nterceira  ' });
  assert.deepEqual([r.titulo, r.notas], ['primeira', 'segunda\nterceira']);
  // Primeira linha com o tamanho exato do limite cabe inteira.
  const exata = frase(LIMITES.tituloTarefa);
  assert.equal(exata.length, LIMITES.tituloTarefa);
  const cabe = lerEntrada({ texto: `${exata}\nresto` });
  assert.deepEqual([cabe.titulo, cabe.notas], [exata, 'resto']);
});

test('primeira linha acima do limite: titulo cortado em fim de palavra e notas com o texto inteiro', () => {
  const longa = frase(300);
  const r = lerEntrada({ texto: longa });
  assert.equal(r.titulo, 'abcde '.repeat(33).trimEnd());
  assert.equal(r.notas, longa);
  assert.equal(r.cortado, false);
  const duas = lerEntrada({ texto: `${longa}\nfim` });
  assert.equal(duas.titulo, r.titulo);
  assert.equal(duas.notas, `${longa}\nfim`);
  // Uma linha de 201 caracteres sem espaço: o título perde só o que passa.
  const colada = lerEntrada({ texto: 'x'.repeat(LIMITES.tituloTarefa + 1) });
  assert.equal(colada.titulo, 'x'.repeat(LIMITES.tituloTarefa));
  assert.equal(colada.notas, 'x'.repeat(LIMITES.tituloTarefa + 1));
});

test('texto acima do limite das notas: corta em fim de palavra, termina em reticencias e avisa', () => {
  const r = lerEntrada({ texto: frase(3000) });
  assert.equal(r.cortado, true);
  assert.ok(r.notas.endsWith('…'));
  assert.ok(r.notas.length <= LIMITES.notasTarefa);
  // Corte em fim de palavra: o que sobra antes das reticências é um número inteiro de palavras.
  assert.match(r.notas, /^(abcde )*abcde…$/);
  // A próxima palavra não cabe: sobram 1997 caracteres mais as reticências.
  assert.equal(r.notas.length, 1998);
  assert.equal(r.titulo, 'abcde '.repeat(33).trimEnd());

  // No limite exato, nada é cortado; um acima, corta.
  const limite = frase(LIMITES.notasTarefa);
  assert.equal(limite.length, LIMITES.notasTarefa);
  assert.equal(lerEntrada({ texto: limite }).cortado, false);
  assert.equal(lerEntrada({ texto: limite }).notas, limite);
  assert.equal(lerEntrada({ texto: `${limite}x` }).cortado, true);
});

test('o corte nunca deixa meio emoji no fim', () => {
  // 1998 letras e um emoji (dois caracteres) logo depois: o limite cai no meio do par.
  const r = lerEntrada({ texto: `${'x'.repeat(LIMITES.notasTarefa - 2)}💡💡` });
  assert.equal(r.cortado, true);
  assert.equal(r.notas, `${'x'.repeat(LIMITES.notasTarefa - 2)}…`);
  assert.doesNotMatch(r.notas, /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/u);
  // O título cortado também não deixa meio emoji.
  const t = lerEntrada({ texto: `${'x'.repeat(LIMITES.tituloTarefa - 1)}💡 fim` });
  assert.doesNotMatch(t.titulo, /[\uD800-\uDBFF]$/);
});

test('o titulo mais o texto mais a url passam do limite: o corte vale para o conjunto', () => {
  const r = lerEntrada({ titulo: 'T', texto: frase(1990), url: URL_A });
  assert.equal(r.cortado, true);
  assert.equal(r.titulo, 'T');
  assert.ok(r.notas.length <= LIMITES.notasTarefa);
  assert.ok(r.notas.endsWith('…'));
});

// -------------------------------------------------------------- separarEntrada

test('separarEntrada: vazio e sem campos conhecidos', () => {
  assert.deepEqual(separarEntrada(''), { bruto: null, resto: '' });
  assert.deepEqual(separarEntrada('?'), { bruto: null, resto: '' });
  assert.deepEqual(separarEntrada('?a=1&b=2'), { bruto: null, resto: '?a=1&b=2' });
  // Sem o ponto de interrogação também vale; partes vazias somem.
  assert.deepEqual(separarEntrada('a=1&&b=2&'), { bruto: null, resto: '?a=1&b=2' });
  // Só o ponto de interrogação do começo sai; os de dentro dos valores ficam.
  assert.deepEqual(separarEntrada('x=a?b'), { bruto: null, resto: '?x=a?b' });
  assert.deepEqual(separarEntrada('?x=a?b&nova=ideia'), { bruto: { nova: 'ideia' }, resto: '?x=a?b' });
});

test('separarEntrada: so campos conhecidos', () => {
  assert.deepEqual(separarEntrada('?nova=ideia'), { bruto: { nova: 'ideia' }, resto: '' });
  assert.deepEqual(separarEntrada('?titulo=A&texto=B&url=C&nova=tarefa'), {
    bruto: { titulo: 'A', texto: 'B', url: 'C', nova: 'tarefa' },
    resto: '',
  });
});

test('separarEntrada: misturado com desconhecidos, que ficam como estavam', () => {
  assert.deepEqual(separarEntrada('?x=1%202&nova=ideia&y=a+b&z'), {
    bruto: { nova: 'ideia' },
    resto: '?x=1%202&y=a+b&z',
  });
  assert.deepEqual(separarEntrada('?novas=1&nova2=2&Nova=3'), {
    bruto: null,
    resto: '?novas=1&nova2=2&Nova=3',
  });
});

test('separarEntrada: campo repetido vale o primeiro e os outros saem do resto', () => {
  assert.deepEqual(separarEntrada('?texto=a&k=1&texto=b&nova=ideia&nova=tarefa'), {
    bruto: { texto: 'a', nova: 'ideia' },
    resto: '?k=1',
  });
});

test('separarEntrada: %20, + e acento viram texto; valor com igual e sem valor', () => {
  assert.deepEqual(
    separarEntrada('?texto=Ler%20o+cap%C3%ADtulo%203&url=https%3A%2F%2Fexemplo.test%2Fa%3Fb%3D1'),
    {
      bruto: { texto: 'Ler o capítulo 3', url: 'https://exemplo.test/a?b=1' },
      resto: '',
    },
  );
  assert.deepEqual(separarEntrada('?texto=a=b=c&titulo=&url'), {
    bruto: { texto: 'a=b=c', titulo: '', url: '' },
    resto: '',
  });
  // O nome do campo também é decodificado.
  assert.deepEqual(separarEntrada('?%6Eova=ideia'), { bruto: { nova: 'ideia' }, resto: '' });
  // Percentual malformado não lança.
  assert.deepEqual(separarEntrada('?texto=100%&nova=%zz'), {
    bruto: { texto: '100%', nova: '%zz' },
    resto: '',
  });
  assert.equal(separarEntrada('?texto=%E0%A4%A').bruto.texto, '%E0%A4%A');
  assert.equal(separarEntrada('?texto=a%E0%A4%Zb%C3%A9').bruto.texto, 'a%E0%A4%Zbé');
});

test('o endereco inteiro: separar e ler', () => {
  const { bruto } = separarEntrada('?nova=problema&titulo=Alarme&texto=n%C3%A3o+toca');
  assert.deepEqual(lerEntrada(bruto), {
    modo: LISTA_PROBLEMAS,
    titulo: 'Alarme',
    notas: 'não toca',
    cortado: false,
  });
});

// ---------------------------------------------------------------- propriedades

const campo = fc.oneof(
  fc.string({ maxLength: 40 }),
  fc.string({ unit: 'binary', maxLength: 40 }),
  fc.constant(''),
);
const longo = fc.string({ minLength: 150, maxLength: 3500 });
const brutos = fc.oneof(
  fc.anything(),
  fc.record(
    {
      nova: fc.oneof(fc.constantFrom('tarefa', 'ideia', 'problema', 'x'), fc.anything()),
      titulo: fc.oneof(campo, longo, fc.anything()),
      texto: fc.oneof(campo, longo, fc.anything()),
      url: fc.oneof(campo, fc.anything()),
    },
    { requiredKeys: [] },
  ),
);

test('propriedade: nunca lanca; o resultado cabe nos limites e o titulo e uma linha so', () => {
  fc.assert(
    fc.property(brutos, (bruto) => {
      const r = lerEntrada(bruto);
      if (r === null) return;
      assert.ok(r.titulo.length <= LIMITES.tituloTarefa);
      assert.ok(r.notas.length <= LIMITES.notasTarefa);
      assert.ok(!r.titulo.includes('\n'));
      assert.ok([MODO_TAREFA, LISTA_IDEIAS, LISTA_PROBLEMAS].includes(r.modo));
      assert.equal(typeof r.cortado, 'boolean');
    }),
    OPCOES,
  );
});

test('propriedade: com titulo, o Salvar da folha sempre fica ligado', () => {
  fc.assert(
    fc.property(brutos, (bruto) => {
      const r = lerEntrada(bruto);
      if (r === null || r.titulo === '') return;
      assert.notEqual(textoDaCaptura(r.titulo, r.notas), null);
    }),
    OPCOES,
  );
});

test('propriedade: sem corte, nada se perde', () => {
  const semEspaco = (s) => s.replace(/\s+/g, '');
  const limpo = (s) =>
    [...s.replace(/\r\n?/g, '\n')]
      .filter((c) => c !== '\u007F' && (c.charCodeAt(0) >= 0x20 || c === '\n' || c === '\t'))
      .join('')
      .trim();
  fc.assert(
    fc.property(fc.oneof(campo, longo), (texto) => {
      const r = lerEntrada({ texto });
      const esperado = limpo(texto);
      const primeira = esperado.split('\n')[0].trim();
      if (r === null) {
        assert.equal(esperado, '');
      } else if (r.cortado) {
        assert.ok(esperado.length > LIMITES.notasTarefa);
      } else if (primeira.length <= LIMITES.tituloTarefa) {
        // Título mais notas reconstroem o texto, a menos de espaço e linha em branco.
        assert.equal(semEspaco(`${r.titulo}\n${r.notas}`), semEspaco(esperado));
      } else {
        assert.equal(r.notas, esperado);
        assert.ok(esperado.startsWith(r.titulo));
      }
    }),
    OPCOES,
  );
});
