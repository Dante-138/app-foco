// Desfazer e refazer de uma tela, como na nota do Google Keep. Cada foto é o estado da tela, em
// texto, logo antes de uma mudança. Funções puras: devolvem o histórico novo, sem alterar o
// recebido; quem aplica a foto e grava é a interface.

// Passado deste número de passos, o mais antigo sai: a foto de uma rotina grande pesa.
export const LIMITE_DO_HISTORICO = 100;

export const historicoVazio = () => ({ passado: [], futuro: [] });

// Guarda a foto de antes de uma mudança. A mesma foto duas vezes seguidas conta uma vez só, e uma
// mudança nova apaga o que havia para refazer.
export function registrar(historico, foto) {
  if (historico.passado.at(-1) === foto) return historico;
  return { passado: [...historico.passado, foto].slice(-LIMITE_DO_HISTORICO), futuro: [] };
}

// Anda um passo de "origem" para "destino". Foto igual à tela ("atual") não conta como passo.
// Devolve null quando não há passo; senão, as duas pilhas novas e a foto a pôr na tela (a tela
// de agora vai para o destino, para o passo poder ser desfeito).
function andar(origem, destino, atual) {
  const restantes = [...origem];
  let alvo = restantes.pop();
  while (alvo === atual) alvo = restantes.pop();
  if (alvo === undefined) return null;
  return { origem: restantes, destino: [...destino, atual], alvo };
}

// { historico, alvo } ou null quando não há o que desfazer.
export function desfazer(historico, atual) {
  const passo = andar(historico.passado, historico.futuro, atual);
  return passo && { historico: { passado: passo.origem, futuro: passo.destino }, alvo: passo.alvo };
}

// { historico, alvo } ou null quando não há o que refazer.
export function refazer(historico, atual) {
  const passo = andar(historico.futuro, historico.passado, atual);
  return passo && { historico: { passado: passo.destino, futuro: passo.origem }, alvo: passo.alvo };
}

export const podeDesfazer = (historico, atual) => historico.passado.some((foto) => foto !== atual);
export const podeRefazer = (historico, atual) => historico.futuro.some((foto) => foto !== atual);
