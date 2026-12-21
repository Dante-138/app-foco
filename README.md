# Foco

App de organização pessoal que junta em um lugar só o que costuma ficar espalhado em três:
rotinas do dia, hábitos e tarefas com prazo.

> Nome provisório. Projeto em desenvolvimento.

## O que tem hoje

- **Rotinas**: como as notas de lista do Google Keep. A aba mostra as rotinas em cartões, com a
  busca no alto; tocar abre a nota, segurar seleciona e arrastar muda a ordem. Na nota, cada
  linha se edita no lugar, a alça arrasta para cima e para baixo e, para os lados, muda o recuo
  (item principal e subitem), e a barra de baixo desfaz e refaz. As marcas zeram sozinhas no dia
  seguinte, e o item marcado desce para "N itens marcados". Um item pode ser ligado a um hábito:
  marcar o item marca o hábito no dia. Cada rotina pode ter dias da semana (menu da nota, "Dias
  da semana"): ao virar o dia, a rotina do dia vai para o Painel e para o alto da lista.
- **Hábitos**: igual ao Loop Habit Tracker. Grade com um hábito por linha e um dia por coluna
  (feito, não feito, pulado), além de hábitos mensuráveis com meta diária; o anel mostra a
  pontuação. No topo, o + (pergunta o tipo: sim ou não, ou mensurável), o filtro (ocultar
  arquivado, ocultar marcado e ordenar por nome, cor, pontuação ou status) e o ⋮ (Ajustes).
  Segurar o nome seleciona (editar, mudar cor, arquivar, excluir) e, sem soltar, arrasta para
  mudar a ordem. O toque no nome abre a tela do hábito: visão geral, estabilidade, histórico,
  calendário (com edição dos dias), correntes mais longas e frequência. O toque curto na célula
  marca e desmarca o dia (no mensurável, abre o campo do valor); segurar abre a folha dele: o
  estado (feito, folga ou vazio; quantidade, no mensurável) e uma nota.
  Férias e feriados (em Ajustes) deixam todos os hábitos de folga nos dias da pausa: a sequência
  não quebra e a pontuação não cai. Marcar num dia de pausa continua valendo.
- **Tarefas**: listas com prazo e horário, agrupadas em Atrasadas, Hoje, Amanhã, datas e Sem data,
  ou em outra ordem (estrela, título, mais recentes). Uma tarefa pode se repetir a cada N dias,
  semanas, meses ou anos. Segurar o nome de uma lista abre o menu dela, com renomear, mover na
  faixa e excluir. Toda pendente com prazo mostra a contagem regressiva ("em 6 dias"); a
  atrasada fica em vermelho, com a data que tinha e há quanto venceu. "Nova conta mensal" (no
  menu da lista ou no atalho da tarefa nova) cria a conta já repetindo todo mês, com o valor
  no título. Uma tarefa pode ter subtarefas: a linha mostra quantas estão feitas, e a tarefa
  que repete leva as subtarefas, por fazer, para a próxima ocorrência.
- **Lembretes**: no app Android, a tarefa com prazo avisa por notificação, na hora marcada ou
  às 9h quando só tem a data. "Avisar antes" (1, 3 ou 7 dias) acrescenta avisos antecipados e,
  se a tarefa continuar pendente, um aviso na manhã seguinte ao vencimento.
- **Avisos do dia**: também por notificação, cada um com o seu interruptor em Ajustes (a rotina
  no relógio nasce desligada; os outros, ligados). Resumo
  da manhã às 7h (rotina, hábitos e tarefas do dia), revisão da noite às 22h (o que falta), a
  rotina no relógio (cada item com horário avisa na hora, se ainda não foi marcado) e o
  lembrete do hábito, na hora escolhida na edição dele, com o botão "Feito" na própria
  notificação. Hábito ligado a um item de rotina com horário é avisado pela rotina, sem repetir.
- **Painel**: o painel do dia, de cima para baixo: a data (abre o calendário) com o clima numa
  linha; três barras, Disciplina, Execução e Entrega, que mostram o número e abrem uma folha
  com de onde ele vem; "Agora", com o item da rotina do horário atual em destaque e os três
  seguintes (rotina toda feita vira a linha "Rotina feita"); os hábitos que faltam hoje, com a
  mesma célula da aba Hábitos (toque marca, segurar abre o dia) e, na linha do hábito, um sinal
  discreto se a sequência acaba hoje; as tarefas atrasadas (com a data) e as de hoje, com a
  última linha "Amanhã: N"; a agenda de hoje e dos dois dias seguintes; e o próximo aviso que o
  app vai disparar. Bloco sem nada não aparece. O título de cada bloco (ou segurar o bloco) abre
  a aba. Marcar ali muda o mesmo dado da aba de origem, sem a tela pular. O Painel abre na hora
  com o que está guardado; a agenda e o clima vêm do que foi lido por último.
- **Agenda e clima**: no app Android, o Painel mostra os eventos de hoje e dos dois dias seguintes dos
  calendários cadastrados em Ajustes (link iCal do Google Calendar ou do Blackboard, até cinco) e
  uma linha com o clima de São Paulo, pelo [Open-Meteo](https://open-meteo.com). Os dois nascem
  desligados. O que foi lido fica guardado: sem rede, o Painel mostra a última leitura.
- **Calendário**: tocar na data do Painel abre o mês, com a semana começando no domingo. Cada
  dia mostra marcas pequenas: os eventos da agenda (na cor do calendário), as tarefas com data,
  o nome da rotina daquele dia da semana e, até hoje, um anel com a parte dos hábitos feitos.
  Tocar num dia lista embaixo os eventos e as tarefas em ordem de horário, a rotina e os
  hábitos; dá para concluir a tarefa ali e tocar nela para abrir. Os eventos vêm da última
  leitura da agenda, sem chamada de rede nova. A leitura guarda a janela de 7 dias antes de hoje
  até 42 dias depois (50 dias, com até 300 eventos por calendário): fora dela, os dias aparecem
  sem eventos. O Painel mostra só hoje e os dois dias seguintes.
- **Alarmes**: a tela "Alarmes" (pelo bloco "Próximo alarme" do Painel ou por Ajustes >
  Notificações) guarda alarmes soltos ou em grupos, cada grupo com uma chave que liga e desliga
  todos sem perder o estado de cada um. Um alarme tem hora, rótulo e dias da semana (sem dias,
  toca uma vez, hoje ou amanhã), e "Adicionar sequência" cria vários de uma vez, de tantos em
  tantos minutos. A tela avisa quando as notificações estão desligadas. Ainda não existe: tela
  cheia ao tocar, soneca nem a parte nativa; por ora o alarme chega como notificação e pode
  atrasar alguns minutos. O app agenda as notificações dos próximos 7 dias (até 60), e refaz o
  plano ao abrir, ao voltar para o app e a cada mudança nos dados: se ele ficar fechado mais de 7
  dias, os alarmes param de avisar até o app ser aberto de novo.
- **Gestos**: deslizar o dedo para o lado troca de aba, na ordem da barra: Painel, Hábitos,
  Rotinas, Tarefas. O app abre na última aba usada; na primeira vez, em Rotinas.
- **Ajustes**: uma lista de seções (Aparência, Notificações, Pausas, Agenda e clima, Sincronia, Dados e
  Sobre), cada uma com o valor atual embaixo do nome; o toque abre a página da seção, e a seta ou o
  botão voltar do Android voltam à lista.
- **Tema**: escuro (padrão), claro ou o do sistema, em Ajustes > Aparência.
- **Backup**: em Ajustes, copiar todos os dados como texto e restaurar colando esse texto.
  O app confere o que foi colado e pede confirmação antes de substituir.

## Como rodar

Requer Node.js 22.8 ou mais novo. No navegador o app não tem dependências nem etapa de build;
o app Android usa o Capacitor, o plugin de notificações locais dele e, para a agenda e o clima,
o plugin de HTTP que já vem no Capacitor.

```bash
node tools/serve.mjs
```

Abra `http://localhost:8137`.

Para abrir em um celular Android ligado por USB, com a depuração ativada:

```bash
adb reverse tcp:8137 tcp:8137
```

Depois acesse `http://localhost:8137` no Chrome do celular.

### No navegador do PC, sem instalar nada

A cada merge na `main`, o workflow Pages publica o app em
`https://dante-138.github.io/app-foco/`: o mesmo `www/` do APK, com o carimbo do build. No Chrome ou
no Edge, o ícone de instalar na barra de endereço abre o app em janela própria, e depois da
primeira visita ele abre sem rede (service worker `www/sw.js`, preenchido por
`tools/montar-web.mjs`). Os dados ficam no navegador de cada aparelho: o PC e o celular ainda não
se enxergam.

Para conferir o que vai ser publicado:

```bash
node tools/montar-web.mjs _site
```

Antes do primeiro deploy, o dono liga o Pages uma vez: Settings > Pages > Source "GitHub Actions".
Sem isso o workflow só avisa e termina verde. Ligado o Pages, a primeira publicação sai no próximo
merge na `main` ou na hora, em Actions > Pages > Run workflow.

### Anotar sem abrir o app: entrada de fora

O app abre a folha "Nova tarefa" já preenchida a partir de fora, por duas portas com os mesmos
quatro campos, todos opcionais (só valor de texto conta):

- `nova`: `tarefa`, `ideia` ou `problema`, o modo da folha (é o que os atalhos pedem);
- `titulo`, `texto` e `url`: o texto a anotar (o que o "Compartilhar" do sistema entrega). Sem
  `nova`, texto abre como Ideia.

A primeira porta é o endereço da página: `./?nova=ideia` ou `./?titulo=...&texto=...&url=...`. O
manifesto da versão web já declara isso: o `share_target` (o app aparece no "Compartilhar" do
sistema) e os atalhos do ícone "Nova tarefa", "Nova ideia" e "Novo problema". A segunda é o evento
`foco:entrada` no `document`, com esses campos no `detail`: é por ele que o lado Android vai
entregar o texto compartilhado e os atalhos do ícone. Nada é gravado sem o toque em Salvar, e o
rascunho que a pessoa tinha digitado nunca é apagado. Com uma folha ou diálogo aberto, a entrada
espera a tela ficar livre. A regra está em `www/js/nucleo/entrada.js`.

## Desenvolvimento

Quem edita o quê, o fluxo de PR e as armadilhas conhecidas estão em [AGENTS.md](AGENTS.md).

Fora o Capacitor, as dependências são só de desenvolvimento (ESLint, Prettier e playwright-core). Os testes usam
o executor nativo do Node; os de ponta a ponta abrem o Google Chrome instalado na máquina.

```bash
npm install         # uma vez
npm run dev         # servidor local em http://localhost:8137
npm run check       # o portão inteiro: commits, rotas de fuga, lint, formatação, testes de unidade e de ponta a ponta
npm run commits     # só as mensagens de commit do branch, contra a origin/main
npm run escapes     # só as rotas de fuga: test.only, .skip, "c8 ignore", "Stryker disable", eslint-disable
npm run test:mutation  # teste de mutação do núcleo (uns 3 minutos; roda sozinho no CI)
npm run format      # formata o código com o Prettier
```

O repositório traz um gancho de `pre-push` (pasta `.githooks`) que confere as mensagens dos
commits antes de eles saírem da máquina. Ative uma vez por clone:

```bash
git config core.hooksPath .githooks
```

Vale a pena porque commit enviado com mensagem fora do padrão não tem conserto simples: a
`main` e os branches enviados não aceitam reescrita de histórico, então o jeito é refazer o
branch com outro nome.

O mesmo portão reprova nomes e dados que não podem ir para um repositório público, a partir de
uma lista que nunca fica no repositório: um termo por linha em
`~/.config/portao-de-qualidade/termos-proibidos.txt` (ou no arquivo de
`ARQUIVO_TERMOS_PROIBIDOS`), e no CI o secret `TERMOS_PROIBIDOS`. Maiúscula e acento não
contam, e o aviso diz só o número do termo na lista.

## APK Android

O app é empacotado com o Capacitor (pasta `android/`). O APK é compilado dentro do Docker:
não é preciso instalar Java nem Android Studio.

A assinatura usa uma chave fixa, criada uma vez e guardada fora do repositório, em uma pasta
com dois arquivos: `foco.jks` (a keystore) e `assinatura.properties` (modelo em
`docker/android/assinatura.properties.exemplo`). Um APK assinado com outra chave só instala
depois de desinstalar o app, e isso apaga os dados. Por isso a chave nunca muda e precisa de
cópia de segurança.

```bash
pwsh tools/apk.ps1 -AceitoLicencaAndroid
```

- `-AceitoLicencaAndroid` declara o aceite da
  [licença do Android SDK](https://developer.android.com/studio/terms), exigido para baixá-lo.
- O APK sai em `saida/foco.apk`. Para instalar com o celular ligado por USB:
  `adb install -r saida/foco.apk`.
- No fim o script apaga do Docker tudo o que criou (imagem, volume e construtor de build) e
  nada além disso. Para vários builds seguidos, use `-Manter` e termine com `-Limpar`.
- `-Simular` mostra os comandos sem executar.
- O APK leva um carimbo com a versão, o commit e a data do build, mostrado em Ajustes > Sobre.
  É o que identifica o app instalado ao relatar um defeito.
- `-Tipo debug` gera `saida/foco-debug.apk`: o mesmo app, com a mesma chave, mas
  inspecionável pelo cabo USB. Um instala por cima do outro sem apagar os dados.

### No celular, pelo adb (cabo ou Wi-Fi)

`tools/aparelho.mjs` faz o que antes era um comando solto por vez. Fala com o app instalado pelo
WebView, então o app precisa ser o APK de depuração (`-Tipo debug`), que instala por cima do de
release sem apagar os dados.

```bash
node tools/aparelho.mjs copia                           # salva no PC o que o app tem guardado
node tools/aparelho.mjs instalar saida/foco-debug.apk   # copia, instala por cima e confere os dados
node tools/aparelho.mjs conferir                        # abre o app: abas, erros no console e dados
```

- A instalação só começa depois da cópia salva e termina comparando os dados de antes e de
  depois. Se alguma contagem cair, ou se o app deixar de responder ao PC depois de instalar
  (nada conferido), ela termina com erro e aponta a cópia.
- No celular, só entra o APK pedido: o script não instala o driver do Playwright nem outro app.
- Nunca desinstala (desinstalar apaga os dados) e nunca desbloqueia a tela: com o celular
  bloqueado, ela para e pede o desbloqueio.
- As cópias ficam em `~/foco-copias` (ou na pasta de `FOCO_COPIAS`, ou em `--pasta`), fora do
  repositório, porque têm os dados de verdade.
- `--pr` usa o app de PR, `--rebaixar` instala um APK de versão mais antiga (os dados ficam) e
  `--aparelho <serial>` escolhe o aparelho quando há mais de um.
- Com o APK de release instalado, o PC não consegue ler os dados. Guarde a cópia pelo próprio
  app (Ajustes > Dados > Copiar dados) e instale o de depuração com `--copiei-pelo-app`.
- Sem cabo: no celular, Opções do desenvolvedor > Depuração por Wi-Fi > Parear com código. No
  PC, `adb pair IP:PORTA` com o código da tela, e depois `adb connect IP:PORTA` com a porta que
  aparece na tela da depuração por Wi-Fi. O PC e o celular ficam na mesma rede. Depois de
  reiniciar o celular, a porta muda: rode `adb connect` de novo com a porta nova.

### Atualização pela internet

O APK se atualiza sozinho, sem cabo. A cada merge na `main`, o workflow Pages publica também o
pacote do app (`atualizacao/foco-<versão>.zip`) e o anúncio `atualizacao/versao.json`, com o
momento do commit, a parte nativa e o SHA-256 do zip (`tools/montar-web.mjs`). O plugin
[@capgo/capacitor-updater](https://github.com/Cap-go/capacitor-updater) (MPL-2.0), em modo manual e
sem a nuvem da Capgo, faz o resto, guiado por `www/js/atualizador.js`:

- ao abrir, o app lê o anúncio e baixa o pacote novo; ele entra na abertura seguinte, logo no
  início, antes de a pessoa mexer;
- o pacote só entra se o SHA-256 bater e se tiver sido montado para a mesma parte nativa do APK
  (plugins, configuração do Capacitor e projeto Android): mudança nativa pede APK novo;
- vale sempre o código mais novo entre o do APK e os pacotes baixados. O pacote leva a hora do
  commit (reexecutar um workflow antigo do Pages não passa código velho por novo), e o APK do
  workflow Release também; o APK de teste leva a hora do build. Um APK de teste instalado por
  cima continua valendo até a próxima publicação (o plugin `Carimbo` do projeto Android entrega
  ao atualizador o carimbo do APK instalado);
- se o pacote novo não abrir em 10 segundos, o plugin volta sozinho ao anterior e apaga o pacote,
  mas guarda o registro dele: aquele pacote não é baixado de novo, e o próximo merge corrige;
- os dados ficam onde estão: a página continua em `https://localhost`. Nada sai do aparelho, o
  app só baixa, e as estatísticas do plugin ficam desligadas (`statsUrl` vazio em
  `capacitor.config.json`).

A primeira vez, o APK com o plugin vai por cabo ou adb sem fio. Depois disso, basta o merge.

### APK de PR

Todo pull request ganha um APK para testar no celular antes do merge: o job `Android` anexa
`foco-pr-N.apk` à rodada do CI (aba Checks do PR, Artifacts; fica 7 dias). É um app à parte,
"Foco PR" (`io.github.dante138.foco.pr`), que instala ao lado do app de verdade e não toca nos
dados dele. Abre com dados de demonstração (`tools/dados-de-demonstracao.mjs`): rotinas,
hábitos com dois meses de histórico e tarefas com prazo, tudo inventado e com datas relativas
ao dia do build. É o app certo para tirar print de PR. Ele não se atualiza pela internet
(carimbo `--sem-atualizacao`): roda sempre o código do PR, e não o da `main`.

```bash
gh run download --repo Dante-138/app-foco --name foco-pr-N
```

A chave é a de depuração do runner e muda a cada rodada. Para instalar um APK de PR por cima de
outro, desinstale antes: `adb uninstall io.github.dante138.foco.pr` (só os dados de demonstração
se perdem).

## Releases

A versão sai dos commits (Conventional Commits), pelo [release-please](https://github.com/googleapis/release-please):

1. A cada merge na `main`, o workflow `Release` mantém um PR `chore: release x.y.z`, em
   rascunho, com a versão nova no `package.json` e no `android/app/build.gradle` e o
   `CHANGELOG.md` (Novidades, Correções, Desempenho). Antes da versão 1.0, `feat` sobe o número
   do meio e `fix` o último.
2. Esse PR segue o fluxo de qualquer outro: revisão, sai do rascunho, merge.
3. No merge saem a tag `vX.Y.Z` e a release. O job `Construir APK` compila sem assinar e sem
   nenhum segredo; o job `Assinar e publicar o APK` alinha e assina com a chave fixa, reprova se
   o certificado não for o de `android/assinatura-sha256.txt`, atesta a proveniência (SLSA) e
   anexa `foco-vX.Y.Z.apk`. Para conferir que o APK saiu deste repositório, deste commit:

   ```bash
   gh attestation verify foco-vX.Y.Z.apk --repo Dante-138/app-foco
   ```

O `versionCode` do Android sai da versão (1.2.3 vira 10203), então cada release instala por
cima da anterior sem apagar os dados.

### Secrets da release (uma vez, pelo dono do repositório)

Sem eles o workflow só avisa e termina verde. Nada disso é lido por agente nenhum.

1. **Ambiente `release`**: em Settings, Environments, New environment, nome `release`. Em
   Deployment branches and tags, escolha Selected branches and tags e acrescente só `main`.
   Assim a chave do APK só fica disponível para workflow rodando na `main`.
2. **Chave do APK, no ambiente `release`**. No PowerShell, na pasta das chaves:

   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD/foco.jks")) | gh secret set FOCO_KEYSTORE_BASE64 --env release --repo Dante-138/app-foco
   ```

   Depois as três que o `gh` pergunta sem mostrar o que é digitado (os mesmos valores do
   `assinatura.properties`):

   ```bash
   gh secret set FOCO_KEYSTORE_SENHA --env release --repo Dante-138/app-foco
   ```

   ```bash
   gh secret set FOCO_CHAVE_ALIAS --env release --repo Dante-138/app-foco
   ```

   ```bash
   gh secret set FOCO_CHAVE_SENHA --env release --repo Dante-138/app-foco
   ```

3. **`RELEASE_TOKEN`**, no repositório (não no ambiente): em GitHub, Settings, Developer
   settings, Fine-grained tokens, crie um token só para o repositório `app-foco`, com Contents e
   Pull requests em leitura e escrita, e validade de até um ano. Com o token padrão do workflow
   o PR de release não dispararia o CI, e a proteção da `main` nunca o liberaria.

   ```bash
   gh secret set RELEASE_TOKEN --repo Dante-138/app-foco
   ```

4. **Impressão digital do certificado**, uma vez: o job que assina reprova se o APK sair com
   outra chave, e compara com a linha que você pôs em `android/assinatura-sha256.txt` (a
   impressão digital é pública). O build local já mostra a sua, no fim, depois de
   "== Conferindo a assinatura":

   ```bash
   pwsh tools/apk.ps1 -AceitoLicencaAndroid -Tipo debug
   ```

   Copie o valor de `certificate SHA-256 digest` para o arquivo, numa linha sem `#`, e faça um PR.
   Enquanto o arquivo não tiver uma impressão digital válida, a release sai sem APK e o job
   falha com essa mensagem.

5. Conferir: o próximo merge na `main` abre o PR de release. Quando o token vencer, o workflow
   falha no passo do release-please; é só criar outro e repetir o passo 3.

## Portão de qualidade

Nada entra na `main` sem pull request, e o merge só é liberado com o job `Gate` do CI verde.
A regra vale também para o dono do repositório. O portão confere, nesta ordem:

1. **Mensagens de commit e título do PR** no padrão Conventional Commits, com até 72 caracteres
   e sem linha de coautoria. O job `Título` repete a conferência do título e da descrição
   quando o PR é editado: no merge por squash, são eles que viram o commit na `main`. A única exceção é a linha de assinatura que o
   Dependabot escreve nos commits dele. As atualizações que ele propõe (npm e GitHub Actions,
   uma vez por semana) estão em `.github/dependabot.yml`.
2. **Lint sem nenhum aviso**, e sem comentário de exceção: o `eslint-disable` é proibido.
   Além dos erros comuns, o lint impõe a estrutura descrita abaixo.
3. **Formatação** conferida pelo Prettier.
4. **Testes de unidade** com cobertura de 100% de linhas, desvios e funções do núcleo.
   Um módulo novo no núcleo sem teste reprova. Parte deles é por propriedade (fast-check): centenas
   de dados gerados, muitos malformados, conferem que ler os dados salvos nunca lança exceção,
   que validar de novo não muda nada e que a migração e o backup não perdem dados.
5. **Testes de ponta a ponta** em um Chrome real: os fluxos das três abas, o tema, dados
   salvos com problema, duas abas abertas e a política de segurança. Qualquer erro no console
   da página reprova.

O merge é sempre por squash: cada pull request vira um commit na `main`, com o título do PR.

Todo pull request tem a `main` como base: uma mudança por vez, sem pilha de PRs. O job `Base`
reprova o PR que aponta para outra branch, inclusive quando a base é trocada depois de aberto.
Mesclar em outra branch não passa pela proteção da `main`, e a mudança fica fora dela.

Fora do portão, o workflow `Análise` roda em todo PR, na `main` e uma vez por semana:

- **CodeQL**, a análise estática do GitHub, no JavaScript do app e nos workflows. Os resultados
  ficam na aba Security do repositório.
- **Dependências**: reprova o PR que traz dependência com vulnerabilidade conhecida.
- **Workflows**: o actionlint confere a sintaxe e os scripts de shell dos próprios workflows.

## Estrutura

O código tem duas camadas, e o lint impede que elas se misturem.

```text
www/js/nucleo/          lógica pura: roda sem navegador, não toca DOM nem armazenamento
  esquema.js            formato dos dados e a validação que impõe esse formato
  estado.js             leitura do estado salvo: JSON, migração e validação
  backup.js             conferência do texto de backup antes de restaurar
  migracao.js           atualização de dados de versões anteriores
  rotina-texto.js       conversão entre o texto do editor e os itens da rotina
  rotina-ordem.js       ordem de exibição dos itens (marcados no fim) e o desfazer
  nota-lista.js         a rotina como nota do Keep: recuo, prévia do cartão e busca
  historico.js          desfazer e refazer da nota aberta
  ligacao.js            item de rotina ligado a hábito
  prazos.js             ordenação e agrupamento das tarefas por prazo
  repeticao.js          tarefas que se repetem: próxima data
  lembretes.js          plano de notificações das tarefas com prazo
  ical.js               leitor de iCal: eventos, repetições e exceções dentro de uma janela de dias
  clima.js              consulta ao Open-Meteo e leitura da resposta
  rede.js               lista de destinos da rede e formato do que fica guardado da agenda e do clima
  agenda.js             eventos de hoje e dos próximos dias, agrupados por dia, para o Painel
  habito-calculo.js     leitura de números, metas, pontuação, sequências e filtros
  habito-graficos.js    dados dos gráficos da tela do hábito (períodos, calendário, frequência)
  habito-ordem.js       ordem da lista de hábitos (nome, cor, pontuação, status)
  gesto.js              deslize do dedo para trocar de aba
  ajustes.js            seções dos Ajustes e o resumo de cada linha da lista
  painel.js             o que a aba Painel mostra: rotina de agora, hábitos, tarefas, agenda, aviso e barras
  atualizacao.js        qual código vale no APK: o do APK ou um pacote baixado
  mesclar.js            junção dos dados por pedaços e carimbos
  sincronia-firebase.js sincronia sem rede: arquivo, junção e textos da tela
  firebase.js           Firebase por REST sem rede: pedidos, respostas, erros, sessão e base64
  datas.js              datas no fuso local
  paleta.js             cores dos hábitos
  ids.js                identificadores

www/js/                 interface: monta o DOM e chama o núcleo
  app.js                ponto de entrada e navegação entre as abas
  store.js              único módulo de dados que acessa o armazenamento
  ui.js                 elementos, ícones e folhas
  rotinas.js, habitos.js, tarefas.js
  habito-tela.js, habito-edicao.js   tela do hábito e edição, no jeito do Loop
  lembretes.js          agenda as notificações pelo plugin do Capacitor
  agenda.js             busca os calendários e o clima pelo plugin de HTTP do Capacitor
  atualizador.js        baixa e troca o pacote do app pelo plugin de atualização
  sincronia-firebase.js sincronia pelo Firebase (CapacitorHttp ou fetch), rodada e gatilhos
  firebase-config.js    chave de API e projeto do Firebase (vazios: sincronia desligada)
  compressao.js         gzip do texto da sincronia (CompressionStream)
  ajustes.js            Ajustes: a lista de seções e a página de cada uma
  ajustes-icones.js, ajustes-sincronia.js   ícones da lista e a página de sincronia
  tema.js, tema-inicial.js

tests/unidade/          testes do núcleo e das ferramentas (node --test)
tests/e2e/              testes de ponta a ponta no Chrome
tools/                  servidor de desenvolvimento, portão de commits e apoio dos testes
```

## Sincronia pelo Firebase

Desligada por padrão: sem a configuração do Firebase preenchida (`www/js/firebase-config.js`) a
página Sincronia diz "Sincronia em preparo" e nada vai para a rede. Com ela, em Ajustes, "Entrar"
(e-mail e senha da conta criada no console do Firebase) liga a sincronia com o Foco Web, e "Sair"
desliga (o documento no Firestore fica onde está).

- O que sincroniza: os dados do app (rotinas, hábitos, tarefas e as preferências que valem nos
  dois lados), junto com o que o Foco Web guarda no mesmo arquivo. O que é só da tela deste
  aparelho (aba aberta, lista aberta) não viaja. O formato dos dados é a versão 12 (grupos de
  alarme e alarmes, duas listas novas).
- Onde fica: o documento `usuarios/<uid>/arquivos/foco-sync` do Firestore da própria conta, com o
  texto do arquivo em gzip e base64 (o texto real passa de 1 MiB, o limite de um documento). Se o
  gzip passar de 1 000 000 bytes, nada é enviado e a tela avisa. Tudo por REST, sem biblioteca do
  Firebase: login (Identity Toolkit), renovação do token (Secure Token) e Firestore. O contrato é o
  do Foco Web.
- Sessão: o `uid`, o e-mail e os tokens ficam na chave `foco:firebase` do aparelho, fora dos dados,
  do backup e do estado da sincronia. A senha nunca é guardada. O token é renovado quando falta
  menos de um minuto para vencer e uma vez em caso de 401; renovação recusada acaba com a sessão
  (a tela volta a pedir e-mail e senha), e falha de rede não.
- Como junta: cada pedaço dos dados tem um carimbo de hora; na junção vence o mais novo, e a
  exclusão viaja como lápide. Só edição muda carimbo, e o app carimba a edição mesmo desligado,
  na conferência: 5 segundos depois da última gravação, ao ir para o fundo, ao entrar e no
  começo de cada rodada (nunca a cada gravação, para tocar num hábito não ficar mais lento). O
  carimbo é a hora da última gravação, não a da conferência: uma edição do site feita nesses
  segundos, mais nova, vence. Desligada, a sincronia guarda só os carimbos das edições. Na primeira execução com a
  sincronia o app só guarda `desde`, a hora daquele momento (uma vez só); quem entra dá `desde` a
  tudo o que ainda não tem carimbo, e entrar não muda o carimbo de edição nenhum. Assim, uma
  edição do site feita depois disso, em algo que o celular não tocou, vence, e uma cópia velha do
  site perde para o celular. Num aparelho recém-instalado (nenhum dado gravado antes) `desde` fica
  0: quem entra recebe tudo do Firebase por cima do estado de fábrica. Sair mantém os carimbos.
  Arquivo de versão mais nova que a conhecida, ou que não abre (outra codificação, base64 ou
  gzip inválido), não é lido nem sobrescrito.
- Rede: com o `CapacitorHttp` (o app no Android) o pedido sai pela rede nativa, sem o remendo
  global de `fetch`; sem ele (o navegador) sai pelo `fetch`, e a política de segurança da página
  (CSP) deixa os três endereços do Firebase em `connect-src`. O app roda uma rodada ao abrir, ao
  voltar para ele (a menos que a última tentativa tenha sido há menos de 30 segundos) e 5
  segundos depois da última mudança.
- Regras do banco (coladas no console): só o dono lê e grava o que está em `usuarios/<uid>`.

## Dados e segurança

- Os dados ficam só no aparelho (`localStorage`). A única conexão de rede da página, fora a
  sincronia, é a leitura do anúncio de versão nova no GitHub Pages (ver Atualização pela
  internet), e a política de segurança da página (CSP) bloqueia qualquer outra. A sincronia pelo Firebase, quando a pessoa a
  liga, sai pelo `CapacitorHttp` (rede nativa) no app, e pelo `fetch` (liberado na CSP só para os três
  endereços do Firebase) no navegador.
- A agenda e o clima, no app Android e só depois de ligados em Ajustes, saem pelo plugin nativo de
  HTTP, não pela página (a CSP não os alcança), e só para três destinos, conferidos no código
  antes de cada chamada: `api.open-meteo.com`, `calendar.google.com` e endereços terminados em
  `.blackboard.com`, sempre por https. Redirecionamento para fora dessa lista não é seguido. O
  clima é pedido com a cidade fixa: nenhum dado do aparelho vai na consulta.
- O link de um calendário é um segredo (quem tem o link lê a agenda). Ele fica numa chave à parte
  do armazenamento, não entra no backup em texto, não volta para a tela (a lista mostra só o
  host) e o app não o escreve no console. No APK de depuração (`-Tipo debug`), o próprio
  Capacitor registra no log do aparelho cada chamada a plugin, com o endereço e a resposta; no
  APK normal, não.
- Todo dado lido do armazenamento passa por migração e validação antes de chegar à interface.
  O que dá para aproveitar é corrigido, o resto é descartado, e uma cópia do conteúdo original
  fica guardada quando há correção.
- Dados gravados por uma versão mais nova do app nunca são sobrescritos: o app avisa e não abre.
- A interface não usa HTML em texto. O DOM é montado elemento por elemento, o lint proíbe
  `innerHTML` e a página exige Trusted Types.
- Permissões do app Android: notificações (a única que o Android pergunta, para os lembretes das
  tarefas), vibrar (resposta ao toque), iniciar com o aparelho e manter o processador acordado
  (o plugin reagenda os lembretes depois de reiniciar), internet (vem da casca do Capacitor; o
  app a usa para baixar a própria atualização e, se ligadas, para a agenda e o clima) e, pelo
  agendador de tarefas do Android que o plugin de atualização usa para baixar, estado da rede e
  serviço em primeiro plano (as duas o Android concede sem perguntar). Os lembretes são
  agendados no próprio aparelho, sem servidor, e como alarmes não exatos: podem atrasar alguns
  minutos, e a permissão de alarme exato é retirada.

## Próximos passos

O roteiro está nas [issues](https://github.com/Dante-138/app-foco/issues) e nos
[milestones](https://github.com/Dante-138/app-foco/milestones) do repositório.
