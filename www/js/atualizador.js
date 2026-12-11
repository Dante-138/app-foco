// Atualização do app pela internet, só no APK (no navegador do PC quem atualiza é o service worker,
// www/sw.js). Roda depois que o app abriu:
// 1. avisa o plugin que este código subiu: sem isso ele volta sozinho ao código anterior em 10 s,
//    e o pacote que falhou fica marcado e não volta;
// 2. troca, se preciso, para o mais novo entre o código do APK e os pacotes já baixados (o app
//    recarrega logo na abertura, antes de a pessoa mexer);
// 3. procura no GitHub Pages um pacote mais novo e o baixa, conferido pelo SHA-256. Ele entra na
//    abertura seguinte, pelo passo 2.
// A regra de qual código vale está em nucleo/atualizacao.js. Nenhuma falha daqui (sem rede,
// plugin ausente, anúncio estranho) atrapalha o app: ele segue com o código que tem.

import { BUILD } from './build-info.js';
import {
  carimbado,
  escolherPacote,
  lerAnuncio,
  lerCarimbo,
  nomeDoPacote,
  precisaBaixar,
} from './nucleo/atualizacao.js';

export const ENDERECO_DO_ANUNCIO = 'https://dante-138.github.io/app-foco/atualizacao/versao.json';

export async function atualizar() {
  const { CapacitorUpdater: plugin, Carimbo: carimbo } = window.Capacitor?.Plugins ?? {};
  if (!plugin) return;
  try {
    await plugin.notifyAppReady();
    if (!carimbo || !carimbado(BUILD)) return;

    const apk = lerCarimbo((await carimbo.doApk()).texto);
    if (!apk) return;
    // "raw": a lista pelos registros do plugin, e não pelas pastas em disco. O pacote que falhou
    // tem a pasta apagada (autoDeleteFailed) mas o registro fica, marcado "deleted"; sem ele na
    // lista, o mesmo pacote ruim seria baixado de novo a cada abertura.
    const { bundles: pacotes } = await plugin.list({ raw: true });
    const { bundle: emUso } = await plugin.current();

    const escolhido = escolherPacote(pacotes, apk);
    if (escolhido !== emUso.id) {
      // As duas chamadas recarregam o app com o código escolhido; nada depois delas roda.
      if (escolhido === 'builtin') await plugin.reset();
      else await plugin.set({ id: escolhido });
      return;
    }

    const resposta = await fetch(ENDERECO_DO_ANUNCIO, { cache: 'no-store' });
    if (!resposta.ok) return;
    const anuncio = lerAnuncio(await resposta.json());
    if (!precisaBaixar(anuncio, apk, BUILD, pacotes)) return;
    await plugin.download({
      url: new URL(anuncio.arquivo, ENDERECO_DO_ANUNCIO).href,
      version: nomeDoPacote(anuncio),
      checksum: anuncio.sha256,
    });
  } catch (erro) {
    console.warn('Atualização pela internet:', erro);
  }
}
