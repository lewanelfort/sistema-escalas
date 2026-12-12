# Colocar o sistema no ar: Render + Neon (grátis)

Guia para hospedar o sistema sem pagar nada, para a primeira usuária real
testar do celular:

- **Neon** guarda o banco de dados (PostgreSQL grátis, sem prazo).
- **Render** roda o sistema (tela + API juntos, num link só) a partir do
  GitHub. No plano grátis ele **dorme após 15 minutos sem uso** e leva
  cerca de 1 minuto para acordar no primeiro acesso — avise quem for usar.

Tempo total: uns 20 minutos, a maior parte esperando o primeiro build.
Você vai precisar das contas do GitHub (já tem), Neon e Render. Use o
mesmo e-mail nas três para não se confundir. Nenhum dos dois pede cartão
para o plano grátis.

Guarde as senhas que criar num lugar seguro (gerenciador de senhas ou
papel guardado). Não mande senha por mensagem para ninguém além da pessoa
que vai usar, e mesmo assim só a senha temporária dela.

## Parte 1 — Banco no Neon (5 min)

1. Entre em <https://neon.tech> e clique em **Sign up**. Entre com a conta
   do GitHub (botão **Continue with GitHub**) para não criar outra senha.
2. Na tela de criar projeto, preencha:
   - **Project name:** `escala-viva`
   - **Postgres version:** deixe a que vier marcada.
   - **Region:** escolha a mais perto do Brasil que aparecer
     (ex.: `AWS US East (N. Virginia)` ou São Paulo, se houver).
   - **Database name:** deixe `neondb`.
   Clique em **Create project**.
3. Ao terminar, o Neon mostra a **connection string** (começa com
   `postgresql://`). Se não mostrar, clique no botão **Connect** no topo
   do projeto. Marque a opção de mostrar a senha (ícone de olho) e clique
   em **Copy** para copiar a string inteira.
4. Cole a string num bloco de notas e confira o final: ela precisa
   terminar com `?sslmode=require`. Se vier sem, acrescente
   `?sslmode=require` no final, sem espaço. Exemplo do formato (valores
   inventados):

   ```
   postgresql://usuario:senha@ep-algo-123456.us-east-2.aws.neon.tech/neondb?sslmode=require
   ```

   Essa string é a chave do banco: não publique, não mande para ninguém.
   Você vai colá-la no Render na Parte 2.

Pronto, o banco está criado e vazio. As tabelas e os dados iniciais
(admin + ministérios Louvor, Mídia e Recepção) são criados sozinhos na
primeira subida do sistema.

## Parte 2 — Sistema no Render (10 min + espera do build)

1. Entre em <https://render.com> e clique em **Get Started**. Entre com a
   conta do GitHub (**GitHub**). Se pedir autorização, autorize o acesso
   aos repositórios (pode limitar ao repositório `sistema-escalas`).
2. No painel, clique em **New +** (canto superior direito) e escolha
   **Blueprint**.
3. Selecione o repositório **lewanelfort/sistema-escalas**. O Render lê o
   arquivo `render.yaml` da raiz e já monta o serviço `escala-viva`
   no plano grátis, com o Dockerfile certo.
4. Ele vai pedir os valores das variáveis marcadas para preencher. São
   três:
   - **DATABASE_URL** — cole a connection string do Neon da Parte 1
     (com `?sslmode=require` no final).
   - **ADMIN_EMAIL** — o e-mail que **você** vai usar para entrar como
     administrador. Pode ser o seu e-mail pessoal.
   - **ADMIN_PASSWORD** — invente uma senha forte só para isso, com pelo
     menos 12 caracteres misturando letras e números. Anote: é com ela
     que você entra a primeira vez. Depois dá para trocar pela tela
     **Trocar senha** dentro do sistema.
   - `SECRET_KEY` o Render gera sozinho e `SEED_DEMO` já vem `false`
     (sem dados fictícios). Não mexa nelas.
5. Clique em **Apply** (ou **Create**). O Render começa a construir o
   sistema: baixar, compilar a tela, instalar o backend. No plano grátis
   isso leva de 5 a 15 minutos. Pode fechar a aba e voltar depois; o
   andamento fica na página do serviço, em **Logs**.
6. Quando o status ficar **Live** (verde), o link do sistema aparece no
   topo da página do serviço, no formato
   `https://escala-viva.onrender.com` (pode vir com letras/números a
   mais no nome). Abra o link:
   - A primeira abertura pode demorar ~1 minuto (o serviço acordando).
   - Deve abrir a **Escala Geral**, ainda sem cultos.
   - Clique em **Entrar** e entre com o `ADMIN_EMAIL` e a
     `ADMIN_PASSWORD` que você definiu.
   - Você cai na tela de **Administração**, com os ministérios Louvor,
     Mídia e Recepção já criados. Se chegou aqui, está no ar. 🎉

Se o build falhar ou o link der erro, abra **Logs** no Render e leia as
últimas linhas: a causa quase sempre é variável preenchida errada
(DATABASE_URL cortada, senha do admin curta). Corrija em
**Environment** (menu lateral do serviço) e clique em **Save Changes** —
o Render sobe de novo sozinho.

## Parte 3 — Preparar para a primeira usuária (presidente do Louvor)

Com você logado como admin:

1. **Crie a conta dela:** em **Administração → Usuários → Novo usuário**,
   preencha nome, e-mail dela, papel **Presidente**, ministério
   **Louvor** e uma **senha temporária** simples de ditar (ex.: uma
   palavra + número). Ela troca no primeiro acesso.
2. **Cadastre os cultos do mês:** em **Administração → Eventos**, crie os
   cultos (domingos e quartas, com horário). Sem culto cadastrado, ela
   não tem onde montar a escala. Cadastrar o mês inteiro de uma vez leva
   poucos minutos.
3. **Confira a equipe:** em **Administração → Voluntários**, cadastre as
   pessoas do Louvor e vincule ao ministério — ou deixe ela mesma fazer
   isso na tela de Presidência, que também permite. Para o teste ser
   leve, já deixar a equipe cadastrada ajuda muito.
4. **Mande para ela** (WhatsApp serve):
   - o link do sistema;
   - o e-mail e a senha temporária dela;
   - o aviso: *"Na primeira vez que abrir pode demorar um minutinho para
     carregar, é normal. Depois de entrar, toca em Trocar senha no menu
     e coloca uma senha sua."*
5. Ela entra, cai na tela de **Presidência**, monta a escala do próximo
   culto e confere na **Escala Geral** (e no PDF do mês, se quiser
   mandar no grupo).

## Login com Google (opcional, recomendado)

Com isso, presidente de ministério entra com a conta Google do celular,
sem senha temporária: na primeira vez o pedido fica **aguardando
aprovação** e você aprova em **Administração → Usuários → Pedidos de
acesso**, escolhendo papel e ministério. Sem configurar, o botão
simplesmente não aparece e o login por e-mail/senha segue normal.

1. Entre em <https://console.cloud.google.com> com sua conta Google e
   crie um projeto (ex.: `escala-viva`), se ainda não tiver.
2. Em **APIs e serviços → Tela de consentimento OAuth**, escolha
   **Externo**, preencha nome do app (`Escala Viva`) e seu e-mail de
   suporte/contato, e salve. Não precisa pedir nenhum escopo extra:
   só nome e e-mail.
3. Em **APIs e serviços → Credenciais → Criar credenciais → ID do
   cliente OAuth**, tipo **Aplicativo da Web**, nome `Escala Viva`.
   Em **Origens JavaScript autorizadas**, adicione:
   - `https://escala-viva.onrender.com`
   - `http://localhost:5173` (para testar no dev local)
   Não precisa de URI de redirecionamento.
4. Copie o **Client ID** gerado (termina com
   `.apps.googleusercontent.com`). Ele não é segredo, mas não precisa
   publicar em lugar nenhum.
5. No Render, abra o serviço `escala-viva` → **Environment** → adicione
   `GOOGLE_CLIENT_ID` com esse valor → **Save Changes**. O Render sobe
   de novo sozinho e o botão **Continuar com Google** aparece na tela
   de login.

Se o botão não aparecer, confira se a variável salvou e se a origem
autorizada está exatamente `https://escala-viva.onrender.com` (sem
barra no final).

## Como atualizar o sistema depois

Nada de subir arquivo na mão: **todo push na branch `main` do GitHub
dispara um deploy automático** no Render (build novo, mesmo link, banco
intacto). Durante o deploy o sistema fica fora do ar por alguns minutos,
então evite atualizar bem na hora em que ela estiver usando — sábado à
noite, por exemplo, é má ideia se a escala de domingo ainda não fechou.

Para acompanhar: página do serviço no Render → **Events** mostra cada
deploy e se deu certo; **Logs** mostra o que o sistema está fazendo.

## Backup do banco (faça de vez em quando)

O plano grátis do Neon não guarda histórico longo, então vale exportar
uma cópia de tempos em tempos — principalmente antes de mudanças grandes
e depois que a escala do mês fechar.

Jeito simples, pelo computador, com o Docker que você já usa:

1. Pegue a connection string no Neon (botão **Connect** no projeto).
2. Rode, trocando a string pela sua:

   ```bash
   docker run --rm postgres:16 pg_dump "SUA_CONNECTION_STRING" > backup-escalas.sql
   ```

3. Guarde o arquivo `backup-escalas.sql` gerado numa pasta sua (Drive
   pessoal serve — mas **não** na pasta compartilhada do projeto, e nunca
   no GitHub: o backup contém nomes, telefones e senhas criptografadas).

Para restaurar um dia, o caminho é o inverso (`psql` com o arquivo),
mas isso é operação para fazer com calma e ajuda — não tente sozinho
com o sistema em uso.

## Limites que você precisa conhecer

- **Sono do Render grátis:** 15 minutos sem ninguém acessar e ele dorme;
  o próximo acesso espera ~1 minuto. Não perde dado nenhum, só demora.
- **Banco nasce sozinho, mas não se altera sozinho:** as tabelas são
  criadas na primeira subida. Se um dia o sistema ganhar um campo novo
  numa tabela que já existe, será preciso uma migração — avise antes de
  subir uma versão assim.
- **Senha do admin esquecida:** não há "esqueci minha senha" por e-mail.
  A recuperação é trocar a variável `ADMIN_PASSWORD` no Render **não**
  resolve se o admin já existe (o sistema preserva a senha atual de
  propósito). Guarde bem a senha, ou crie um segundo usuário admin de
  reserva.
