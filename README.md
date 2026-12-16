# Escala Viva

[English version](README.en.md)

*Volunteer scheduling for church ministries (Seventh-day Adventist —
IASD), in production with real users. The Sabbath School (Escola
Sabatina) coordinator builds the Saturday-morning program across
ministries.*

Sistema de escalas de voluntários de uma igreja: ministérios,
voluntários, cultos/eventos e quem serve em cada um, com pontos por
escalação e uma escala geral para consulta e impressão.

**No ar:** https://escala-viva.onrender.com/escala-geral — a escala
geral é pública, sem login. Hospedagem gratuita (Render) dorme após
um tempo sem uso: o primeiro acesso pode levar ~1 minuto para acordar
(*first load may take ~1 min on the free tier*).

## Exemplos

Dados fictícios, só para ilustrar as telas.

![Escala Geral: calendário do mês](docs/screenshots/escala-geral.svg)

*Escala Geral — calendário do mês, com culto sem escalados visível como buraco a preencher.*

![Folha mensal do Ministério da Música](docs/screenshots/folha-musica.svg)

*Folha mensal em PDF/PNG, uma página por ministério, pronta para imprimir ou mandar no WhatsApp.*

![Folha mensal da Escola Sabatina](docs/screenshots/folha-escola-sabatina.svg)

*Escola Sabatina — as partes do programa de sábado como colunas, com o ministério responsável por cada uma.*

![Editor de personalização da folha](docs/screenshots/editor-personalizacao.svg)

*Editor da folha: fundo, foto própria e adesivos de colagem arrastáveis, nunca sobre a tabela.*

## O problema

Montar a escala dos ministérios (louvor, mídia, recepção, crianças...)
em planilha ou mensagem solta gera conflito de horário, gente escalada
em dois lugares e ninguém sabendo ao certo quem serve no domingo.
Este sistema centraliza ministérios, voluntários e eventos, e deixa
cada presidente de ministério montar a escala da sua equipe, enquanto
a escala geral fica disponível para consulta.

## Stack

- **Frontend:** React 18 + TypeScript + Vite + Tailwind CSS
- **Backend:** FastAPI + SQLAlchemy (autenticação JWT)
- **Banco:** PostgreSQL 16
- **Ambiente:** Docker Compose (frontend, backend e banco)

## Telas e papéis

| Rota | Tela | Quem acessa |
|---|---|---|
| `/escala-geral` | Calendário do mês + detalhe por dia (ou mês inteiro), busca, filtro por ministério e PDF mensal | Consulta |
| `/login` | Entrada com e-mail e senha | Todos os usuários |
| `/admin` | Ministérios, usuários, voluntários e eventos (CRUD completo) | `ADMIN` |
| `/presidente` | Montar a escala do ministério e gerenciar a equipe | `PRESIDENT` e `ADMIN` |

Voluntário não tem login: é um cadastro (nome, telefone) escalado
pelos presidentes de ministério. Cada escalação vale de 1 a 3 pontos.

## Identidade visual

Dois temas convivem no sistema, com seletor no topo
(Automático / Manila / Noturno) e padrão seguindo o aparelho:

- **Manila** (claro): papel de arquivo, fichas, etiqueta amarela de
  data, carimbos e títulos em máquina de escrever.
- **Noturno** (escuro): azul-marinho, violeta e ciano, com abas
  segmentadas, botões grandes e cores vivas por ministério.

A troca é feita por tokens (variáveis CSS) mapeados no Tailwind, sem
cores fixas nas telas. A impressão/PDF da escala geral sai sempre no
tema claro. Sem fonte externa: funciona offline.

## Escala geral: calendário e folha mensal

A escala geral abre no calendário do mês: no celular, pontinhos
coloridos por ministério (pontinho vazado = culto sem ninguém
escalado); no computador, cada dia mostra culto, horário e quantos
estão escalados. Clicar num dia mostra as fichas daquele dia embaixo,
com alternância para a lista do mês inteiro. Culto ainda sem ninguém
escalado aparece no calendário e no detalhe, para o buraco ficar
visível.

O botão **Baixar PDF do mês** gera a folha mensal em paisagem, uma
página por ministério: cultos nas linhas, funções nas colunas e o
nome de quem serve em cada célula (traço onde não há ninguém daquele
ministério). Escolhendo todos os ministérios, quem não tem nenhuma
escala no mês é pulado.

## Ministérios e Escola Sabatina

Os ministérios oficiais da IASD já vêm pré-cadastrados com descrição,
cor e logo oficial (baixadas de
https://downloads.adventistas.org/pt/kits/logotipos/); o admin ativa
os que a igreja tem e pode subir a logo de qualquer um. A **Escola
Sabatina** é o ministério coordenador: o presidente dela escala
voluntários de qualquer ministério ativo e monta o programa de sábado
(partes ordenadas com ministério/voluntário responsável), que aparece
na Escala Geral e na folha mensal dela. Os demais presidentes montam
só a escala do próprio ministério.

## Como rodar (Docker)

Pré-requisito: Docker com Compose.

```bash
git clone https://github.com/lewanelfort/sistema-escalas.git
cd sistema-escalas
cp .env.example .env   # ajuste os valores no .env antes de subir
docker compose up --build
```

- Frontend: http://localhost:5173
- Backend: http://localhost:8000 (saúde em `/api/health`)
- Banco: localhost:5432

O `.env` guarda as credenciais locais (banco, chave JWT e usuário
admin do seed) e **não** é versionado — o `.env.example` traz só os
nomes das variáveis com valores fictícios. Na primeira subida as
tabelas são criadas sozinhas e o seed cria o usuário admin definido no
`.env` e os ministérios base (Ministério da Música, Mídia e Recepção). Voluntários e
cultos de exemplo só entram com `SEED_DEMO=true`, para demonstração
local; em produção o padrão é `false`, sem dados fictícios. Reiniciar
não duplica nada nem sobrescreve senha já trocada pela tela
**Trocar senha**.

Testes: pytest — 35 testes das regras centrais da escala e da blindagem (limite diário de pontos, aviso de conflito, normalização de função, validação de telefone, permissões, rate limit de login, headers de segurança). Rode com `cd backend && pip install -r requirements-dev.txt && pytest`.

## Deploy (produção)

No ar em **https://escala-viva.onrender.com**, hospedado em **Render (grátis) + Neon (PostgreSQL grátis)**:
um serviço único, com o `Dockerfile` da raiz buildando o frontend e o
backend servindo tela e API no mesmo endereço, banco externo via
`DATABASE_URL`, CORS fechado e seed limpo. O `render.yaml` descreve o
serviço e cada push na `main` faz deploy automático.

Passo a passo completo, incluindo criar a conta da primeira presidente
de ministério e fazer backup: [docs/deploy-render-neon.md](docs/deploy-render-neon.md).

Limite conhecido desta fase: não há ferramenta formal de migração
(como o Alembic). Banco novo nasce com `create_all` e algumas
migrações aditivas e idempotentes rodam na subida (por exemplo, as
colunas do login com Google); qualquer outra alteração em tabela já
existente ainda exige migração manual.

## Status

No ar desde 11/12/2026 em https://escala-viva.onrender.com, em uso
real na igreja local: presidentes de ministério aprovadas (Música e
Escola Sabatina, esta como coordenadora do programa de sábado) e os
ministérios da igreja ativados no catálogo oficial. O
`docker-compose.yml` continua sendo o ambiente de desenvolvimento
(Vite dev server e `uvicorn --reload`).

## Roadmap

- [x] Identidade visual própria com dois temas (claro/escuro)
- [x] Escala geral dividida: calendário do mês + detalhe por dia
- [x] Download da escala mensal em PDF, uma folha por ministério
- [x] Hospedagem no ar: Render + Neon, serviço único, CORS restrito e seed limpo
- [x] Avisar pelo WhatsApp (fase 1): botão com mensagem pronta na presidência, telefone validado no cadastro
- [x] Login com Google com aprovação do admin (ativar com `GOOGLE_CLIENT_ID`; sem ele, só e-mail/senha)
- [ ] Área do voluntário, se houver demanda (link pessoal, sem conta)
- [ ] Alertas automáticos de WhatsApp, só se a demanda justificar (canal oficial)

As decisões por trás desses itens estão em
[docs/decisoes.md](docs/decisoes.md) (resumo em inglês em
[docs/decisions.en.md](docs/decisions.en.md)).

## Licença

[MIT](LICENSE). As logos da IASD e dos ministérios são marcas dos
respectivos donos e não estão cobertas pela licença do código.
