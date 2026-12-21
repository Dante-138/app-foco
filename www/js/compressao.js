// Gzip do texto da sincronia, com as classes da plataforma (CompressionStream e
// DecompressionStream: navegador, WebView do Android e Node). É assíncrono e depende do ambiente,
// por isso fica fora do núcleo. O conteúdo é UTF-8.

export const compressaoDisponivel = () =>
  typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

async function passar(bytes, fluxo) {
  const resposta = new Response(new Blob([bytes]).stream().pipeThrough(fluxo));
  return new Uint8Array(await resposta.arrayBuffer());
}

// O gzip (bytes) do texto.
export const comprimir = (texto) => passar(new TextEncoder().encode(texto), new CompressionStream('gzip'));

// O texto do gzip, ou null se os bytes não forem um gzip inteiro de UTF-8 válido.
export async function descomprimir(bytes) {
  try {
    const abertos = await passar(bytes, new DecompressionStream('gzip'));
    return new TextDecoder('utf-8', { fatal: true }).decode(abertos);
  } catch {
    return null;
  }
}
