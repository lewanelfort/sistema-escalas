"""Catálogo oficial de ministérios/departamentos da IASD (igreja local).

Fonte da verdade do seed: cada item tem slug estável, nome, descrição
curta escrita para o sistema (sem copiar texto de manual), cor do selo
e se nasce ativo. Ministérios do catálogo nascem INATIVOS — o admin
ativa os que a igreja dele tem — exceto a Escola Sabatina, que é o
ministério coordenador do programa de sábado.

O ministério que já existia como "Louvor" é o Ministério da Música:
o seed renomeia o mesmo registro (preservando voluntários, escalas e
presidente), sem criar duplicado. Mídia é preservada como está, e a
Comunicação oficial entra no catálogo como departamento próprio.
"""

# slug, nome, descrição, cor, nasce ativo, coordenador
MINISTRY_CATALOG = [
    {
        "slug": "escola-sabatina",
        "name": "Escola Sabatina",
        "description": "Programa de sábado de manhã: estudo da Lição em classes por idade, comunhão e ênfase missionária. Coordena as partes do programa e os ministérios envolvidos.",
        "color_hex": "#B45309",
        "is_active": True,
        "is_coordinator": True,
    },
    {
        "slug": "ministerio-pessoal",
        "name": "Ministério Pessoal",
        "description": "Prepara e mobiliza os membros para o trabalho missionário pessoal, estudos bíblicos e conquista de pessoas para Cristo.",
        "color_hex": "#0F766E",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "mordomia-crista",
        "name": "Mordomia Cristã",
        "description": "Promove a fidelidade a Deus no tempo, nos talentos e nos recursos, incluindo dízimos e ofertas.",
        "color_hex": "#92400E",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ministerio-da-musica",
        "name": "Ministério da Música",
        "description": "Cuida do louvor e da música dos cultos e programações, incluindo equipes de louvor, corais e instrumentistas.",
        "color_hex": "#7C3AED",
        "is_active": True,
        "is_coordinator": False,
    },
    {
        "slug": "comunicacao",
        "name": "Comunicação",
        "description": "Divulga as atividades da igreja e cuida de mídia, som, imagem, transmissão e redes sociais.",
        "color_hex": "#0284C7",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "recepcao",
        "name": "Recepção",
        "description": "Acolhe membros e visitantes na chegada aos cultos, com atenção especial a quem vem pela primeira vez.",
        "color_hex": "#10B981",
        "is_active": True,
        "is_coordinator": False,
    },
    {
        "slug": "diaconato",
        "name": "Diaconato",
        "description": "Serve à igreja nas necessidades práticas dos cultos e dos membros, incluindo a Santa Ceia e o cuidado com o templo.",
        "color_hex": "#475569",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ancionato",
        "name": "Ancionato",
        "description": "Anciãos que apoiam o pastor na liderança espiritual, nas visitas e na condução dos cultos.",
        "color_hex": "#713F12",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ministerio-jovem",
        "name": "Ministério Jovem",
        "description": "Trabalha com os jovens da igreja em comunhão, discipulado, serviço e missão, incluindo o Culto Jovem.",
        "color_hex": "#DB2777",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "desbravadores",
        "name": "Desbravadores",
        "description": "Clube para meninos e meninas de 10 a 15 anos, com atividades ao ar livre, classes, especialidades e serviço à comunidade.",
        "color_hex": "#166534",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "aventureiros",
        "name": "Aventureiros",
        "description": "Clube para crianças de 6 a 9 anos, com atividades lúdicas, valores cristãos e participação da família.",
        "color_hex": "#EA580C",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ministerio-da-crianca",
        "name": "Ministério da Criança",
        "description": "Cuida do ensino e das atividades das crianças, incluindo as divisões infantis da Escola Sabatina e a Escola Cristã de Férias.",
        "color_hex": "#F59E0B",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ministerio-do-adolescente",
        "name": "Ministério do Adolescente",
        "description": "Acompanha os adolescentes no crescimento da fé, com classes, atividades e mentoria próprias para a idade.",
        "color_hex": "#0891B2",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ministerio-da-mulher",
        "name": "Ministério da Mulher",
        "description": "Fortalece as mulheres da igreja e da comunidade em vida espiritual, serviço e apoio mútuo.",
        "color_hex": "#BE185D",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ministerio-da-familia",
        "name": "Ministério da Família",
        "description": "Fortalece casais e famílias com ensino bíblico, aconselhamento e programações para o lar.",
        "color_hex": "#65A30D",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "asa",
        "name": "ASA — Ação Solidária Adventista",
        "description": "Braço de assistência social da igreja: ajuda a famílias e à comunidade com alimentos, roupas e ações solidárias.",
        "color_hex": "#DC2626",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "evangelismo",
        "name": "Evangelismo",
        "description": "Planeja e conduz campanhas e ações evangelísticas para alcançar a comunidade ao redor da igreja.",
        "color_hex": "#1D4ED8",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "ministerio-da-saude",
        "name": "Ministério da Saúde",
        "description": "Promove saúde integral e hábitos saudáveis na igreja e na comunidade, com feiras e orientações de saúde.",
        "color_hex": "#059669",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "pequenos-grupos",
        "name": "Pequenos Grupos",
        "description": "Coordena os grupos que se reúnem nas casas para estudo da Bíblia, comunhão e cuidado mútuo durante a semana.",
        "color_hex": "#9333EA",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "secretaria",
        "name": "Secretaria",
        "description": "Cuida dos registros da igreja, atas, transferências de membros e da correspondência oficial.",
        "color_hex": "#334155",
        "is_active": False,
        "is_coordinator": False,
    },
    {
        "slug": "tesouraria",
        "name": "Tesouraria",
        "description": "Administra as finanças da igreja local, registrando dízimos, ofertas e despesas com transparência.",
        "color_hex": "#854D0E",
        "is_active": False,
        "is_coordinator": False,
    },
]

# Partes padrão do programa da Escola Sabatina, na ordem sugerida.
# O coordenador pode adicionar, remover e reordenar à vontade.
DEFAULT_PROGRAM_PARTS = [
    "Abertura",
    "Louvor",
    "Oração",
    "Boas-vindas / Recepção",
    "Informativo / Missão",
    "Estudo da Lição (classes)",
    "Encerramento",
]
