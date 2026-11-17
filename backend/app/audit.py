"""Auditoria encadeada por hash.

Cada registro guarda o hash do anterior; `verificar()` recalcula a cadeia inteira e aponta o
primeiro registro adulterado. Não impede um administrador de banco de apagar a tabela, mas torna
qualquer alteração silenciosa detectável — o que é o requisito de rastreabilidade aqui.
Os detalhes NUNCA incluem conteúdo clínico: só ids, ações e metadados.
"""
from __future__ import annotations

import hashlib
import json
from datetime import UTC

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Auditoria, agora

GENESIS = "0" * 64


def _selo(anterior: str, em: str, ator: int | None, papel: str, acao: str, recurso: str, rid: str | None, det: dict) -> str:
    corpo = json.dumps([anterior, em, ator, papel, acao, recurso, rid, det], sort_keys=True, ensure_ascii=False, default=str)
    return hashlib.sha256(corpo.encode()).hexdigest()


def _iso(dt) -> str:
    return (dt if dt.tzinfo else dt.replace(tzinfo=UTC)).isoformat()


def registrar(db: Session, acao: str, recurso: str, recurso_id=None, ator=None, detalhes: dict | None = None,
              ip: str | None = None) -> Auditoria:
    ultimo = db.scalar(select(Auditoria).order_by(Auditoria.id.desc()).limit(1).with_for_update())
    anterior = ultimo.hash if ultimo else GENESIS
    em = agora()
    papel = getattr(ator, "papel", "sistema")
    ator_id = getattr(ator, "id", None)
    rid = None if recurso_id is None else str(recurso_id)
    det = detalhes or {}
    reg = Auditoria(em=em, ator_id=ator_id, papel=papel, acao=acao, recurso=recurso, recurso_id=rid, detalhes=det, ip=ip,
                    hash_anterior=anterior, hash=_selo(anterior, _iso(em), ator_id, papel, acao, recurso, rid, det))
    db.add(reg)
    db.flush()
    return reg


def verificar(db: Session) -> dict:
    anterior = GENESIS
    total = 0
    for r in db.scalars(select(Auditoria).order_by(Auditoria.id)):
        total += 1
        esperado = _selo(anterior, _iso(r.em), r.ator_id, r.papel, r.acao, r.recurso, r.recurso_id, r.detalhes)
        if r.hash_anterior != anterior or r.hash != esperado:
            return {"integra": False, "registros": total, "primeiro_invalido": r.id}
        anterior = r.hash
    return {"integra": True, "registros": total, "primeiro_invalido": None}
