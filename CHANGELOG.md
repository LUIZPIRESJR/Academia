# Histórico de versões

O formato segue, de forma simplificada, o [Versionamento Semântico](https://semver.org/lang/pt-BR/).

> Ao publicar uma nova versão, mantenha o mesmo número em **3 lugares**:
> `version.json`, `sw.js` (`CACHE_VERSION`) e `js/app.js` (`APP_VERSION`).

## [1.32.0] — 2026-12-09

### Evolução: nova aba Corpo
- **Avaliações datadas:** cada registro de peso e medidas fica guardado com a data, em vez de
  só a última ficha. Sincroniza com a nuvem e é apagado junto com a conta.
- **+ Registrar medidas:** peso, circunferências, dobras cutâneas e composição corporal.
  Preencha só o que mediu.
- **Gráfico do peso** e, para cada medida, a variação desde a primeira avaliação
  (ex.: "Cintura ▼ −6 cm"). Toque numa medida para ver o gráfico e o histórico.
- **Ficha do Excel:** ao importar, a avaliação física da ficha entra em Corpo com a data da
  importação. A ficha que já existia é aproveitada uma vez, como primeira avaliação.
- Toque numa avaliação para **corrigir** (data e valores) ou **excluir**.

## [1.31.0] — 2026-12-09

### Nova tela: Evolução (aluno)
- **Resumo:** treinos e tempo no mês, **semanas seguidas** treinando 🔥 e **recordes no mês**.
  - Gráfico de **treinos por semana** (últimas 12 semanas): toque numa barra para ver o total.
  - **Conquistas recentes:** novos recordes de carga e marcos (1º, 5º, 10º, 25º… treino).
- **Cargas:** lista de exercícios com a carga atual, quanto subiu desde o início e um mini gráfico.
  - Toque num exercício para ver o **gráfico da carga ao longo do tempo** (com o recorde marcado)
    e o histórico com data, carga e **volume** (séries × repetições × carga).
- Os dados vêm dos treinos **finalizados** (carga digitada no campo Peso). Nada muda no que é salvo.
- Gráficos desenhados em SVG, sem biblioteca: funcionam offline e nos temas claro e escuro.
- Professor: a tela Evolução continua "Em breve" (acompanhar alunos virá numa próxima versão).

## [1.30.1] — 2026-12-08

### Correção
- **Login no iPhone/iPad:** aparecia "Tempo esgotado ao baixar dados da nuvem" e não entrava.
  - No iOS, a conexão com a nuvem usa *long polling* (mais confiável no WebKit).
  - O download dos dados é feito em paralelo (mais rápido) e o limite passou de 30 s para 60 s.
  - Se a nuvem demorar, o login **entra assim mesmo** e os dados continuam sendo baixados em
    segundo plano, com aviso na tela.

## [1.30.0] — 2026-12-08

### Segurança
- **Fim dos tokens de professor no código.** O acesso de professor agora é uma permissão
  da conta, guardada na nuvem (`roles/{e-mail}`) e protegida pelas regras do Firestore.
  O administrador libera ou remove professores em **Perfil → Professores autorizados**.
  Os tokens antigos deixam de funcionar.

### Privacidade (LGPD)
- **Aviso de Privacidade** (no login, no cadastro e no Perfil): quais dados, para quê,
  base legal (consentimento; dados de saúde são sensíveis), onde ficam (Firebase, São Paulo)
  e direitos do titular.
- **Consentimento** obrigatório no cadastro. Contas existentes veem o aviso uma vez e aceitam
  (ou saem / excluem a conta).
- **Cadastro de aluno pelo professor** exige confirmar a autorização do aluno (ou responsável).
- **Perfil → Privacidade e dados:** "Baixar meus dados" (somente da conta logada) e
  **"Excluir minha conta e meus dados"** (apaga na nuvem e no aparelho, com confirmação por senha).

### Visual
- **Nova imagem no login:** atleta erguendo halteres (ilustração própria, gerada por IA),
  no lugar da imagem de banco de imagens.

## [1.29.0] — 2026-12-08

### Novidade
- **Conta na nuvem (Firebase).** Cadastro, login e todos os dados (plano, pesos,
  treinos finalizados, alunos, treinos criados, ficha, biblioteca de exercícios, foto)
  ficam na conta do usuário e aparecem em **qualquer aparelho** ao entrar com o mesmo
  e-mail e senha.
- O app continua **funcionando offline**: grava primeiro no aparelho e envia para a
  conta quando a internet voltar. Ao abrir o app, baixa as novidades de outros aparelhos.
- **Migração automática:** contas antigas (que existiam só no aparelho) viram conta na
  nuvem no primeiro login, com a mesma senha, e os dados do aparelho são enviados.
- Quem já estava logado precisa **entrar de novo uma vez**.
- Login pelo **nome** só funciona em aparelhos onde a conta já foi usada; nos demais, use o e-mail.
- Troca de senha passa a valer para a conta (todos os aparelhos).

### Técnico
- Novo `js/cloud.js` (Firebase Auth + Cloud Firestore, região São Paulo).
  Dados em `users/{uid}` e `users/{uid}/{coleção}`; regras: cada conta só acessa os próprios dados.
- `db.js`: `put`/`delete` espelham na nuvem; `putLocal`/`deleteLocal` só no aparelho.
- `sw.js`: só faz cache de recursos estáticos externos (fontes, SheetJS, SDK do Firebase);
  chamadas ao Firebase vão sempre à rede.

## [1.28.0] — 2026-12-08

### Novidade
- **Alterar a data de um treino finalizado.** Na **Agenda**, toque no dia do treino e use
  **Alterar data** para movê-lo para o dia em que ele foi realmente feito (ex.: treino de
  ontem que foi salvo hoje). Não aceita datas no futuro.
- Ajuda da Agenda e dos Treinos atualizada (dias marcados em **azul**).

## [1.27.0] — 2026-12-08

### Novo visual
- **Nova identidade: Série Killer by Luiz Pires.** Nome atualizado no login, na barra
  superior, no Perfil, nos avisos de atualização/instalação e no app instalado.
- **Paleta azul "Oceano"** (azul → petróleo) no lugar do verde, nos temas claro e escuro:
  botões, abas, calendário, painéis, links e ícones ativos.
- **Tela de login** com a imagem do atleta acima do nome, pintada no degradê da marca.
- **Novo fundo**: ondas com linha de batimento e halteres nos cantos, bem suaves,
  acompanhando o tema. Removidos os fundos antigos (`bg-dark.svg` / `bg-light.svg`).
- **Ícones do app** (SVG e PNG) recoloridos em azul.

## [1.26.0] — 2026-08-05

### Novidade
- **Busca por nome** nas páginas **Alunos** e **Criar treino** (login de professor).
  Filtra os cards em tempo real conforme você digita (ignora acentos e maiúsculas)
  e mostra "Nenhum … encontrado" quando não há resultado. O campo só aparece quando
  há mais de um item na lista.

## [1.25.0] — 2026-08-05

### Novidade
- **Home do Professor** agora tem dois painéis informativos:
  - **Alunos** — total de alunos em destaque + divisão por **Masculino/Feminino** e
    quantos já têm **treino** criado. Atalho "Ver todos".
  - **Exercícios** — total cadastrado, quantos têm vídeo, e a **lista de exercícios**
    com botão ▶ para **assistir ao vídeo** (YouTube incorporado dentro do app).

## [1.24.0] — 2026-08-04

### Novidade
- **Instalação em qualquer aparelho.** Agora o app pode ser instalado em iPhone/iPad,
  Android e computador.
  - Adicionados **ícones PNG** (o iOS não aceita ícone SVG) — o app passa a aparecer
    corretamente na tela inicial do iPhone.
  - O botão **Baixar app** agora mostra um **passo a passo** de acordo com o aparelho.
    No iPhone/iPad a instalação é pelo Safari → **Compartilhar → Adicionar à Tela de Início**
    (é sempre manual no iOS, limitação da Apple).

### Ajuste
- **Títulos das páginas** agora ficam todos à **mesma distância** da barra superior,
  sem alterar os botões das páginas (Criar/Alunos).

## [1.23.1] — 2026-08-04

### Ajuste
- No construtor de treino, cada exercício agora tem também o campo **Descanso**
  (ao lado de Séries e Repetições). O valor é salvo, aparece ao visualizar o treino
  e vai para a coluna **Descanso** da aba **Treino** no Excel exportado.

## [1.23.0] — 2026-08-04

### Novidade
- Nos treinos criados (Professor → Criar treino), cada card agora tem **Editar** e
  **Exportar/Compartilhar** além de excluir.
  - **Editar** reabre o construtor com o treino já preenchido (aluno + módulos + séries/reps).
  - **Exportar** gera um **.xlsx** com 3 abas — **Ficha do Aluno** (dados preenchidos),
    **Treino** (módulos e exercícios) e **Exercícios** (biblioteca de vídeos usados) —
    pronto para o aluno importar no login dele. Usa o compartilhamento do celular quando
    disponível; senão, baixa o arquivo (`treino_<aluno>.xlsx`).

## [1.22.1] — 2026-07-22

### Ajuste
- O modal de **Criar treino** (e seus seletores de aluno/exercício) fecha **só no X** —
  não fecha mais ao clicar fora (evita perder o treino em montagem).

## [1.22.0] — 2026-07-22

### Professor: Criar treino
- Botão **+ Criar** abre um construtor de treino em modal:
  - Escolha do **aluno** (lista com busca).
  - **Módulos** nomeáveis (quantos quiser), e dentro deles **exercícios** escolhidos da sua
    biblioteca (Perfil → Cadastrar exercício), com **busca**, definindo **séries** e **repetições**.
- Treinos criados ficam na lista (com detalhe ao tocar e opção de excluir). Novo store
  `workouts` (banco versão 3).

## [1.21.1] — 2026-07-22

### Cadastrar exercício
- Cada exercício da lista agora tem botão **editar** (verde) além do **excluir** (vermelho),
  no mesmo padrão dos botões de Alunos.
- **Excluir** pede confirmação; **editar** abre a ficha do exercício (nome + vídeo) e salva.

## [1.21.0] — 2026-07-22

### Professor: cadastrar exercícios + navegação
- Trocada a ordem da barra: **Alunos** vem antes de **Criar treino**.
- No **Perfil do professor**, novo card **"Cadastrar exercício"** que abre uma página onde o
  professor cadastra quantos exercícios quiser, cada um com o **link do vídeo do YouTube**
  (com opção de remover). Salvo no aparelho.

## [1.20.0] — 2026-07-22

### Professor: Evolução e ajustes nos alunos
- Nova página **Evolução** na barra do professor (Home · Criar treino · Alunos · Evolução · Perfil).
- Modal de adicionar/editar aluno agora tem um **X** para fechar.
- Card do aluno mostra só o **nome** e, abaixo, "Clique para visualizar os dados do aluno";
  fica clicável com destaque ao passar o mouse.
- Botões de editar/excluir ficaram mais **afastados da seta** (3× o espaço).

## [1.19.2] — 2026-07-22

### Ajustes (professor)
- Campo **Data de nascimento** no cadastro de aluno agora tem **calendário** (e ainda pode digitar).
- **Perfil do professor** não mostra mais o card "Área do Professor".

## [1.19.1] — 2026-07-22

### Ajustes na área de Alunos (professor)
- Botão **+ Adicionar** com mais espaço acima e abaixo.
- No card do aluno, antes da seta, dois botões: **editar** (verde) e **excluir** (vermelho), com ícones.
- No modal da ficha, **Sexo** virou seleção **Masculino / Feminino**.
- No histórico de saúde, a **Descrição** aparece só quando o item é marcado.

## [1.19.0] — 2026-07-22

### Professor: cadastro de alunos
- No **Perfil do professor**, o card "Dados do aluno" não aparece (é coisa do aluno).
- Na página **Alunos**, botão **+ Adicionar** abre um modal com todos os campos da ficha
  (os mesmos do Excel: dados pessoais, objetivos, histórico, hábitos, avaliação, composição).
- Alunos ficam salvos no aparelho; a lista mostra cada aluno e, ao tocar, abre a ficha
  (com opção de remover). Novo store `students` no banco (versão 2).

## [1.18.3] — 2026-07-22

### Ajuste
- Cards de Aluno/Professor no login ~1/3 menores (ícone e espaçamento reduzidos).

## [1.18.2] — 2026-07-22

### Login
- O convite "Baixar app" **não aparece mais na tela de login/cadastro** (só depois de entrar).
- As abas Entrar/Cadastrar viraram **um único link** à direita do "Manter conectado":
  na tela de Entrar mostra **Cadastrar**; na de Cadastrar mostra **Entrar**.

## [1.18.1] — 2026-07-22

### Login mais bonito
- "ELTECH" na tela de login/cadastro agora em **verde** (a cor do app).
- Seleção **Aluno / Professor** virou dois **cards com ícone** (pessoa e capelo), grandes e
  fáceis de tocar; o selecionado fica **verde**.

## [1.18.0] — 2026-07-22

### Perfis de acesso: Aluno e Professor
- No login, agora há um seletor **Aluno / Professor** (o cadastro é o mesmo para os dois).
- **Login de professor** exige, além de e-mail/nome + senha corretos, um **token** válido.
  Sem token válido, não entra como professor. *(Substituído na v1.30.0 pela liberação por e-mail.)*
- **Professor** tem navegação própria: **Home · Criar treino · Alunos · Perfil** (Home e Perfil
  iguais aos do aluno). **Criar treino** e **Alunos** são telas placeholder por enquanto.

## [1.17.1] — 2026-07-22

### Simplificação
- Removida a coluna **Vídeo** da aba **Treino** (era redundante): o vídeo agora vem só da
  aba **Exercícios** (pelo nome). O app ainda lê uma coluna Vídeo no Treino se ela existir.

## [1.17.0] — 2026-07-22

### Biblioteca de exercícios (vídeos)
- Nova aba **"Exercícios"** no Excel: o personal cadastra cada exercício e o link do vídeo uma vez.
- No Treino, ao usar o **mesmo nome** do exercício, o app **puxa o vídeo automaticamente**
  (ignora maiúsculas/acentos). Link direto na coluna Vídeo do Treino continua tendo prioridade.

## [1.16.0] — 2026-07-22

### Dias sem treino no calendário
- Dias **sem treino registrado** ficam **vermelhos** no calendário.
- Vale apenas a partir da **data de criação da conta** (dias anteriores não são marcados);
  o dia de hoje e dias futuros também não ficam vermelhos.
- Legenda atualizada (Treino feito / Sem treino).

## [1.15.4] — 2026-07-21

### Correção do calendário
- Removido o vão estranho na 1ª semana: em vez de células vazias, o dia 1 é posicionado
  na coluna correta (`grid-column-start`), deixando as linhas uniformes.

## [1.15.3] — 2026-07-21

### Ajuste
- "Treino atual" (Área do Professor) mostra apenas a data de importação, igual à "Ficha atual".

## [1.15.2] — 2026-07-21

### Correção do calendário no celular
- O calendário passou a **ocupar a largura toda** no celular (antes ficava estreito): colunas
  com `minmax(0,1fr)`, card em 100% e células com `min-width:0`.

## [1.15.1] — 2026-07-21

### Ajuste
- Calendário da Agenda otimizado para **telas pequenas** (padding, espaçamento, células e
  fontes proporcionais em celulares).

## [1.15.0] — 2026-07-21

### Cronômetro de treino + Agenda (calendário)
- Na execução do treino, ao lado do título há um **cronômetro** e o botão **Começar**;
  ao iniciar, ele vira **Finalizar** e, ao confirmar, o **tempo é salvo** e o dia fica
  **verde no calendário**.
- **Agenda**: calendário mensal (com navegação entre meses) que marca em **verde** os dias
  com treino finalizado. Tocar num dia mostra o treino, o **peso de cada exercício** e o
  **tempo total**.

## [1.14.4] — 2026-07-21

### Área do Professor
- Removidos os botões "Remover treino" e "Remover ficha" — para trocar, basta importar
  um novo arquivo (o app já pergunta se deseja substituir).

## [1.14.3] — 2026-07-21

### Foto de perfil
- Removido o destaque cinza de toque (tap highlight) ao clicar.
- No celular, ao tocar na foto, agora abre a opção de **Galeria** (além de câmera/arquivos)
  — antes forçava a câmera.

## [1.14.2] — 2026-07-21

### Ajuste
- Banners de baixar e atualizar padronizados: mesma fonte, mesmo botão e mesmo tamanho de campo.

## [1.14.1] — 2026-07-21

### Avisos de instalar/atualizar
- Texto padronizado para **"Eltech Personality"** com botões **"Baixar app"** e **"Atualizar app"**.
- Ajustados para caber por extenso em telas pequenas (texto e botão sem quebrar).

## [1.14.0] — 2026-07-21

### Vídeo do exercício (YouTube)
- Nova coluna **Vídeo** na planilha de treino: o personal cola o link do YouTube por exercício.
- No app, cada exercício com vídeo mostra o botão **▶ Ver vídeo**, que abre o vídeo
  embutido (precisa de internet). Sem link, o botão não aparece.
- Modelo na raiz regenerado com a coluna Vídeo.

## [1.13.0] — 2026-07-21

### Treinos reativado (por treino/título)
- A página **Treinos** cria **um card por treino** definido na planilha (a linha de título
  "TÍTULO DO TREINO (MUDAR NOME)" define o nome; se não renomear, vira "Treino A/B/C...").
- Ao abrir um treino: cada exercício mostra **séries × repetições** e **descanso**, com um
  **campo de peso ao lado** para o aluno preencher e as **observações abaixo**.
- O peso é salvo por exercício no aparelho (aparece preenchido na próxima vez).

## [1.12.0] — 2026-07-21

### Excel: ficha primeiro e treino por "Tipo"
- O modelo passa a ter a **Ficha do Aluno como 1ª aba**, depois **Treino** e **Instruções**.
- **Treino** agora é por **Tipo livre** (A, B, C, Peito, Perna...): colunas
  **Tipo · Exercício · Séries · Repetições (ex.: 10-12) · Descanso (seg) · Observação**.
- Ficha alinhada ao arquivo do personal: coluna **Dados**, **Hábitos de vida** como
  Campo/Descrição e **altura em metros**.
- Leitor do app atualizado para esse formato (agrupa exercícios por Tipo).

## [1.11.0] — 2026-07-21

### Simplificação temporária
- **Home** passou a exibir apenas a **data/hora**, a **saudação** (Bom dia/Boa tarde/Boa noite)
  e o **nome** do usuário.
- **Treinos**, **Evolução** e **Agenda** ficaram **vazias** ("Em breve") por enquanto.
- Perfil, Área do Professor e Dados do aluno continuam funcionando normalmente.
  (O código das funcionalidades foi mantido para reativação futura.)

## [1.10.0] — 2026-07-20

### Treino por semana do mês e dia da semana
- O treino agora usa **Semana = semana do mês (1 a 4)** e **Dia = dia da semana**
  (Domingo a Sábado). O app ordena os dias na ordem correta e exibe o nome do dia.
- Leitura do Excel ficou **robusta**: ignora uma linha de título (ex.: "Nome do Treino")
  acima do cabeçalho.
- **Modelo Excel sempre atualizado na raiz do projeto**: `eltech_personality_modelo.xlsx`
  (o personal preenche e envia ao aluno). Gerado por `npm run modelo` (tools/gerar-modelo.mjs).

## [1.9.5] — 2026-07-15

### Cor e Área do Aluno
- O app ficou **todo verde**: o gradiente verde-azul e os detalhes azuis viraram o
  mesmo **verde** do botão voltar.
- **Dados do aluno**: botão voltar verde, removido o selo "Ficha" e adicionada a barra inferior.
- Corrigida a mensagem quando não há ficha (o personal envia o Excel e o aluno importa
  em Perfil → Área do Professor).

## [1.9.4] — 2026-07-15

### Área do Professor
- Removido o selo "Professor"; botão **voltar** agora é verde com texto branco.
- A tela passa a exibir a **barra inferior** de navegação.

## [1.9.3] — 2026-07-15

### Área do Professor
- Removido o "Baixar modelo" — a área agora tem **apenas Importar dados** (o modelo fica com
  o personal, que preenche e envia ao aluno).

## [1.9.2] — 2026-07-15

### Correção do fundo
- O fundo agora **preenche a tela inteira** (as ondas ficam sempre nos cantos), corrigindo
  o caso em que a imagem retrato era recortada em telas largas e as ondas sumiam.

## [1.9.1] — 2026-07-15

### Fundo
- Novo fundo com **ondas fluidas nos cantos** (superior direito e inferior esquerdo),
  nas cores do tema — verde/azul no escuro e tons suaves no claro.

## [1.9.0] — 2026-07-15

### Fundo (background)
- Novo **fundo elegante** em todas as páginas, com versões próprias para o **tema claro** e o
  **escuro** (imagens SVG leves, funcionam offline).

## [1.8.0] — 2026-07-15

### Excel único (treino + ficha)
- Agora é **um só arquivo Excel** com as abas **Treino**, **Ficha do Aluno** e **Instruções**.
  A Área do Professor tem um único "Baixar modelo" e um único "Importar dados".
- **Histórico de saúde** e **Hábitos de vida**: coluna **Valor = SIM/NÃO** e coluna
  **Descrição** (no lugar de Unidade). No app aparecem só os itens marcados como SIM, com a descrição.
- **Circunferências** com unidade **cm** e **Dobras cutâneas** com unidade **mm** em cada linha.

## [1.7.1] — 2026-07-15

### Ajuste
- Todos os avisos/alertas (toast, banner de instalar, atualização) usam a mesma fonte
  e tamanho (Sora, 1rem).

## [1.7.0] — 2026-07-15

### Ficha do aluno (novo)
- Novo campo **"Dados do aluno"** no Perfil (acima da Área do Professor) que abre a
  **ficha do aluno** — só leitura, com 6 seções: dados pessoais, objetivos, histórico de
  saúde, hábitos de vida, avaliação antropométrica (circunferências e dobras) e composição corporal.
- Os dados vêm de um **Excel preenchido pelo personal**. Na Área do Professor há o botão para
  **baixar o modelo** (com aba de instruções) e para **importar a ficha**.
- Campos **sem dado no Excel não aparecem** para o aluno; seções vazias são ocultadas.

## [1.6.5] — 2026-07-15

### Ajustes do Perfil
- Ícone de **disquete** no botão "Salvar nova senha".
- Seta (›) do card "Área do Professor" **centralizada na vertical**.

## [1.6.4] — 2026-07-15

### Ajuste
- Texto sobre fundo verde (botões, abas ativas, chips, ✔ de série) agora é **branco**.

## [1.6.3] — 2026-07-15

### Correção
- Os campos de "Alterar senha" não são mais preenchidos automaticamente pelo navegador
  e ficam **limpos ao recarregar** a página.

## [1.6.2] — 2026-07-15

### Ajuste
- Tamanho da saudação ("Boa tarde,") agora fica entre o da data e o do nome.

## [1.6.1] — 2026-07-15

### Ajuste
- Removido o emoji do banner "Nova versão disponível".

## [1.6.0] — 2026-07-15

### Comportamento
- Ao **recarregar a página**, o app fica intacto: mantém a **página atual** e o **tema**
  (o tema agora é lembrado; claro continua sendo o padrão para quem nunca escolheu).
- O **"voltar" do celular** navega passo a passo pelas telas visitadas (em vez de fechar o app).
- A tecla **Enter** (celular e PC) funciona como **confirmar/entrar/ok**: aciona o botão
  principal do formulário/modal em foco (login, cadastro, alterar senha, confirmações).

## [1.5.2] — 2026-07-15

### Ajuste
- Removido o emoji de celular do banner "Instale o ELTECH Personality".

## [1.5.1] — 2026-07-15

### Correção
- A Home agora mostra o **nome completo** do usuário (antes exibia só o primeiro nome,
  o que dava impressão de que a alteração do nome não tinha sido aplicada).

## [1.5.0] — 2026-07-15

### Tema, instalação e senha
- O app agora **inicia sempre no tema claro** (ao abrir o link ou o app instalado).
- **Convite para instalar** o app aparece sempre que o link é aberto (se ainda não instalado):
  botão "Baixar app" (instalação nativa no Android/PC; instruções no iPhone).
- Novo campo **"Alterar senha"** no Perfil (abaixo da Área do Professor): senha atual,
  nova senha e botão "Salvar nova senha" (valida a senha atual e as regras da nova).

## [1.4.3] — 2026-07-15

### Tema
- O interruptor de tema agora tem o **fundo esverdeado nos dois estados** (claro e escuro).

## [1.4.2] — 2026-07-15

### Tipografia
- Nome do usuário na Home e os títulos das páginas (Treinos, Evolução, Agenda, Perfil)
  agora têm o **mesmo tamanho** (1.4rem; 1.55rem em telas grandes) — tamanho intermediário.

## [1.4.1] — 2026-07-15

### Ajustes do Perfil
- Removido o lápis do círculo da foto; quando **sem foto**, mostra um **ícone de usuário**
  na cor do tema (branco no escuro, preto no claro).
- "Aparência do app" agora tem o subtítulo **Tema escuro / Tema claro**.
- O interruptor de tema mostra **sol** (claro) e **lua** (escuro).
- Confirmado: alterar o nome atualiza também a saudação da Home.

## [1.4.0] — 2026-07-15

### Perfil reformulado
- **Foto de perfil**: campo redondo para o usuário inserir a própria imagem (comprimida
  automaticamente e salva no aparelho). No celular abre a câmera/galeria.
- **Nome editável** direto na tela; a alteração reflete em todo o app e no login.
- No **login**, é possível entrar com **e-mail ou nome/usuário** (mesma senha).
- Escolha de tema virou um **botão tipo interruptor** (claro/escuro) ao lado de "Aparência do app".
- Removidos: e-mail, "Dono deste aparelho" e a seção de Backup.
- **Área do Professor** mantida (sem o emoji) e **"Sair da conta"** agora tem ícone de porta.

## [1.3.3] — 2026-07-15

### Ajuste do título
- "ELTECH" um pouco menor e **"Personality" de volta ao lado** (na mesma linha).
- Barras do topo e rodapé de volta a 72px.

## [1.3.2] — 2026-07-15

### Ajustes visuais
- Título da barra superior **duas vezes maior**, empilhado (ELTECH grande + PERSONALITY
  menor embaixo) e centralizado; barras engrossadas para 80px.
- **Home:** nome do usuário reduzido em 1/3 e saudação ("Boa tarde,") agora em
  branco/preto conforme o tema, diferenciando-se da data.

## [1.3.1] — 2026-07-15

### Data/hora
- A data e hora na Home agora seguem o **fuso do próprio aparelho do usuário**
  (antes era fixo no horário de Brasília).

## [1.3.0] — 2026-07-15

### Cabeçalho e Home
- **Título "ELTECH Personality" maior e centralizado** na barra superior.
- Barras do **topo e do rodapé com a mesma altura** (72px).
- **Home:** removida a mãozinha 👋; agora mostra a **data e hora de Brasília**
  (dd/mm/aaaa, hh:mm) acima da saudação, atualizando sozinha.
- Removido o texto "Dados salvos no aparelho".

## [1.2.1] — 2026-07-15

### Ícones da navegação
- Ícones da barra inferior trocados de emoji para **SVGs de linha** (estilo Lucide).
- Agora seguem o tema: **brancos** no tema escuro e **pretos** no tema claro; a aba
  ativa fica em **verde**.

## [1.2.0] — 2026-07-15

### Barra superior e ajuda (estilo ELTECH)
- Nova **barra superior fixa** com o nome do app (ELTECH Personality) e um botão **?** de ajuda.
- O botão **?** abre uma **ajuda específica de cada página** (Início, Treinos, execução do
  treino, Evolução, Agenda, Perfil e Área do Professor).

## [1.1.0] — 2026-07-15

### Visual e avisos
- Identidade visual "glass" esportiva inspirada no ELTECH: fonte **Sora** (+ JetBrains Mono
  nos números), efeito de vidro fosco em cards/modais/nav, fundo com brilho verde/azul.
- **Login/cadastro** reformulados com abas **Entrar / Cadastrar**, campo "E-mail ou nome",
  opção **"Manter conectado"** e olho para mostrar a senha.
- Logo removida da tela de login, nome **ELTECH** ampliado e "Esqueci minha senha" removido.
- **Avisos (toast)** agora aparecem como **balão centralizado no topo** da tela.

### Controle de versão (novo)
- Adicionados `version.json` e `CHANGELOG.md`.
- Número da versão exibido no **Perfil**.
- Service worker passou a ser **network-first** e mostra o aviso
  **"Nova versão disponível → Atualizar"** quando há atualização.

## [1.0.0] — 2026-07-15

### Build inicial (base do PWA)
- PWA instalável e offline (manifest + service worker).
- Cadastro/login 100% offline com hash de senha **PBKDF2/SHA-256** e validação
  (8+ caracteres, maiúscula, minúscula, número e especial).
- Banco local **IndexedDB** (`PERSONALITY_DB`) com stores reservadas para os próximos módulos.
- **Área do Professor**: baixar modelo de Excel e importar a planilha do treino.
- **Execução do treino** por semana/tipo (A/B/C), ajuste de peso e repetições,
  marcar série concluída e barra de progresso.
- **Cronômetro** de descanso com som e vibração.
- **Dashboard** com estatísticas e **backup** (exportar/importar `.json`).
- Tema escuro (padrão) e claro.
