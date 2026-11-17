"""Checagem de interações — BASE DE DEMONSTRAÇÃO, não validada clinicamente.

Normaliza nomes informados pelo paciente (comerciais ou genéricos) para o princípio ativo,
expande classes (AINE, IECA/BRA…) e cruza pares e condições. O resultado é um *sinal para
revisão do farmacêutico*, nunca uma decisão: a interface do cliente não exibe estes alertas.
"""
from __future__ import annotations

import json
import re
import unicodedata
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path

KB_PATH = Path(__file__).resolve().parents[2] / "data" / "interacoes.json"
ORDEM = {"grave": 0, "moderada": 1, "leve": 2}


def norm(txt: str) -> str:
    txt = unicodedata.normalize("NFKD", txt.lower().strip())
    txt = "".join(c for c in txt if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", txt)).strip()


@lru_cache
def base() -> dict:
    return json.loads(KB_PATH.read_text(encoding="utf-8"))


@lru_cache
def _ativos_conhecidos() -> set[str]:
    kb = base()
    nomes = set(kb["sinonimos"].values())
    for membros in kb["classes"].values():
        nomes |= set(membros)
    for p in kb["pares"]:
        nomes |= {x for x in (p["a"], p["b"]) if not x.startswith("@")}
    return {norm(n) for n in nomes}


@dataclass
class Medicamento:
    informado: str
    principio_ativo: str | None  # None = não reconhecido: revisar manualmente
    classes: list[str]
    origem: str = "informado"  # informado | produto | descricao


def reconhecer(nome: str) -> Medicamento:
    kb = base()
    n = norm(nome)
    sinonimos = {norm(k): norm(v) for k, v in kb["sinonimos"].items()}
    ativo = None
    if n in sinonimos:
        ativo = sinonimos[n]
    elif n in _ativos_conhecidos():
        ativo = n
    else:  # "losartana 50 mg", "Puran T4 75mcg": procura o termo conhecido mais longo contido no texto
        candidatos = sorted(set(sinonimos) | _ativos_conhecidos(), key=len, reverse=True)
        for c in candidatos:
            if re.search(rf"\b{re.escape(c)}\b", n):
                ativo = sinonimos.get(c, c)
                break
    classes = [k for k, membros in kb["classes"].items() if ativo and ativo in {norm(m) for m in membros}]
    return Medicamento(nome.strip(), ativo, classes)


def _casa(alvo: str, med: Medicamento) -> bool:
    if med.principio_ativo is None:
        return False
    return alvo[1:] in med.classes if alvo.startswith("@") else norm(alvo) == med.principio_ativo


@dataclass
class Alerta:
    tipo: str  # par | condicao
    gravidade: str
    envolvidos: list[str]
    efeito: str
    conduta: str
    fonte: str = "Base de demonstração (não validada clinicamente)"

    @property
    def chave(self) -> str:
        return f"{self.tipo}:" + "+".join(sorted(self.envolvidos))


def mencionados(texto: str) -> list[str]:
    """Medicamentos citados na descrição livre ("posso tomar ibuprofeno?"), para entrar na checagem."""
    kb = base()
    n = norm(texto)
    termos = sorted({norm(k) for k in kb["sinonimos"]} | _ativos_conhecidos(), key=len, reverse=True)
    achados = []
    for t in termos:
        padrao = r"\b" + re.escape(t) + r"\b"
        if len(t) > 3 and re.search(padrao, n):
            achados.append(t)
            n = re.sub(padrao, " ", n)
    return achados


def checar(medicamentos: list[str], condicoes: list[str] | None = None, produto: str | None = None,
           texto: str | None = None) -> dict:
    """Cruza medicamentos em uso, produto de interesse e os citados na descrição, entre si e com as condições."""
    kb = base()
    meds = [reconhecer(m) for m in medicamentos if m.strip()]
    if produto:
        mp = reconhecer(produto)
        mp.origem = "produto"
        meds.append(mp)
    if texto:
        ja = {m.principio_ativo for m in meds}
        for t in mencionados(texto):
            m = reconhecer(t)
            if m.principio_ativo not in ja:
                m.origem = "descricao"
                meds.append(m)
                ja.add(m.principio_ativo)
    alertas: dict[str, Alerta] = {}
    for i, m1 in enumerate(meds):
        for m2 in meds[i + 1:]:
            if m1.principio_ativo and m1.principio_ativo == m2.principio_ativo:
                a = Alerta("duplicidade", "moderada", [m1.informado, m2.informado],
                           "Mesmo princípio ativo informado duas vezes (possível duplicidade terapêutica).",
                           "Confirmar com o paciente se são o mesmo medicamento.")
                alertas.setdefault(a.chave, a)
                continue
            for p in kb["pares"]:
                if (_casa(p["a"], m1) and _casa(p["b"], m2)) or (_casa(p["a"], m2) and _casa(p["b"], m1)):
                    a = Alerta("par", p["gravidade"], [m1.informado, m2.informado], p["efeito"], p["conduta"])
                    alertas.setdefault(a.chave, a)
    for c in condicoes or []:
        for regra in kb["condicoes"]:
            if regra["condicao"] != c:
                continue
            for m in meds:
                if _casa(regra["alvo"], m):
                    a = Alerta("condicao", regra["gravidade"], [m.informado, c.replace("_", " ")], regra["efeito"], regra["conduta"])
                    alertas.setdefault(a.chave, a)
    lista = sorted(alertas.values(), key=lambda a: ORDEM.get(a.gravidade, 9))
    return {
        "versao_base": kb["versao"],
        "aviso": kb["_aviso"],
        "medicamentos": [asdict(m) for m in meds],
        "nao_reconhecidos": [m.informado for m in meds if m.principio_ativo is None],
        "alertas": [asdict(a) | {"chave": a.chave} for a in lista],
    }
