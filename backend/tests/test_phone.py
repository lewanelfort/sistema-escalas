"""Telefone: normalização E.164 é a fonte da verdade do link wa.me."""

import pytest

from app.core.phone import normalize_br_phone


@pytest.mark.parametrize("raw,expected", [
    ("(96) 99999-9999", "+5596999999999"),
    ("96 99999 9999", "+5596999999999"),
    ("+55 96 99999-9999", "+5596999999999"),
    ("5596999999999", "+5596999999999"),
    ("0055 96 99999-9999", "+5596999999999"),
    ("(96) 3333-3333", "+559633333333"),  # fixo também normaliza
    (None, None),                          # telefone é opcional
    ("", None),
    ("   ", None),
])
def test_telefone_valido_normaliza_para_e164(raw, expected):
    assert normalize_br_phone(raw) == expected


@pytest.mark.parametrize("raw", [
    "telefone da Mariana",   # letras
    "99999-9999",            # sem DDD
    "(20) 99999-9999",       # DDD inexistente
    "(96) 89999-9999",       # celular de 9 dígitos sem começar com 9
    "(96) 9999-9999",        # parece celular sem o 9 inicial
    "(96) 1333-3333",        # fixo começando fora de 2-5
    "+1 415 555 0132",       # número de outro país
])
def test_telefone_invalido_e_recusado(raw):
    with pytest.raises(ValueError):
        normalize_br_phone(raw)
