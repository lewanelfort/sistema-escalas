# Decisões de produto e design

Registro das decisões já tomadas para as próximas versões, para o
histórico do projeto contar não só o que mudou, mas por quê.

## Escala geral: mês completo + detalhe por dia

A escala geral vai ser dividida em duas partes: em cima, o calendário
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
