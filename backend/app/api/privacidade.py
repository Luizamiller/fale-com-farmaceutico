"""Direitos do titular (LGPD, art. 18), retenção e área do encarregado de dados."""
from __future__ import annotations

from collections import Counter
from datetime import UTC, datetime, timedelta
from statistics import median

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..audit import registrar, verificar
from ..clinical.triage import TEMAS
from ..config import get_settings
from ..db import get_db
from ..models import Auditoria, Consentimento, Conversa, Mensagem, Rascunho, Resumo, Usuario, agora
from ..security import COOKIE, exigir
from .serial import conversa_api, iso

router = APIRouter(prefix="/api", tags=["privacidade"])
cliente_only = exigir("cliente")
encarregado_only = exigir("encarregado")


def anonimizar_conversa(db: Session, c: Conversa, motivo: str) -> None:
    """Remove o conteúdo clínico; mantém metadados (tema, datas, desfecho) para métricas e a trilha de auditoria."""
    if c.anonimizada_em:
        return
    t = c.triagem
    if t:
        t.descricao, t.medicamentos, t.alergias, t.condicoes = "[removido]", [], None, []
        t.faixa_etaria, t.sinais_alerta, t.checagem, t.alertas_revisados = None, [], {}, {}
    for m in c.mensagens:
        m.conteudo = "[removido]"
    for r in db.scalars(select(Resumo).where(Resumo.conversa_id == c.id)):
        db.delete(r)
    for r in db.scalars(select(Rascunho).where(Rascunho.conversa_id == c.id)):
        r.conteudo = "[removido]"
    if c.status != "encerrada":
        c.status, c.desfecho, c.encerrado_em = "encerrada", motivo, agora()
    c.anonimizada_em = agora()


# ------------------------------------------------------------------ titular
@router.get("/privacidade")
def painel(u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    consents = db.scalars(select(Consentimento).where(Consentimento.usuario_id == u.id).order_by(Consentimento.id.desc())).all()
    total = db.scalar(select(func.count()).select_from(Conversa).where(Conversa.cliente_id == u.id)) or 0
    return {
        "titular": {"nome": u.nome, "email": u.email, "desde": iso(u.criado_em)},
        "conversas": total,
        "retencao_dias": get_settings().retencao_dias,
        "consentimentos": [{"id": c.id, "finalidade": c.finalidade, "versao_termo": c.versao_termo,
                            "concedido_em": iso(c.concedido_em), "revogado_em": iso(c.revogado_em)} for c in consents],
    }


@router.post("/privacidade/consentimentos/{cid}/revogar")
def revogar(cid: int, request: Request, u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    c = db.get(Consentimento, cid)
    if not c or c.usuario_id != u.id:
        raise HTTPException(404, "Consentimento não encontrado.")
    if c.revogado_em:
        raise HTTPException(409, "Este consentimento já foi revogado.")
    c.revogado_em = agora()
    afetadas = db.scalars(select(Conversa).where(Conversa.consentimento_id == c.id)).all()
    for conv in afetadas:
        anonimizar_conversa(db, conv, "consentimento_revogado")
    registrar(db, "consentimento_revogado", "consentimento", c.id, ator=u,
              detalhes={"conversas_anonimizadas": [x.id for x in afetadas]}, ip=request.client.host if request.client else None)
    db.commit()
    return painel(u, db)


@router.get("/privacidade/exportar")
def exportar(u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    """Portabilidade (art. 18, V): tudo o que está associado ao titular, em JSON."""
    convs = db.scalars(select(Conversa).where(Conversa.cliente_id == u.id).order_by(Conversa.id)).all()
    consents = db.scalars(select(Consentimento).where(Consentimento.usuario_id == u.id)).all()
    registrar(db, "dados_exportados", "usuario", u.id, ator=u)
    db.commit()
    dados = {
        "gerado_em": iso(agora()),
        "titular": {"nome": u.nome, "email": u.email, "criado_em": iso(u.criado_em)},
        "consentimentos": [{"finalidade": c.finalidade, "versao_termo": c.versao_termo, "concedido_em": iso(c.concedido_em),
                            "revogado_em": iso(c.revogado_em)} for c in consents],
        "conversas": [conversa_api(c, "cliente") for c in convs],
    }
    return JSONResponse(dados, headers={"Content-Disposition": 'attachment; filename="meus-dados.json"'})


@router.post("/privacidade/excluir")
def excluir_conta(request: Request, u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    """Eliminação (art. 18, VI): anonimiza conversas e a conta. A trilha de auditoria permanece, sem conteúdo clínico."""
    for c in db.scalars(select(Conversa).where(Conversa.cliente_id == u.id)):
        anonimizar_conversa(db, c, "titular_excluiu_conta")
    for c in db.scalars(select(Consentimento).where(Consentimento.usuario_id == u.id, Consentimento.revogado_em.is_(None))):
        c.revogado_em = agora()
    registrar(db, "conta_excluida", "usuario", u.id, ator=u, ip=request.client.host if request.client else None)
    u.nome, u.email, u.senha_hash = "Titular removido", f"removido-{u.id}@anonimo.invalid", "!"
    u.ativo, u.anonimizado_em = False, agora()
    db.commit()
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(COOKIE, path="/")
    return resp


# ------------------------------------------------------------------ encarregado
@router.get("/admin/auditoria")
def auditoria(acao: str | None = None, pagina: int = Query(1, ge=1), por_pagina: int = Query(50, le=200),
              u: Usuario = Depends(encarregado_only), db: Session = Depends(get_db)):
    q = select(Auditoria)
    if acao:
        q = q.where(Auditoria.acao == acao)
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    rows = db.scalars(q.order_by(Auditoria.id.desc()).offset((pagina - 1) * por_pagina).limit(por_pagina)).all()
    nomes = {x.id: x.nome for x in db.scalars(select(Usuario).where(Usuario.id.in_({r.ator_id for r in rows if r.ator_id})))}
    acoes = sorted(db.scalars(select(Auditoria.acao).distinct()))
    return {
        "total": total, "pagina": pagina, "por_pagina": por_pagina, "acoes": acoes,
        "registros": [{"id": r.id, "em": iso(r.em), "ator": nomes.get(r.ator_id, "sistema" if not r.ator_id else f"#{r.ator_id}"),
                       "papel": r.papel, "acao": r.acao, "recurso": r.recurso, "recurso_id": r.recurso_id,
                       "detalhes": r.detalhes, "hash": r.hash[:12]} for r in rows],
    }


@router.get("/admin/auditoria/verificar")
def verificar_cadeia(u: Usuario = Depends(encarregado_only), db: Session = Depends(get_db)):
    return verificar(db)


@router.get("/admin/metricas")
def metricas(u: Usuario = Depends(encarregado_only), db: Session = Depends(get_db)):
    convs = db.scalars(select(Conversa)).all()

    def mins(a, b):
        a = a if a.tzinfo else a.replace(tzinfo=UTC)
        b = b if b.tzinfo else b.replace(tzinfo=UTC)
        return (b - a).total_seconds() / 60

    primeiras = [mins(c.criado_em, c.primeira_resposta_em) for c in convs if c.primeira_resposta_em]
    rasc = Counter(db.scalars(select(Rascunho.status)))
    revisados = rasc["aprovado"] + rasc["editado"] + rasc["descartado"]
    origem = Counter(db.scalars(select(Mensagem.origem).where(Mensagem.papel_autor == "farmaceutico")))
    return {
        "conversas": len(convs),
        "por_status": dict(Counter(c.status for c in convs)),
        "por_tema": [{"tema": TEMAS.get(t, t), "n": n} for t, n in Counter(c.tema for c in convs).most_common()],
        "por_desfecho": dict(Counter(c.desfecho for c in convs if c.desfecho)),
        "emergencias": sum(1 for c in convs if c.prioridade == 3),
        "mediana_primeira_resposta_min": round(median(primeiras), 1) if primeiras else None,
        "rascunhos": {"gerados": sum(rasc.values()), "aprovados_sem_edicao": rasc["aprovado"], "editados": rasc["editado"],
                      "descartados": rasc["descartado"],
                      "taxa_aprovacao_sem_edicao": round(rasc["aprovado"] / revisados, 3) if revisados else None},
        "mensagens_farmaceutico_por_origem": dict(origem),
        "anonimizadas": sum(1 for c in convs if c.anonimizada_em),
    }


@router.post("/admin/retencao/executar")
def executar_retencao(u: Usuario = Depends(encarregado_only), db: Session = Depends(get_db)):
    limite = datetime.now(UTC) - timedelta(days=get_settings().retencao_dias)
    alvo = [c for c in db.scalars(select(Conversa).where(Conversa.status == "encerrada", Conversa.anonimizada_em.is_(None)))
            if c.encerrado_em and (c.encerrado_em if c.encerrado_em.tzinfo else c.encerrado_em.replace(tzinfo=UTC)) < limite]
    for c in alvo:
        anonimizar_conversa(db, c, c.desfecho or "retencao")
    registrar(db, "retencao_executada", "sistema", ator=u, detalhes={"anonimizadas": len(alvo), "limite": iso(limite)})
    db.commit()
    return {"anonimizadas": len(alvo)}
