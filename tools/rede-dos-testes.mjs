// Abrir a página de novo quando a rede da máquina muda no meio da carga, nos testes de ponta a
// ponta. Lógica pura: não importa o Playwright, para os testes de unidade rodarem sem navegador.
// Fica em tools/, e não em tests/e2e, porque o teste de unidade dela roda também no teste de
// mutação, que não copia tests/e2e.
//
// A rede sem fio da máquina de teste reautentica várias vezes por hora, e a cada vez o Chrome
// fecha as conexões em andamento, até as de localhost. Se isso cai na carga da página, a
// navegação falha ou um módulo não chega, e o app não sobe. Só esse erro conta como falha de
// ambiente: qualquer outro continua sendo assunto do teste.

export const ERROS_DE_AMBIENTE = ['net::ERR_NETWORK_CHANGED'];

// Quantas vezes abrir, no máximo, quando quem chama não diz. Quem escreve o aviso usa o mesmo número.
export const TENTATIVAS = 3;

export function ehErroDeAmbiente(texto, erros = ERROS_DE_AMBIENTE) {
  return typeof texto === 'string' && erros.some((erro) => texto.includes(erro));
}

// "tentar(n)" abre do zero e devolve um objeto com "falhas": os textos de erro das requisições que
// falharam durante a carga. "desfazer(resultado)" descarta uma abertura que será refeita, e
// "avisar(n, texto)" conta que a tentativa n caiu por troca de rede e que haverá outra.
export async function abrirComRedeEstavel(
  tentar,
  { tentativas = TENTATIVAS, erros = ERROS_DE_AMBIENTE, desfazer, avisar } = {},
) {
  let ultimo;
  for (let n = 1; n <= tentativas; n++) {
    let resultado;
    let motivo;
    try {
      resultado = await tentar(n);
      motivo = resultado.falhas.find((falha) => ehErroDeAmbiente(falha, erros));
    } catch (erro) {
      if (!ehErroDeAmbiente(erro?.message, erros)) throw erro;
      motivo = erro.message;
    }
    if (motivo === undefined) return resultado;

    if (resultado !== undefined) await desfazer?.(resultado);
    ultimo = motivo;
    if (n < tentativas) avisar?.(n, motivo);
  }
  throw new Error(`a rede mudou em ${tentativas} tentativas seguidas: ${ultimo}`);
}
