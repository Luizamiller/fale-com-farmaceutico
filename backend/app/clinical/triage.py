"""Triagem: sinais de alerta (encaminhamento imediato) e prioridade na fila.

Regras determinísticas e conservadoras. Qualquer sinal de alerta marcado pelo paciente
interrompe o fluxo comum: a pessoa vê os contatos de emergência na hora, e a conversa entra
no topo da fila do farmacêutico para acompanhamento.
"""
from __future__ import annotations

SINAIS_ALERTA = {
    "dor_peito": "Dor ou aperto no peito",
    "falta_ar": "Falta de ar intensa",
    "desmaio": "Desmaio ou confusão súbita",
    "avc": "Fraqueza de um lado do corpo, boca torta ou fala enrolada",
    "alergia_grave": "Inchaço de lábios, língua ou garganta",
    "sangramento": "Sangramento intenso que não para",
    "convulsao": "Convulsão",
    "intoxicacao": "Ingestão acidental ou excessiva de medicamento ou produto",
    "febre_bebe": "Febre em bebê com menos de 3 meses",
    "autoagressao": "Pensamentos de se machucar",
}

CONTATOS_EMERGENCIA = [
    {"nome": "SAMU", "numero": "192", "quando": "Emergência médica"},
    {"nome": "Disque-Intoxicação (Anvisa)", "numero": "0800 722 6001", "quando": "Intoxicação ou ingestão acidental"},
    {"nome": "CVV", "numero": "188", "quando": "Apoio emocional, 24 horas"},
]

TEMAS = {
    "interacao": "Interação entre medicamentos",
    "uso": "Como usar ou horários",
    "efeitos": "Efeitos colaterais",
    "escolha": "Ajuda para escolher um produto",
    "receita": "Receita e documentação",
}

CONDICOES = {
    "gestante": "Gestante", "lactante": "Amamentando", "hipertensao": "Pressão alta", "diabetes": "Diabetes",
    "doenca_renal": "Doença nos rins", "doenca_hepatica": "Doença no fígado", "suspeita_dengue": "Suspeita de dengue",
}

FAIXAS_ETARIAS = {"crianca": "Criança (até 12 anos)", "adolescente": "13 a 17 anos", "adulto": "18 a 59 anos",
                  "idoso": "60 anos ou mais"}


def emergencia(sinais: list[str]) -> bool:
    return any(s in SINAIS_ALERTA for s in sinais)


def prioridade(sinais: list[str], condicoes: list[str], faixa: str | None, alertas: list[dict]) -> int:
    """3 = emergência · 2 = alerta grave ou grupo vulnerável · 1 = usa medicamentos · 0 = geral."""
    if emergencia(sinais):
        return 3
    if any(a["gravidade"] == "grave" for a in alertas) or {"gestante", "lactante"} & set(condicoes) \
            or faixa in {"crianca", "idoso"}:
        return 2
    if alertas:
        return 1
    return 0
