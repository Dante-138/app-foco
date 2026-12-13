// Guarda só os primeiros itens de uma sequência, sem segurar o resto. Lógica pura.
//
// primeiros(comparar, limite) devolve { incluir(item), emOrdem(), guardados() }. O resultado de
// emOrdem() é o mesmo de juntar todos os itens, ordenar (ordenação estável, na ordem de
// "comparar") e cortar em "limite": quem empata fica na ordem em que chegou.
//
// Como: a lista só é ordenada e cortada quando passa de "limite" mais FOLGA itens, e o último
// item que coube vira o corte. Depois disso, item que não vem antes do corte nem entra. Assim
// a lista nunca passa de "limite" mais FOLGA itens, e a ordenação custa uma vez por FOLGA
// itens que entram, não uma vez no fim sobre tudo.

export const FOLGA = 1024;

export function primeiros(comparar, limite) {
  let lista = [];
  let corte = null; // último item que coube no último corte; null enquanto não houve corte

  function cortar() {
    lista.sort(comparar);
    if (lista.length >= limite) {
      lista = lista.slice(0, limite);
      corte = lista[limite - 1];
    }
  }

  return {
    incluir(item) {
      if (limite === 0) return;
      if (corte !== null && comparar(item, corte) >= 0) return;
      lista.push(item);
      if (lista.length > limite + FOLGA) cortar();
    },
    emOrdem() {
      cortar();
      return lista.slice();
    },
    guardados: () => lista.length,
  };
}
