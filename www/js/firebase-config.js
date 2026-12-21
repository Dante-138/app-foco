// Configuração do projeto Firebase da sincronia: dois valores públicos (a chave de API da web e o
// ID do projeto; a proteção é a regra do banco, não o segredo desses valores). Vazios, a
// sincronia fica desligada e nada vai para a rede.
export const CONFIG_FIREBASE = Object.freeze({
  chaveDeApi: '',
  projeto: '',
});
