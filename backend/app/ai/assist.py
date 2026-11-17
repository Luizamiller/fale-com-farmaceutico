"""IA de apoio ao farmacêutico: resumo da triagem e rascunhos de resposta.

Princípios (aplicados em código, não só no prompt):
- **Humano no circuito:** a IA produz `Resumo` (só o farmacêutico vê) e `Rascunho` (pendente).
  Nenhuma rota permite que um rascunho vire mensagem sem um farmacêutico atribuído aprovar.
- **Minimização:** antes de qualquer chamada externa, nome, e-mail, CPF, telefone e endereço são
  removidos; só os campos clínicos necessários são enviados.
- **Sem chave, sem modelo:** sem ANTHROPIC_API_KEY, resumo e rascunhos vêm de modelos de texto
  determinísticos — claramente rotulados como tal.
"""
from __future__ import annotations

import json
import logging
import re

from ..clinical.triage import CONDICOES, FAIXAS_ETARIAS, TEMAS
from ..config import get_settings

log = logging.getLogger("fcf.ia")

_PADROES = [
    (re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+"), "[e-mail]"),
    (re.compile(r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b"), "[cpf]"),
    (re.compile(r"(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]?\d{4}\b"), "[telefone]"),
    (re.compile(r"\b(?:rua|av\.?|avenida|alameda|travessa)\s+[^,\n]+,?\s*\d+", re.I), "[endereço]"),
]


def redigir(texto: str, nomes: list[str] | None = None) -> str:
    """Remove identificadores diretos antes de enviar texto a um provedor externo."""
    for padrao, sub in _PADROES:
        texto = padrao.sub(sub, texto)
    for n in nomes or []:
        for parte in [p for p in n.split() if len(p) > 2]:
            texto = re.sub(rf"\b{re.escape(parte)}\b", "[nome]", texto, flags=re.I)
    return texto


def contexto_clinico(conversa) -> dict:
    t = conversa.triagem
    nomes = [conversa.cliente.nome] if conversa.cliente else []
    return {
        "tema": TEMAS.get(conversa.tema, conversa.tema),
        "descricao": redigir(t.descricao, nomes),
        "produto_de_interesse": conversa.produto.nome if conversa.produto else None,
        "medicamentos_em_uso": t.medicamentos,
        "alergias": redigir(t.alergias or "", nomes) or None,
        "condicoes": [CONDICOES.get(c, c) for c in t.condicoes],
        "faixa_etaria": FAIXAS_ETARIAS.get(t.faixa_etaria or "", None),
        "alertas_para_revisao": [
            {"gravidade": a["gravidade"], "envolvidos": a["envolvidos"], "efeito": a["efeito"]}
            for a in (t.checagem or {}).get("alertas", [])
        ],
        "nao_reconhecidos": (t.checagem or {}).get("nao_reconhecidos", []),
        "ultimas_mensagens": [
            {"de": m.papel_autor, "texto": redigir(m.conteudo, nomes)}
            for m in conversa.mensagens[-8:] if m.tipo == "texto"
        ],
    }


SYSTEM_RESUMO = """Você apoia um farmacêutico habilitado num atendimento por chat de uma farmácia.
Resuma a triagem para o farmacêutico ler em 15 segundos. Não diagnostique, não prescreva, não
invente informação que não esteja nos dados. Se algo importante estiver faltando, liste como pergunta.
Responda APENAS com JSON: {"queixa": str, "pontos_de_atencao": [str], "perguntas_sugeridas": [str]}."""

SYSTEM_RASCUNHO = """Você redige um RASCUNHO de resposta que um farmacêutico habilitado vai revisar, editar e só
então enviar ao paciente. Regras:
- Português do Brasil, tom acolhedor e claro, no máximo 5 frases curtas.
- Não diagnostique. Não altere dose de medicamento prescrito. Não recomende medicamento de prescrição.
- Se houver alerta de interação, peça confirmação ao paciente e oriente procurar o prescritor quando cabível.
- Se faltar informação para orientar com segurança, faça no máximo 2 perguntas objetivas.
- Quando houver sinais que exijam avaliação médica, diga isso claramente.
Devolva só o texto do rascunho."""


def _cliente_claude():
    cfg = get_settings()
    if not cfg.anthropic_api_key:
        return None
    import anthropic
    return anthropic.Anthropic(api_key=cfg.anthropic_api_key)


def _texto(resp) -> str:
    return "".join(b.text for b in resp.content if getattr(b, "type", "") == "text").strip()


# ------------------------------------------------------------------ resumo
def resumo_deterministico(ctx: dict) -> dict:
    pontos = []
    for a in ctx["alertas_para_revisao"]:
        pontos.append(f"Possível interação ({a['gravidade']}): {' + '.join(a['envolvidos'])} — {a['efeito']}")
    if ctx["condicoes"]:
        pontos.append("Condições informadas: " + ", ".join(ctx["condicoes"]))
    if ctx["faixa_etaria"] in (FAIXAS_ETARIAS["crianca"], FAIXAS_ETARIAS["idoso"]):
        pontos.append(f"Faixa etária: {ctx['faixa_etaria']}")
    if ctx["alergias"]:
        pontos.append(f"Alergias: {ctx['alergias']}")
    for n in ctx["nao_reconhecidos"]:
        pontos.append(f"Medicamento não reconhecido pela base: {n} — conferir manualmente")
    perguntas = []
    if not ctx["medicamentos_em_uso"]:
        perguntas.append("Usa algum medicamento contínuo, inclusive fitoterápicos ou suplementos?")
    if ctx["produto_de_interesse"] and not ctx["faixa_etaria"]:
        perguntas.append("Para quem é o produto e qual a idade?")
    if not ctx["alergias"]:
        perguntas.append("Tem alergia a algum medicamento?")
    queixa = f"{ctx['tema']}. {ctx['descricao']}".strip()
    if ctx["produto_de_interesse"]:
        queixa += f" Produto de interesse: {ctx['produto_de_interesse']}."
    return {"queixa": queixa, "pontos_de_atencao": pontos, "perguntas_sugeridas": perguntas[:3]}


def gerar_resumo(conversa, cliente=None) -> tuple[str, dict]:
    ctx = contexto_clinico(conversa)
    cli = cliente or _cliente_claude()
    if cli is not None:
        try:
            resp = cli.messages.create(model=get_settings().modelo_claude, max_tokens=600, system=SYSTEM_RESUMO,
                                       messages=[{"role": "user", "content": json.dumps(ctx, ensure_ascii=False)}])
            bruto = _texto(resp)
            dados = json.loads(bruto[bruto.find("{"): bruto.rfind("}") + 1])
            if {"queixa", "pontos_de_atencao", "perguntas_sugeridas"} <= set(dados):
                return "claude", dados
            log.warning("resumo do Claude sem os campos esperados; usando o determinístico")
        except Exception as exc:
            log.warning("resumo pelo Claude falhou (%s); usando o determinístico", type(exc).__name__)
    return "modelo_deterministico", resumo_deterministico(ctx)


# ------------------------------------------------------------------ rascunhos
def rascunho_deterministico(ctx: dict) -> str:
    graves = [a for a in ctx["alertas_para_revisao"] if a["gravidade"] == "grave"]
    partes = ["Olá! Agradeço por explicar sua dúvida com detalhes."]
    if graves:
        a = graves[0]
        partes.append(f"Vi que você usa {a['envolvidos'][0]} e perguntou sobre {a['envolvidos'][1]}. "
                      "Essa combinação pede cuidado, então antes de qualquer indicação quero confirmar alguns pontos com você.")
        partes.append("Esse medicamento foi prescrito por um médico? Há quanto tempo você usa?")
    elif ctx["tema"] == TEMAS["uso"]:
        partes.append("Para orientar os horários com segurança, me conta quais outros medicamentos você toma e em que horários.")
    elif ctx["tema"] == TEMAS["efeitos"]:
        partes.append("Desde quando você percebeu esse efeito? Ele começou depois de iniciar algum medicamento novo?")
    elif ctx["tema"] == TEMAS["receita"]:
        partes.append("Posso te ajudar com isso. A receita está dentro da validade e no seu nome?")
    else:
        partes.append("Para indicar a melhor opção, me conta para quem é o produto e se usa algum medicamento contínuo.")
    if "Gestante" in ctx["condicoes"] or "Amamentando" in ctx["condicoes"]:
        partes.append("Como você está gestante ou amamentando, vou considerar isso com atenção na orientação.")
    return " ".join(partes)


def gerar_rascunho(conversa, cliente=None) -> tuple[str, str]:
    ctx = contexto_clinico(conversa)
    cli = cliente or _cliente_claude()
    if cli is not None:
        try:
            resp = cli.messages.create(model=get_settings().modelo_claude, max_tokens=400, system=SYSTEM_RASCUNHO,
                                       messages=[{"role": "user", "content": json.dumps(ctx, ensure_ascii=False)}])
            texto = _texto(resp)
            if texto:
                return "claude", texto
        except Exception as exc:
            log.warning("rascunho pelo Claude falhou (%s); usando o determinístico", type(exc).__name__)
    return "modelo_deterministico", rascunho_deterministico(ctx)
