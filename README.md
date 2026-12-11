# Sistema de Escalas de Voluntários

Sistema de gestão de escalas de voluntários de uma igreja: ministérios,
voluntários, cultos/eventos e quem serve em cada um, com pontos por
escalação e uma escala geral para consulta e impressão.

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
nomes das variáveis com valores fictícios. Na primeira subida, o seed
cria o usuário admin definido no `.env`, ministérios e voluntários de
exemplo. O presidente de exemplo só é criado se `PRESIDENT_EMAIL` e
`PRESIDENT_PASSWORD` forem definidos.

## Status

Rodando localmente via Docker, em uso e evolução na igreja. Ainda
não está hospedado publicamente — o `docker-compose.yml` atual é de
desenvolvimento (Vite dev server e `uvicorn --reload`).

## Roadmap

- [x] Identidade visual própria com dois temas (claro/escuro)
- [x] Escala geral dividida: calendário do mês + detalhe por dia
- [x] Download da escala mensal em PDF, uma folha por ministério
- [ ] Hospedagem (build de produção, CORS restrito, HTTPS)
- [ ] Área do voluntário, se houver demanda (link pessoal, sem conta)

As decisões por trás desses itens estão em
[docs/decisoes.md](docs/decisoes.md).
