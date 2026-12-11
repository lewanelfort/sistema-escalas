"""Validação e normalização de telefone brasileiro.

Fonte da verdade do formato guardado no banco: E.164 sem espaços,
ex.: ``+5596999999999`` (celular) ou ``+559633333333`` (fixo).
A exibição formatada ``(96) 99999-9999`` é responsabilidade do frontend.

Telefone é opcional no cadastro: ``None``/vazio continua ``None``.
Se preenchido, precisa ser um número brasileiro válido, porque ele é
usado para montar o link do WhatsApp (wa.me) na tela da presidência.
"""

import re

# DDDs brasileiros válidos, em faixas para não virar lista gigante.
_VALID_DDD_RANGES = (
    (11, 19),  # SP
    (21, 22), (24, 24), (27, 28),  # RJ/ES
    (31, 35), (37, 38),  # MG
    (41, 49),  # PR/SC
    (51, 51), (53, 55),  # RS
    (61, 69),  # DF/GO/TO/MT/MS/RO/AC
    (71, 71), (73, 75), (77, 77), (79, 79),  # BA/SE
    (81, 89),  # PE/AL/PB/RN/CE/PI
    (91, 99),  # PA/AP/AM/RR/MA
)

_ALLOWED_CHARS = re.compile(r"^\+?[\d\s().-]+$")


def _is_valid_ddd(ddd: int) -> bool:
    return any(start <= ddd <= end for start, end in _VALID_DDD_RANGES)


def normalize_br_phone(value: str | None) -> str | None:
    """Normaliza para E.164 (``+55DDDNUMERO``) ou levanta ``ValueError``.

    Aceita os formatos que as pessoas realmente digitam:
    ``(96) 99999-9999``, ``96 99999 9999``, ``+55 96 99999-9999``,
    ``5596999999999`` e fixo ``(96) 3333-3333``.
    """
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    if any(ch.isalpha() for ch in raw) or not _ALLOWED_CHARS.match(raw):
        raise ValueError(
            "Telefone inválido: use só números, com DDD. Ex.: (96) 99999-9999."
        )

    digits = re.sub(r"\D", "", raw)
    # Discagem internacional 0055... vira 55...
    if digits.startswith("0055"):
        digits = digits[2:]
    # Com DDI: 55 + DDD + número (12 ou 13 dígitos).
    if len(digits) in (12, 13) and digits.startswith("55"):
        digits = digits[2:]
    if len(digits) not in (10, 11):
        raise ValueError(
            "Telefone inválido: informe DDD + número. Ex.: (96) 99999-9999."
        )

    ddd = int(digits[:2])
    number = digits[2:]
    if not _is_valid_ddd(ddd):
        raise ValueError(
            f"Telefone inválido: o DDD {digits[:2]} não existe. "
            "Confira o DDD. Ex.: (96) 99999-9999."
        )
    if len(number) == 9:
        if not number.startswith("9"):
            raise ValueError(
                "Telefone inválido: celular com 9 dígitos precisa começar com 9. "
                "Ex.: (96) 99999-9999."
            )
    else:  # 8 dígitos: fixo
        if number.startswith("9"):
            raise ValueError(
                "Telefone inválido: parece celular sem o 9 inicial. "
                "Ex.: (96) 99999-9999."
            )
        if number[0] not in "2345":
            raise ValueError(
                "Telefone inválido: número fixo precisa começar com 2, 3, 4 ou 5. "
                "Ex.: (96) 3333-3333."
            )
    return f"+55{digits}"
