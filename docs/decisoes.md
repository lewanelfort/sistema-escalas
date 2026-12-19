# Decisões de produto e design

Registro das decisões tomadas ao longo do projeto, para o histórico
contar não só o que mudou, mas por quê. Resumo em inglês:
[decisions.en.md](decisions.en.md).

As decisões principais, em 30 segundos:

- **Uso real primeiro, escopo depois**: o sistema está em uso numa
  igreja local, com presidentes de ministério montando as próprias
  escalas; área do voluntário, alertas automáticos e confirmação de
  presença só entram com demanda real.
- **Hospedagem grátis para o piloto**: Render (serviço único) + Neon
  (PostgreSQL fora, porque o Postgres grátis do Render expira em 30
  dias); o serviço dorme após ~15 minutos e leva ~1 minuto para
  acordar — custo aceito e avisado.
- **WhatsApp é botão, não automação**: a presidente envia do próprio
  número com mensagem pronta; automação não oficial foi descartada
  pelo risco de banimento.
- **Login com Google com aprovação**: conta nova nasce pendente, sem
  token e sem acesso, até o admin aprovar papel e ministério.
- **Avisar, não bloquear**: conflito de escala gera aviso com
  confirmação, porque às vezes a dupla escalação é intencional; e a
  Escola Sabatina é o ministério coordenador, único (além do admin)
  que escala em qualquer ministério ativo.

## Dados pessoais

Telefone de voluntário é dado pessoal (LGPD): o cadastro é opcional,
o número é validado e guardado normalizado em E.164, só admin e
presidentes de ministério o veem (para o botão **Avisar** do
WhatsApp) e ele nunca aparece na Escala Geral pública nem nas
respostas de conflito. Correção de 2026-12-16: a listagem de escalas
não filtrava pelo ministério do presidente e foi fechada no silo.

## Escala geral: mês completo + detalhe por dia

**Status: implementado.**

A escala geral é dividida em duas partes: em cima, o calendário
do mês completo, para enxergar de relance onde há culto, onde a
equipe está completa e onde há buraco; embaixo, o detalhe por dia,
com as fichas de cada culto. Clicar num dia do calendário mostra
aquele dia no detalhe.

No celular, o calendário não mostra nomes (viraria um formigueiro):
só pontinhos coloridos por ministério nos dias com escala, com a
lista de dias embaixo. No computador, cada dia pode mostrar culto e
horário.

A API da escala geral já aceita filtro por data inicial/final, então
a tela é trabalho de frontend. A única mudança de backend prevista é
incluir cultos ainda sem ninguém escalado, para os buracos do mês
ficarem visíveis — hoje a consulta parte das escalações.

Implementado: a resposta da rota ganhou o campo `events` com todos os
cultos do período (inclusive os vazios), sem quebrar quem só lia
`items`. No calendário, culto vazio ganha pontinho vazado; no
detalhe, a ficha diz "ninguém escalado ainda". O detalhe alterna
entre dia selecionado e mês inteiro, e busca/filtro de ministério
continuam valendo sobre ele (culto vazio continua visível sob filtro
de ministério, mas some na busca por nome).

## Download da escala: folha mensal por ministério

**Status: implementado.**

Baixar a escala gera a folha mensal de **um** ministério: uma página
em tabela, dias nas linhas, funções nas colunas, nome de quem serve
em cada célula — o papel que o presidente cola no mural ou manda no
grupo do WhatsApp.

Escala mensal de todos os ministérios numa folha só fica visualmente
poluída e ninguém lê. Quem escolher "todos" recebe um PDF com **uma
página por ministério**. A impressão sai sempre no tema claro,
independente do tema ativo na tela.

Implementado via impressão do navegador, sem dependência nova: folha
A4 em paisagem, uma página por ministério, traço nas células sem
ninguém daquele ministério. Em "todos", ministério sem nenhuma
escala no mês é pulado; escolhendo um ministério específico sem
escala, a folha dele sai com o aviso em vez de página em branco. A
nova área de impressão substitui a impressão antiga da lista.

## Área do voluntário: só com demanda

**Status: aguardando demanda.**

Hoje só admin e presidentes de ministério têm login; a escala geral
cobre a consulta de quem serve. Conta de voluntário (cadastro, senha
esquecida, confirmação, troca de turno, notificação) é um projeto
dentro do projeto, e só entra se a demanda aparecer de verdade.

Se aparecer, o primeiro passo não é conta com senha: é um **link
pessoal revogável por voluntário**, gerado pelo presidente e enviado
por WhatsApp, abrindo direto na próxima escala da pessoa, com
confirmar presença e pedir troca. Conta completa só se um dia
precisar de histórico e indisponibilidade recorrente.

Relacionado: hoje não existe status de confirmação no modelo de
dados (a escalação tem só pontos de 1 a 3). Um carimbo de
CONFIRMADO/PENDENTE só entra quando houver dado real por trás.

## WhatsApp: fase 1 é botão, não automação

**Status: fase 1 implementada; fases seguintes aguardando demanda.**

O telefone do voluntário já existia no cadastro, mas como texto livre.
Para avisar pelo WhatsApp sem custo e sem risco, a fase 1 é um botão
**Avisar** na tela da presidência: abre o WhatsApp de quem preside com
a mensagem pronta (culto, data, horário, função e link da Escala
Geral), e a pessoa só aperta enviar, do próprio número.

Para o link funcionar, o telefone passou a ser validado no backend
(fonte da verdade) e guardado normalizado em E.164
(`+5596999999999`); a tela exibe formatado `(96) 99999-9999` e os
formulários têm máscara ao digitar. Telefone continua opcional, mas
se preenchido precisa ser brasileiro válido (DDD existente, celular
com 9 inicial). Sem telefone válido, o botão vira um discreto
"sem telefone" — nunca um link quebrado. O número nunca aparece na
Escala Geral pública.

Fases seguintes, só com demanda: o link pessoal de confirmar/trocar
dentro da mensagem, e alertas automáticos apenas pelo canal oficial
do WhatsApp para empresas (número dedicado, modelo aprovado,
consentimento e custo avaliado). Automação não oficial de WhatsApp
pessoal fica fora: risco de banimento do número.

## Hospedagem: Render + Neon gratuitos para o primeiro teste

**Status: implementado.**

As primeiras usuárias reais são presidentes de ministério,
acessando do celular. Para esse uso o custo precisa ser zero
e o atrito mínimo: Render free roda o serviço único (tela + API no
mesmo endereço, deploy a cada push na `main`) e o Neon free guarda o
PostgreSQL sem prazo de expiração — o Postgres grátis do Render expira
em 30 dias, por isso o banco fica fora. O preço do grátis é o serviço
dormir após 15 minutos e demorar ~1 minuto para acordar no primeiro
acesso; isso foi aceito para o teste e avisado a quem usa.

Decisões do pacote pré-lançamento:

- Banco nasce sozinho (`create_all` + seed na subida), sem ferramenta
  formal de migração (Alembic) nesta fase; mudanças pontuais entram
  como migrações aditivas e idempotentes na subida, e qualquer outra
  alteração em tabela existente exige migração manual.
- Seed de produção cria só admin e ministérios base; dados fictícios
  apenas com `SEED_DEMO=true`. Sem `ADMIN_EMAIL`/`ADMIN_PASSWORD` e sem
  admin no banco, a subida falha com mensagem clara em vez de criar
  senha padrão. Reiniciar nunca sobrescreve senha trocada.
- Quem recebe senha temporária troca a própria senha na tela
  **Trocar senha** (admin e presidente).
- CORS fechado por lista configurável; em produção a tela vem da mesma
  origem e nem depende de CORS.

Se o teste aprovar e o sistema virar oficial, as rotas pagas avaliadas
foram Railway (facilidade, conta variável) e VPS Hetzner (preço fixo,
manutenção própria). Como o banco já fica separado no Neon, migrar é
trocar o `DATABASE_URL`.

## Login com Google com aprovação

**Status: implementado.**

Presidente de ministério é quem mais sofre com senha temporária ditada e
esquecida. O login com Google (Google Identity Services) resolve sem
abrir a porta: conta Google nova entra **pendente**, sem token e sem
acesso, até o admin aprovar escolhendo papel e ministério (ou recusar).
E-mail verificado igual ao de usuário já cadastrado vincula a conta
Google e entra direto. O login por e-mail/senha continua como reserva.

Decisões de implementação:

- Sem dependência nova: o PyJWT (já usado nos tokens do sistema) valida
  a assinatura RS256 do ID token contra o JWKS do Google, conferindo
  emissor, audiência (`GOOGLE_CLIENT_ID`), expiração e e-mail
  verificado. `cryptography` virou dependência explícita.
- `GOOGLE_CLIENT_ID` é opcional: sem a variável o botão não aparece e
  nada muda — o deploy pode subir antes de a credencial existir.
- Migração aditiva e idempotente na subida (`google_sub`, `status`,
  `hashed_password` nullable no Postgres): usuários existentes nascem
  `APPROVED` e ninguém perde acesso no deploy.
- Conta só-Google não tem senha local: tentar entrar por senha ou
  trocar senha recebe erro claro em português, em vez de quebrar.

## Ministérios oficiais IASD e Escola Sabatina coordenadora

**Status: implementado.**

O sistema nasceu com Louvor (hoje Ministério da Música), Mídia e Recepção, mas a igreja local tem
departamentos oficiais. O seed agora traz o catálogo da IASD (Escola
Sabatina, Ministério Pessoal, Mordomia Cristã, Música, Comunicação,
Diaconato, Ancionato, Jovem, Desbravadores, Aventureiros, Criança,
Adolescente, Mulher, Família, ASA, Evangelismo, Saúde, Pequenos
Grupos, Secretaria e Tesouraria), cada um com descrição, cor e slug
estável. Os do catálogo nascem **inativos** — o admin ativa os da
igreja dele — exceto a Escola Sabatina. O ministério existente
"Louvor" é renomeado para Ministério da Música no mesmo registro
(preservando voluntários, escalas e presidente), sem duplicar; Mídia
é preservada e a Comunicação oficial entra como departamento próprio. Seed e
migração são aditivos e idempotentes: reiniciar não duplica nem apaga
o que o admin editou.

A Escola Sabatina é o programa de sábado de manhã inteiro (estudo da
Lição em classes por idade, comunhão e missão), dirigido pelo diretor
com o conselho, envolvendo Música, Recepção, Criança e outros. Por
isso ela é o **ministério coordenador**: o presidente dela é o único
(além do admin) que escala voluntários de qualquer ministério ativo e
monta o **programa do evento** — partes ordenadas (abertura, louvor,
oração, boas-vindas, informativo/missão, estudo da Lição,
encerramento) com ministério e/ou voluntário responsável. Presidente
comum continua no silo do próprio ministério. O programa aparece na
Escala Geral e vira as colunas da folha mensal da Escola Sabatina.

Logos oficiais dos ministérios foram baixadas da página oficial de
downloads da IASD (https://downloads.adventistas.org/pt/kits/logotipos/),
recortadas e otimizadas, embutidas como data URI
(`frontend/src/assets/ministryLogos.ts`); as que não estavam na página
(Música, Criança, Comunicação, Secretaria, Tesouraria e ASA) vieram de
arquivos oficiais enviados depois e passaram pelo mesmo tratamento.
Hoje são 18 logos oficiais embutidas; só Recepção, Diaconato,
Ancionato e a Mídia legada usam o selo do sistema (inicial + cor), e o
admin pode subir a logo oficial de qualquer ministério na tela de
ministérios.

## Colagem arrastável na folha mensal

**Status: implementado.**

A folha personalizável ganhou colagem livre (issue #7, fase 3): paleta
de emojis por tema (fé, música, mídia, recepção, celebração) e
adesivos do sistema (carimbo, etiqueta, fita, estrela, coração e
ícones de serviço). Tocar adiciona; arrastar move com mouse ou dedo;
o selecionado ajusta tamanho, giro, ordem e apaga (teclado: setas e
Delete). Posições são percentuais da folha, salvas no modelo por
ministério neste aparelho junto de fundo/adesivos fixos — modelo
antigo sem colagem abre vazio, e "Restaurar padrão" limpa tudo.

A regra central é a **zona proibida**: adesivo nunca fica sobre a
tabela da escala nem sobre o título/logo. Durante o arrasto ele pode
passar por cima, mas ao soltar desliza para a borda livre mais
próxima (cabeçalho, margens ou rodapé); se não couber, volta à
posição anterior. A mesma resolução vale para teclado,
redimensionamento e leitura do modelo salvo. Impressão e PNG usam o
mesmo desenho da pré-visualização, sem marca de seleção.

## Cultos recorrentes e copiar escala anterior

**Status: implementado.**

**Gerar cultos do mês** (Admin → Eventos): nome, um ou mais dias da
semana, mês/ano e horário (término opcional), com pré-visualização
das datas. A geração é idempotente no backend
(`POST /api/services/batch`): culto com mesmo nome, data e horário de
início já existente é pulado e reportado — repetir a geração do mês
não duplica nada.

**Copiar do culto anterior** (Presidência → Montar Escala): traz
voluntário, função e pontos do culto anterior mais recente em que o
ministério teve escala, sem duplicar quem já está escalado no culto
atual; quem saiu da equipe ou estouraria o limite diário de pontos é
pulado, e a tela reporta copiados/pulados. Presidente comum só copia
o próprio ministério; coordenadora (Escola Sabatina) e admin, qualquer
ministério ativo. Para a Escola Sabatina, a cópia inclui o programa do
culto anterior com programa (partes e responsáveis, sem duplicar parte
já existente), e a aba do programa tem o botão próprio "Copiar
programa do sábado anterior".

## Foto de fundo, sugestão de função e aviso de conflito

**Status: implementado.**

**Foto própria de fundo na folha** (issue #7, fase 2): além dos
fundos prontos, o presidente sobe uma foto do aparelho como fundo da
folha do ministério. A foto é reduzida/comprimida no navegador
(maior lado ~1600px, JPEG, degraus de qualidade/tamanho até caber no
teto de armazenamento) e salva no modelo por ministério neste
aparelho, junto de fundo/adesivos/colagem — modelo antigo sem foto
abre normal, "Restaurar padrão" e escolher um fundo pronto removem a
foto, e em "Todos" cada folha tem a sua. Sliders de véu claro
(0–90%, padrão 58%) e desfoque (0–12px, padrão 4px) mantêm a tabela
legível; pré-visualização, impressão/PDF e PNG usam o mesmo desenho.
Se o armazenamento do aparelho estiver cheio, a foto vale só para
aquela impressão e a tela avisa em português.

**Sugestão de função ao escalar**: o campo de função na Presidência
sugere as funções já usadas naquele ministério
(`GET /api/assignments/roles`), ordenadas por frequência e recência,
busca sem diferenciar maiúsculas/acentos. As grafias são agrupadas
sem acento/caixa e a sugestão usa a mais usada — "violao" não vira
coluna nova ao lado de "Violão"; inclusive ao salvar, o backend
normaliza para a grafia canônica se a função já existe. Função nova
continua permitida. Presidente comum só vê funções do próprio
ministério; coordenadora e admin, de qualquer ministério ativo.

**Aviso de conflito**: escalar alguém que já serve em outro
ministério no mesmo culto mostra aviso ("já está escalado em
Recepção (Porta) neste culto") com confirmação — **não bloqueia**,
porque às vezes é intencional. A informação vem do backend
(`GET /api/assignments/conflicts` antes de escalar e campo
`conflicts` na resposta/lista), só com ministério e função, sem
telefone. Na lista de escalados, quem tem conflito ganha o selo
discreto "Também em {ministério}".

**Folha larga não corta linha**: na folha da Escola Sabatina (9
colunas), o ministério responsável por cada parte sai abreviado na
célula ("Ministério da Música" -> "Música", "Ministério da
Criança" -> "Criança", "ASA — Ação Solidária Adventista" -> "ASA";
se o responsável é a própria Escola Sabatina e há voluntário, o
nome dela sai e fica só a pessoa) — o voluntário continua com nome
completo. A fonte da tabela parte da escala por cultos/colunas e,
em folha de muitas colunas, encolhe em degraus conforme o
comprimento estimado do conteúdo até caber na página (piso de
0.5rem), em vez de cortar o último sábado em silêncio. Colunas com
largura fixa (data/culto/funções) e cabeçalho menor em folha larga
evitam quebra de palavra no meio. Folha comum mantém a fonte de
antes.

## Blindagem contra varredura e força bruta

**Status: implementado.**

Pacote de endurecimento depois de revisar o que um pentest apontaria:

- **Docs da API fechados em produção**: `/docs`, `/redoc` e
  `/openapi.json` desligados por padrão; só religam com
  `ENABLE_API_DOCS=true` no dev local. A documentação interativa é
  útil para quem desenvolve e é o mapa de endpoints para quem varre.
- **Rate limit no login**: 10 tentativas falhas em 15 minutos por
  IP+e-mail (só IP no login Google, contando tokens inválidos) viram
  `429` com `Retry-After`; sucesso zera o contador. Janela deslizante
  em memória, sem dependência nova — a produção é uma instância só.
  Limitação aceita: reinício zera a contagem e, com várias
  instâncias, cada uma contaria separado. O IP real vem da última
  entrada do `X-Forwarded-For`, e só atrás de proxy confiável
  (`TRUST_PROXY_HEADERS=true` no Render, onde o processo não é
  alcançável direto); sem isso vale o IP da conexão, para o cabeçalho
  forjado não virar escape do limite.
- **Headers de segurança** em todas as respostas: CSP desenhada para
  o frontend real (script sem `unsafe-inline`/`unsafe-eval`, Google
  liberado só para o login, hash do script inline de tema;
  `style-src-attr 'unsafe-inline'` porque o React usa estilos
  dinâmicos — o ponto mais aberto, restrito a atributos),
  `frame-ancestors 'none'`/`X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy` mínima e HSTS só atrás de
  HTTPS.
- **Anti-enumeração**: e-mail inexistente, senha errada e conta
  só-Google respondem idêntico (`401`, mesma mensagem), com
  verificação contra hash falso para o tempo de resposta não
  entregar a diferença. Perde-se a dica "esta conta entra com o
  Google"; o botão do Google continua visível na tela de login.

O que **continua** como limitação conhecida, decisão separada: o JWT
fica no `localStorage`, válido por 8 horas e sem revogação ao trocar
a senha. A correção completa (cookie `httpOnly` + revogação) mexe no
fluxo de login inteiro e fica para quando houver demanda ou risco
que justifique.

## Auditoria de ataque de 2026-12-19

**Status: corrigido.** Auditoria autorizada na cópia local achou dois
furos de autorização (presidente mexia em culto; presidente órfão
listava escalas com telefone) e uma fila de itens menores. Correção:
culto só admin escreve, presidente sem ministério ou de ministério
inativo não acessa área de presidente, rate limit com teto por IP e
na troca de senha, tetos de texto, e-mail normalizado, exclusões que
apagariam histórico recusam com 409 orientando desativar, e
dependências atualizadas. Suíte em 83 testes.
