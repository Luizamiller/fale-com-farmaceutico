"""Rotas do cliente (abrir conversa com triagem e consentimento, conversar) e do farmacêutico (fila e atendimento)."""
from __future__ import annotations

import hashlib
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy import case, select
from sqlalchemy.orm import Session

from ..ai.assist import gerar_rascunho, gerar_resumo
from ..audit import registrar
from ..clinical import interactions, triage
from ..config import get_settings
from ..db import get_db
from ..models import Consentimento, Conversa, Farmacia, Mensagem, Produto, Rascunho, Resumo, Triagem, Usuario, agora
from ..security import exigir
from .publico import TERMO_HASH
from .serial import conversa_api, conversa_resumo_api, iso

router = APIRouter(prefix="/api", tags=["conversas"])
cliente_only = exigir("cliente")
farma_only = exigir("farmaceutico")


def _ip(r: Request) -> str | None:
    return r.client.host if r.client else None


# =================================================================== cliente
class MedicamentoIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)


class AbrirIn(BaseModel):
    tema: str
    descricao: str = Field(min_length=3, max_length=2000)
    produto_id: int | None = None
    medicamentos: list[str] = Field(default_factory=list, max_length=20)
    alergias: str | None = Field(default=None, max_length=300)
    condicoes: list[str] = Field(default_factory=list)
    faixa_etaria: str | None = None
    sinais_alerta: list[str] = Field(default_factory=list)
    consentimento: bool
    versao_termo: str
    hash_termo: str


@router.post("/conversas", status_code=201)
def abrir(body: AbrirIn, request: Request, u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    cfg = get_settings()
    if not body.consentimento:
        raise HTTPException(422, "O atendimento precisa do seu consentimento para tratar dados de saúde.")
    if body.versao_termo != cfg.versao_termo or body.hash_termo != TERMO_HASH:
        raise HTTPException(409, "O termo de consentimento foi atualizado. Leia a versão atual para continuar.")
    if body.tema not in triage.TEMAS:
        raise HTTPException(422, "Tema inválido.")
    condicoes = [c for c in body.condicoes if c in triage.CONDICOES]
    sinais = [s for s in body.sinais_alerta if s in triage.SINAIS_ALERTA]
    faixa = body.faixa_etaria if body.faixa_etaria in triage.FAIXAS_ETARIAS else None
    produto = db.get(Produto, body.produto_id) if body.produto_id else None
    farmacia = db.scalar(select(Farmacia).limit(1))

    consent = Consentimento(usuario_id=u.id, finalidade="atendimento_farmaceutico", versao_termo=cfg.versao_termo,
                            texto_hash=TERMO_HASH)
    db.add(consent)
    db.flush()
    registrar(db, "consentimento_concedido", "consentimento", consent.id, ator=u,
              detalhes={"versao": cfg.versao_termo, "finalidade": "atendimento_farmaceutico"}, ip=_ip(request))

    meds = [m.strip() for m in body.medicamentos if m.strip()]
    checagem = interactions.checar(meds, condicoes, (produto.principio_ativo or produto.nome) if produto else None,
                                  texto=body.descricao)
    emergencia = triage.emergencia(sinais)
    c = Conversa(cliente_id=u.id, farmacia_id=farmacia.id, consentimento_id=consent.id, produto_id=produto.id if produto else None,
                 tema=body.tema, status="emergencia" if emergencia else "aguardando",
                 prioridade=triage.prioridade(sinais, condicoes, faixa, checagem["alertas"]))
    c.triagem = Triagem(descricao=body.descricao.strip(), medicamentos=meds, alergias=(body.alergias or "").strip() or None,
                        condicoes=condicoes, faixa_etaria=faixa, sinais_alerta=sinais, checagem=checagem, alertas_revisados={})
    texto_sistema = ("Você indicou um sinal de alerta. Se for uma emergência, ligue 192 (SAMU) agora. "
                     "Um farmacêutico também vai acompanhar esta conversa.") if emergencia else \
        "Recebemos sua triagem. Um farmacêutico vai responder por aqui. A orientação farmacêutica não substitui consulta médica."
    c.mensagens = [Mensagem(papel_autor="cliente", tipo="texto", conteudo=body.descricao.strip(), autor_id=u.id),
                   Mensagem(papel_autor="sistema", tipo="sistema", conteudo=texto_sistema)]
    db.add(c)
    db.flush()
    motor, conteudo = gerar_resumo(c)
    db.add(Resumo(conversa_id=c.id, motor=motor, conteudo=conteudo))
    registrar(db, "conversa_aberta", "conversa", c.id, ator=u,
              detalhes={"tema": c.tema, "prioridade": c.prioridade, "emergencia": emergencia, "resumo_motor": motor},
              ip=_ip(request))
    db.commit()
    return {"conversa": conversa_api(c, "cliente"), "emergencia": emergencia,
            "contatos_emergencia": triage.CONTATOS_EMERGENCIA if emergencia else []}


@router.get("/conversas")
def minhas(u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    rows = db.scalars(select(Conversa).where(Conversa.cliente_id == u.id).order_by(Conversa.id.desc())).all()
    return [conversa_resumo_api(c, "cliente") for c in rows]


def _do_cliente(db: Session, u: Usuario, cid: int) -> Conversa:
    c = db.get(Conversa, cid)
    if not c or c.cliente_id != u.id:
        raise HTTPException(404, "Conversa não encontrada.")
    return c


@router.get("/conversas/{cid}")
def ver_minha(cid: int, u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    return conversa_api(_do_cliente(db, u, cid), "cliente")


class TextoIn(BaseModel):
    conteudo: str = Field(min_length=1, max_length=2000)


@router.post("/conversas/{cid}/mensagens", status_code=201)
def cliente_envia(cid: int, body: TextoIn, u: Usuario = Depends(cliente_only), db: Session = Depends(get_db)):
    c = _do_cliente(db, u, cid)
    if c.status == "encerrada" or c.anonimizada_em:
        raise HTTPException(409, "Esta conversa foi encerrada. Abra uma nova se precisar.")
    db.add(Mensagem(conversa_id=c.id, autor_id=u.id, papel_autor="cliente", conteudo=body.conteudo.strip()))
    db.commit()
    db.refresh(c)
    return conversa_api(c, "cliente")


# =================================================================== farmacêutico
@router.get("/fila")
def fila(u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    ordem_status = case((Conversa.status == "emergencia", 0), else_=1)
    abertas = db.scalars(
        select(Conversa).where(Conversa.farmacia_id == u.farmacia_id, Conversa.anonimizada_em.is_(None),
                               Conversa.status.in_(["aguardando", "emergencia"]), Conversa.farmaceutico_id.is_(None))
        .order_by(ordem_status, Conversa.prioridade.desc(), Conversa.criado_em)).all()
    minhas = db.scalars(select(Conversa).where(Conversa.farmaceutico_id == u.id, Conversa.status.in_(["em_atendimento", "emergencia"]))
                        .order_by(Conversa.atribuido_em)).all()
    encerradas = db.scalars(select(Conversa).where(Conversa.farmaceutico_id == u.id, Conversa.status == "encerrada")
                            .order_by(Conversa.encerrado_em.desc()).limit(10)).all()
    return {"aguardando": [conversa_resumo_api(c, "farmaceutico") for c in abertas],
            "meus": [conversa_resumo_api(c, "farmaceutico") for c in minhas],
            "encerradas": [conversa_resumo_api(c, "farmaceutico") for c in encerradas]}


def _atendimento(db: Session, u: Usuario, cid: int, exigir_meu: bool = True) -> Conversa:
    c = db.get(Conversa, cid)
    if not c or c.farmacia_id != u.farmacia_id or c.anonimizada_em:
        raise HTTPException(404, "Atendimento não encontrado.")
    if exigir_meu and c.farmaceutico_id != u.id:
        raise HTTPException(403, "Assuma o atendimento antes de agir nele.")
    return c


def _visao_completa(db: Session, c: Conversa) -> dict:
    resumo = db.scalar(select(Resumo).where(Resumo.conversa_id == c.id).order_by(Resumo.id.desc()).limit(1))
    rascunhos = db.scalars(select(Rascunho).where(Rascunho.conversa_id == c.id, Rascunho.status == "pendente")
                           .order_by(Rascunho.id.desc())).all()
    return conversa_api(c, "farmaceutico", resumo, list(rascunhos))


@router.post("/fila/{cid}/assumir")
def assumir(cid: int, request: Request, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid, exigir_meu=False)
    if c.farmaceutico_id and c.farmaceutico_id != u.id:
        raise HTTPException(409, "Outro farmacêutico já assumiu este atendimento.")
    if c.status == "encerrada":
        raise HTTPException(409, "Atendimento encerrado.")
    c.farmaceutico_id = u.id
    c.atribuido_em = agora()
    if c.status == "aguardando":
        c.status = "em_atendimento"
    c.mensagens.append(Mensagem(papel_autor="sistema", tipo="sistema",
                                conteudo=f"{u.nome} (CRF-{u.crf_uf} {u.crf}) entrou na conversa."))
    registrar(db, "atendimento_assumido", "conversa", c.id, ator=u, ip=_ip(request))
    db.commit()
    return _visao_completa(db, c)


@router.get("/atendimentos/{cid}")
def ver_atendimento(cid: int, request: Request, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid, exigir_meu=False)
    if c.farmaceutico_id not in (None, u.id):
        raise HTTPException(403, "Este atendimento é de outro farmacêutico.")
    registrar(db, "dados_clinicos_visualizados", "conversa", c.id, ator=u, ip=_ip(request))
    db.commit()
    return _visao_completa(db, c)


def _primeira_resposta(c: Conversa) -> None:
    if not c.primeira_resposta_em:
        c.primeira_resposta_em = agora()


@router.post("/atendimentos/{cid}/mensagens", status_code=201)
def farma_envia(cid: int, body: TextoIn, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid)
    if c.status == "encerrada":
        raise HTTPException(409, "Atendimento encerrado.")
    _primeira_resposta(c)
    c.mensagens.append(Mensagem(autor_id=u.id, papel_autor="farmaceutico", conteudo=body.conteudo.strip(), origem="humano"))
    registrar(db, "mensagem_enviada", "conversa", c.id, ator=u, detalhes={"origem": "humano"})
    db.commit()
    return _visao_completa(db, c)


class ProdutoIn(BaseModel):
    produto_id: int
    observacao: str = Field(default="", max_length=500)


@router.post("/atendimentos/{cid}/produto", status_code=201)
def sugerir_produto(cid: int, body: ProdutoIn, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid)
    p = db.get(Produto, body.produto_id)
    if not p:
        raise HTTPException(404, "Produto não encontrado.")
    _primeira_resposta(c)
    c.mensagens.append(Mensagem(autor_id=u.id, papel_autor="farmaceutico", tipo="produto", produto_id=p.id,
                                conteudo=body.observacao.strip() or f"Sugestão: {p.nome}"))
    registrar(db, "produto_sugerido", "conversa", c.id, ator=u, detalhes={"produto_id": p.id, "exige_receita": p.exige_receita})
    db.commit()
    return _visao_completa(db, c)


@router.post("/atendimentos/{cid}/rascunhos", status_code=201)
def novo_rascunho(cid: int, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid)
    motor, texto = gerar_rascunho(c)
    for r in db.scalars(select(Rascunho).where(Rascunho.conversa_id == c.id, Rascunho.status == "pendente")):
        r.status = "descartado"  # só um rascunho pendente por vez
    db.add(Rascunho(conversa_id=c.id, motor=motor, conteudo=texto))
    registrar(db, "rascunho_gerado", "conversa", c.id, ator=u, detalhes={"motor": motor})
    db.commit()
    return _visao_completa(db, c)


class AprovarIn(BaseModel):
    conteudo: str | None = Field(default=None, max_length=2000)  # preenchido = farmacêutico editou


def _rascunho(db: Session, u: Usuario, rid: int) -> tuple[Rascunho, Conversa]:
    r = db.get(Rascunho, rid)
    if not r:
        raise HTTPException(404, "Rascunho não encontrado.")
    c = _atendimento(db, u, r.conversa_id)
    if r.status != "pendente":
        raise HTTPException(409, "Este rascunho já foi revisado.")
    return r, c


@router.post("/rascunhos/{rid}/aprovar", status_code=201)
def aprovar_rascunho(rid: int, body: AprovarIn, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    """Único caminho de um texto de IA até o paciente: um farmacêutico atribuído revisa e envia."""
    r, c = _rascunho(db, u, rid)
    if c.status == "encerrada":
        raise HTTPException(409, "Atendimento encerrado.")
    editado = body.conteudo is not None and body.conteudo.strip() != r.conteudo.strip()
    texto = body.conteudo.strip() if editado else r.conteudo
    if not texto:
        raise HTTPException(422, "A mensagem não pode ficar vazia.")
    r.status, r.revisado_por, r.revisado_em = ("editado" if editado else "aprovado"), u.id, agora()
    _primeira_resposta(c)
    c.mensagens.append(Mensagem(autor_id=u.id, papel_autor="farmaceutico", conteudo=texto,
                                origem="rascunho_editado" if editado else "rascunho_aprovado", rascunho_id=r.id))
    registrar(db, "rascunho_aprovado", "rascunho", r.id, ator=u, detalhes={"conversa_id": c.id, "editado": editado, "motor": r.motor})
    db.commit()
    return _visao_completa(db, c)


@router.post("/rascunhos/{rid}/descartar")
def descartar_rascunho(rid: int, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    r, c = _rascunho(db, u, rid)
    r.status, r.revisado_por, r.revisado_em = "descartado", u.id, agora()
    registrar(db, "rascunho_descartado", "rascunho", r.id, ator=u, detalhes={"conversa_id": c.id})
    db.commit()
    return _visao_completa(db, c)


@router.post("/atendimentos/{cid}/resumo")
def novo_resumo(cid: int, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid)
    motor, conteudo = gerar_resumo(c)
    db.add(Resumo(conversa_id=c.id, motor=motor, conteudo=conteudo))
    registrar(db, "resumo_gerado", "conversa", c.id, ator=u, detalhes={"motor": motor})
    db.commit()
    return _visao_completa(db, c)


class RevisarIn(BaseModel):
    chave: str


@router.post("/atendimentos/{cid}/alertas/revisar")
def revisar_alerta(cid: int, body: RevisarIn, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid)
    chaves = {a["chave"] for a in (c.triagem.checagem or {}).get("alertas", [])}
    if body.chave not in chaves:
        raise HTTPException(404, "Alerta não encontrado.")
    c.triagem.alertas_revisados = {**c.triagem.alertas_revisados, body.chave: {"por": u.nome, "em": iso(agora())}}
    gravidade = next(a["gravidade"] for a in c.triagem.checagem["alertas"] if a["chave"] == body.chave)
    # a trilha não guarda nomes de medicamentos: só um identificador opaco do alerta
    registrar(db, "alerta_revisado", "conversa", c.id, ator=u,
              detalhes={"alerta": hashlib.sha256(body.chave.encode()).hexdigest()[:12], "gravidade": gravidade})
    db.commit()
    return _visao_completa(db, c)


DESFECHOS = Literal["orientado", "encaminhado_medico", "produto_indicado", "emergencia_orientada", "sem_resposta_do_cliente"]


class EncerrarIn(BaseModel):
    desfecho: DESFECHOS


@router.post("/atendimentos/{cid}/encerrar")
def encerrar(cid: int, body: EncerrarIn, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    c = _atendimento(db, u, cid)
    if c.status == "encerrada":
        raise HTTPException(409, "Atendimento já encerrado.")
    pendentes = [a["chave"] for a in (c.triagem.checagem or {}).get("alertas", [])
                 if a["gravidade"] == "grave" and a["chave"] not in c.triagem.alertas_revisados]
    if pendentes:
        raise HTTPException(409, "Revise os alertas graves de interação antes de encerrar.")
    c.status, c.desfecho, c.encerrado_em = "encerrada", body.desfecho, agora()
    c.mensagens.append(Mensagem(papel_autor="sistema", tipo="sistema", conteudo="Atendimento encerrado pelo farmacêutico."))
    for r in db.scalars(select(Rascunho).where(Rascunho.conversa_id == c.id, Rascunho.status == "pendente")):
        r.status = "descartado"
    registrar(db, "atendimento_encerrado", "conversa", c.id, ator=u, detalhes={"desfecho": body.desfecho})
    db.commit()
    return _visao_completa(db, c)


class StatusIn(BaseModel):
    online: bool


@router.put("/farmaceutico/status")
def status_online(body: StatusIn, u: Usuario = Depends(farma_only), db: Session = Depends(get_db)):
    u.online = body.online
    registrar(db, "status_alterado", "usuario", u.id, ator=u, detalhes={"online": body.online})
    db.commit()
    return {"online": u.online}
