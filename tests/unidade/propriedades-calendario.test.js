// Testes por propriedade do calendário do mês (ver propriedades.test.js para a ideia geral).
// A grade tem de cobrir o mês inteiro em semanas de domingo a sábado, para qualquer mês; e o
// que cada dia tem sai de dados quaisquer no formato do app sem exceção, em ordem de horário,
// com a rotina daquele dia da semana e a fração igual à parte dos hábitos listados que foi feita.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { deIso, isoLocal, somaDias } from '../../www/js/nucleo/datas.js';
import { doDia, doMes, gradeDoMes, mesDe, somaMeses } from '../../www/js/nucleo/calendario.js';

const OPCOES = { seed: 20261211, numRuns: 300 };

const mes = fc
  .record({ ano: fc.integer({ min: 1971, max: 2199 }), numero: fc.integer({ min: 1, max: 12 }) })
  .map(({ ano, numero }) => `${ano}-${String(numero).padStart(2, '0')}`);

// Dias em volta de novembro de 2026, para os dados caírem perto do dia pedido.
const BASE = '2026-11-01';
const dia = fc.integer({ min: 0, max: 60 }).map((n) => somaDias(BASE, n));
// Metade das vezes, numa semana só: assim o dia pedido costuma ter registro de hábito (com os
// 61 dias acima, quase nunca tinha, e a fração saía sempre 0).
const diaPerto = fc.oneof(
  fc.integer({ min: 14, max: 20 }).map((n) => somaDias(BASE, n)),
  dia,
);
const hora = fc.option(
  fc
    .tuple(fc.integer({ min: 0, max: 23 }), fc.integer({ min: 0, max: 59 }))
    .map(([h, m]) => [h, m].map((n) => String(n).padStart(2, '0')).join(':')),
);
const titulo = fc.string({ minLength: 1, maxLength: 8 });
const ids = ['a', 'b', 'c'];

const dados = fc.record({
  calendarios: fc.subarray(ids).map((lista) => lista.map((id) => ({ id, nome: `Agenda ${id}`, url: '' }))),
  eventos: fc.array(fc.record({ calendarioId: fc.constantFrom(...ids, 'x'), titulo, dia, hora }), {
    maxLength: 12,
  }),
  tarefas: fc.array(fc.record({ id: titulo, titulo, prazo: fc.option(dia), hora, feita: fc.boolean() }), {
    maxLength: 12,
  }),
  rotinas: fc.array(
    fc.record({ id: titulo, nome: titulo, diasDaSemana: fc.subarray([0, 1, 2, 3, 4, 5, 6]) }),
    { maxLength: 3 },
  ),
  habitos: fc.uniqueArray(
    fc.record({
      id: fc.constantFrom('h1', 'h2', 'h3', 'h4'),
      nome: titulo,
      cor: fc.constant('azul'),
      tipo: fc.constantFrom('simnao', 'numero'),
      meta: fc.option(fc.integer({ min: 1, max: 5 })),
      arquivado: fc.boolean(),
      diasDaSemana: fc.subarray([0, 1, 2, 3, 4, 5, 6]),
    }),
    { selector: (habito) => habito.id, maxLength: 4 },
  ),
  registros: fc.dictionary(
    fc.constantFrom('h1', 'h2', 'h3', 'h4'),
    fc.dictionary(diaPerto, fc.oneof(fc.constantFrom('feito', 'pulado'), fc.integer({ min: 0, max: 6 }))),
  ),
  pausas: fc.array(
    fc.tuple(dia, dia).map(([a, b]) => ({ id: 'p', nome: 'Pausa', de: a <= b ? a : b, ate: a <= b ? b : a })),
    { maxLength: 2 },
  ),
});

test('propriedade: a grade cobre o mês inteiro em semanas seguidas de domingo a sábado', () => {
  fc.assert(
    fc.property(mes, (m) => {
      const semanas = gradeDoMes(m);
      const dias = semanas.flat();
      assert.ok(semanas.length >= 4 && semanas.length <= 6, `${m}: ${semanas.length} semanas`);
      assert.ok(semanas.every((semana) => semana.length === 7));
      assert.equal(deIso(dias[0]).getDay(), 0);
      assert.equal(deIso(dias.at(-1)).getDay(), 6);
      for (let i = 1; i < dias.length; i += 1) assert.equal(dias[i], somaDias(dias[i - 1], 1));
      // Todo dia do mês está lá, uma vez; os vizinhos não passam de uma semana em cada ponta.
      const doMesmo = dias.filter((d) => mesDe(d) === m);
      assert.equal(doMesmo[0], `${m}-01`);
      assert.equal(mesDe(somaDias(doMesmo.at(-1), 1)), somaMeses(m, 1));
      assert.ok(dias.indexOf(doMesmo[0]) < 7 && dias.length - 1 - dias.indexOf(doMesmo.at(-1)) < 7);
    }),
    OPCOES,
  );
});

test('propriedade: somar meses em dois passos dá o mesmo que somar de uma vez', () => {
  const passo = fc.integer({ min: -30, max: 30 });
  fc.assert(
    fc.property(mes, passo, passo, (m, a, b) => {
      assert.equal(somaMeses(somaMeses(m, a), b), somaMeses(m, a + b));
      assert.equal(
        somaMeses(m, a),
        mesDe(isoLocal(new Date(Number(m.slice(0, 4)), Number(m.slice(5)) - 1 + a, 1))),
      );
    }),
    OPCOES,
  );
});

const chave = (item) => [item.hora ?? '', item.tipo === 'evento' ? 0 : 1];

test('propriedade: o dia sai de qualquer dado do app, em ordem de horário, com a rotina e a fração do dia', () => {
  fc.assert(
    fc.property(dados, diaPerto, diaPerto, (d, pedido, hoje) => {
      const resultado = doDia(d, pedido, hoje);
      // Em ordem: hora (sem hora primeiro) e, na mesma hora, o evento antes da tarefa.
      resultado.agenda.slice(1).forEach((item, i) => {
        const [antes, depois] = [chave(resultado.agenda[i]), chave(item)];
        assert.ok(antes[0] < depois[0] || (antes[0] === depois[0] && antes[1] <= depois[1]));
      });
      // Só o que é do dia: a tarefa com o prazo nele, o evento de um calendário da lista.
      const doPedido = d.tarefas.filter((t) => t.prazo === pedido).length;
      assert.equal(resultado.agenda.filter((item) => item.tipo === 'tarefa').length, doPedido);
      const calendarios = new Set(d.calendarios.map((c) => c.id));
      const eventos = d.eventos.filter((e) => e.dia === pedido && calendarios.has(e.calendarioId)).length;
      assert.equal(resultado.agenda.filter((item) => item.tipo === 'evento').length, eventos);
      // A rotina é a primeira da faixa que abre nesse dia da semana.
      const rotina = d.rotinas.find((r) => r.diasDaSemana.includes(deIso(pedido).getDay()));
      assert.deepEqual(resultado.rotina, rotina ? { id: rotina.id, nome: rotina.nome } : null);
      // Arquivado nunca conta; a fração só existe até hoje e com algum hábito, e é a parte dos
      // hábitos listados no dia que foi feita.
      const arquivados = new Set(d.habitos.filter((h) => h.arquivado).map((h) => h.id));
      assert.ok(resultado.habitos.every((h) => !arquivados.has(h.id)));
      if (pedido > hoje || !resultado.habitos.length) assert.equal(resultado.fracao, null);
      else {
        const feitos = resultado.habitos.filter((h) => h.feito).length;
        assert.equal(resultado.fracao, feitos / resultado.habitos.length);
        assert.ok(resultado.fracao >= 0 && resultado.fracao <= 1);
      }
    }),
    OPCOES,
  );
});

test('propriedade: o mês tem os mesmos dias da grade, com hoje marcado só nele', () => {
  fc.assert(
    fc.property(dados, dia, (d, hoje) => {
      const m = mesDe(hoje);
      const dias = doMes(d, m, hoje).flat();
      assert.deepEqual(
        dias.map((x) => x.dia),
        gradeDoMes(m).flat(),
      );
      assert.deepEqual(
        dias.filter((x) => x.hoje).map((x) => x.dia),
        [hoje],
      );
      assert.ok(dias.every((x) => x.foraDoMes === (mesDe(x.dia) !== m)));
    }),
    { ...OPCOES, numRuns: 60 },
  );
});
