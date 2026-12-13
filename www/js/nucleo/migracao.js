// Atualização dos dados salvos por versões anteriores do app.
// A migração roda antes da validação (esquema.js) e recebe dados ainda não
// conferidos, então cada passo precisa tolerar campos ausentes ou malformados.

export const VERSAO = 12;

// A v1 guardava a cor do hábito como hexadecimal. A v2 guarda a chave da
// paleta, para a cor acompanhar o tema claro ou escuro.
const CORES_V1 = {
  '#ffd95a': 'amarelo',
  '#ff9f5a': 'laranja',
  '#ff6b6b': 'vermelho',
  '#f472a6': 'rosa',
  '#b09cf2': 'lilas',
  '#5aaaf5': 'azul',
  '#4fd1c5': 'ciano',
  '#6fd08c': 'verde',
  '#f2f2f2': 'neutro',
};

function v1ParaV2(dados) {
  if (!Array.isArray(dados.habitos)) return;
  for (const habito of dados.habitos) {
    // Cor fora da tabela fica como está: a validação troca pela cor padrão.
    if (habito && Object.hasOwn(CORES_V1, habito.cor)) habito.cor = CORES_V1[habito.cor];
  }
}

// A v3 acrescenta o arquivamento de hábitos, os filtros da grade e a ordem das
// tarefas. Não há o que converter: os campos novos nascem com o valor padrão na
// validação (esquema.js), que reproduz o comportamento de antes. O número sobe
// para uma versão antiga do app não abrir estes dados e apagar, ao gravar, os
// campos que ela não conhece.

// A v4 acrescenta, nas rotinas, a opção de mandar os itens marcados para o fim e a
// ligação de um item a um hábito; nas
// tarefas, o horário, a repetição e a opção de lembretes. Como na v3, não há o que converter: os campos novos nascem com o
// valor padrão na validação.

// A v5 acrescenta a nota de um dia de um hábito. Como nas anteriores, não há o que
// converter: sem notas, o campo nasce vazio na validação.

// A v6 acrescenta os dias da semana em que o hábito vale. Sem o campo, o hábito vale
// todo dia, como antes: a validação preenche os sete dias.

// A v7 acrescenta os dias da semana em que cada rotina abre sozinha e o dia em que essa
// escolha já foi feita. Não há o que converter: sem o campo, a rotina não tem dia nenhum
// e nada muda sozinho, como antes.

// A v8 acrescenta os avisos antecipados da tarefa (dias antes do prazo). Não há o que
// converter: sem o campo, a tarefa avisa só no prazo, como antes.

// A v9 acrescenta a hora do lembrete do hábito e quais avisos do dia estão ligados. Não há
// o que converter: sem os campos, o hábito não tem lembrete e os avisos nascem no padrão.

// A v10 acrescenta as pausas (férias e feriados). Não há o que converter: sem o campo, não
// há pausa nenhuma e as contas dos hábitos ficam como antes.

// A v11 acrescenta as subtarefas da tarefa. Não há o que converter: sem o campo, a tarefa
// não tem subtarefa nenhuma, como antes.

// A v12 acrescenta os grupos de alarmes e os alarmes. Não há o que converter: sem as chaves, não
// há alarme nenhum, como antes.

// Cada passo sobe uma versão. Altera e devolve o próprio objeto.
// Quem chama garante que dados.versao é um inteiro entre 1 e VERSAO.
export function migrar(dados) {
  if (dados.versao < 2) {
    v1ParaV2(dados);
    dados.versao = 2;
  }
  if (dados.versao < 3) dados.versao = 3;
  if (dados.versao < 4) dados.versao = 4;
  if (dados.versao < 5) dados.versao = 5;
  if (dados.versao < 6) dados.versao = 6;
  if (dados.versao < 7) dados.versao = 7;
  if (dados.versao < 8) dados.versao = 8;
  if (dados.versao < 9) dados.versao = 9;
  if (dados.versao < 10) dados.versao = 10;
  if (dados.versao < 11) dados.versao = 11;
  if (dados.versao < 12) dados.versao = 12;
  return dados;
}
