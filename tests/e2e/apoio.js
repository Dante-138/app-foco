// Apoio dos testes de ponta a ponta que ficam em arquivo próprio (um arquivo por assunto, para
// dois PRs não acrescentarem testes no mesmo trecho). Mesmo jeito de abrir do app.test.js: o app
// de verdade, servido pelo servidor do projeto, em um Chrome real, com contexto novo por teste.

import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { chromium } from 'playwright-core';
import { iniciarServidor } from '../../tools/serve.mjs';
import { abrirComRedeEstavel, TENTATIVAS } from '../../tools/rede-dos-testes.mjs';

export const CHAVE = 'foco:v1';
export const ESPERA = { timeout: 5000 };

export const visivel = (alvo) => alvo.waitFor({ state: 'visible', ...ESPERA });
export const botao = (pagina, nome) => pagina.getByRole('button', { name: nome, exact: true });
export const lerSalvo = (pagina, chave) => pagina.evaluate((k) => localStorage.getItem(k), chave);
export const aviso = (pagina) => pagina.locator('.aviso');
// Como no Loop: segurar a célula do hábito marca o dia; o toque abre a janela do dia.
export const marcarCelula = (alvo) => alvo.click({ delay: 800 });

// O alvo está visível e é o que se vê no centro dele: o aviso de baixo fica no corpo da página,
// atrás de qualquer folha aberta, e "visível" não olha o que está por cima. Repete até o limite.
export async function porCima(alvo) {
  await visivel(alvo);
  const limite = Date.now() + ESPERA.timeout;
  // evaluateAll não espera o elemento: se o aviso some antes de aparecer por cima, a conferência
  // reprova no limite em vez de ficar presa na espera do localizador.
  const estaPorCima = async () =>
    (
      await alvo.evaluateAll((els) =>
        els.map((el) => {
          const caixa = el.getBoundingClientRect();
          const topo = document.elementFromPoint(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
          return topo === el || el.contains(topo);
        }),
      )
    ).includes(true);
  while (!(await estaPorCima())) {
    assert.ok(Date.now() < limite, 'outra camada cobre o aviso');
    await alvo.page().waitForTimeout(50);
  }
}

// Tira da página o aviso que sobrou do passo anterior (ele dura alguns segundos), para a
// conferência seguinte não passar por ele.
export const semAviso = (pagina) =>
  aviso(pagina).evaluateAll((els) => {
    for (const el of els) el.remove();
  });

// Recarrega a página depois que o histórico assentou. Fechar uma folha desfaz a guarda
// do histórico com um history.back() que só termina um instante depois; recarregar no
// meio disso aborta a navegação (net::ERR_ABORTED). Assentado quer dizer: a guarda
// existe se, e somente se, há uma folha aberta.
export const assentado = (pagina) =>
  pagina.waitForFunction(
    () => (document.querySelector('dialog[open]') !== null) === (window.history.state?.folha === true),
    null,
    ESPERA,
  );

export async function recarregar(pagina) {
  await assentado(pagina);
  await pagina.reload();
}

// Sobe o servidor e o navegador para o arquivo de teste que chamar, e devolve "abrir".
// salvo: texto gravado no armazenamento antes de o app carregar (undefined = nada salvo).
// celular: tela do Galaxy A36, com toque e a regra de janela do Chrome do Android.
// preparar: chamado com o contexto antes de o app carregar (relógio fixo, plugin de mentira).
// errosDeAmbiente: só para o teste do próprio apoio; o padrão é a lista de tools/rede-dos-testes.mjs.
// Se a rede da máquina muda no meio da carga, abre de novo do zero (contexto novo), até TENTATIVAS vezes.
export function prepararNavegador({ errosDeAmbiente } = {}) {
  let servidor;
  let url;
  let navegador;

  before(async () => {
    const iniciado = await iniciarServidor(0);
    servidor = iniciado.servidor;
    url = iniciado.url;
    navegador = await chromium.launch({ channel: 'chrome' });
  });

  after(async () => {
    await navegador?.close();
    servidor?.close();
  });

  // Uma tentativa é a abertura inteira: contexto novo, preparar, página, escutas, semente e goto.
  async function tentar({ salvo, celular, preparar }) {
    const contexto = await navegador.newContext({
      viewport: { width: 500, height: 1000 },
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
      colorScheme: 'dark',
      hasTouch: celular,
      ...(celular
        ? { isMobile: true, viewport: { width: 501, height: 1085 }, deviceScaleFactor: 2.15625 }
        : {}),
    });
    try {
      await preparar?.(contexto);

      const erros = [];
      const falhas = [];
      const pagina = await contexto.newPage();
      pagina.on('pageerror', (erro) => erros.push(`exceção: ${erro.message}`));
      pagina.on('console', (mensagem) => {
        if (mensagem.type() === 'error') erros.push(`console: ${mensagem.text()}`);
      });
      pagina.on('requestfailed', (requisicao) => falhas.push(requisicao.failure()?.errorText ?? ''));

      if (salvo !== undefined) {
        // Só na primeira abertura da aba: recarregar a página não repõe o valor original.
        await contexto.addInitScript(
          ([chave, valor]) => {
            if (sessionStorage.getItem('teste:semeado')) return;
            sessionStorage.setItem('teste:semeado', '1');
            localStorage.setItem(chave, valor);
          },
          [CHAVE, salvo],
        );
      }

      await pagina.goto(url);
      return { contexto, pagina, erros, falhas };
    } catch (erro) {
      await contexto.close();
      throw erro;
    }
  }

  return async function abrir(t, { salvo, celular = false, preparar } = {}) {
    const { contexto, pagina, erros } = await abrirComRedeEstavel(
      () => tentar({ salvo, celular, preparar }),
      {
        erros: errosDeAmbiente,
        desfazer: (aberto) => aberto.contexto.close(),
        avisar: (n) =>
          t.diagnostic(`rede mudou durante a carga: abrindo de novo (tentativa ${n + 1} de ${TENTATIVAS})`),
      },
    );
    t.after(() => contexto.close());
    return { pagina, erros };
  };
}

// Ajustes é uma lista de seções (nucleo/ajustes.js). Com a lista aberta, entra na seção pelo id.
export const resumoDaSecao = (pagina, id) =>
  pagina.locator(`[data-secao="${id}"] .ajuste-resumo`).textContent();

export async function entrarNaSecao(pagina, id) {
  await pagina.locator(`[data-secao="${id}"] .ajuste-linha`).click();
  await pagina.getByRole('button', { name: 'Voltar', exact: true }).waitFor({ state: 'visible', ...ESPERA });
}

// Da página de uma seção: o voltar da barra leva à lista, e o seguinte fecha os Ajustes.
export async function fecharAjustes(pagina) {
  const voltar = pagina.getByRole('button', { name: 'Voltar', exact: true });
  await voltar.click();
  await pagina.locator('.ajuste-lista').waitFor({ state: 'visible', ...ESPERA });
  await voltar.click();
  await pagina.waitForFunction(() => !document.querySelector('dialog'), null, ESPERA);
}
