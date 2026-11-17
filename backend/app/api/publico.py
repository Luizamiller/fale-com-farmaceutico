import hashlib
from pathlib import Path

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..clinical.interactions import reconhecer
from ..clinical.triage import CONDICOES, CONTATOS_EMERGENCIA, FAIXAS_ETARIAS, SINAIS_ALERTA, TEMAS
from ..config import get_settings
from ..db import get_db
from ..models import Conversa, Farmacia, Produto, Usuario
from .serial import produto_api

router = APIRouter(prefix="/api", tags=["público"])
TERMO = (Path(__file__).resolve().parents[2] / "data" / "termo_consentimento.md").read_text(encoding="utf-8")
TERMO_HASH = hashlib.sha256(TERMO.encode()).hexdigest()


@router.get("/health")
def health():
    return {"status": "ok", "ia": "claude" if get_settings().anthropic_api_key else "modelo_deterministico"}


@router.get("/farmacia")
def farmacia(db: Session = Depends(get_db)):
    f = db.scalar(select(Farmacia).limit(1))
    online = db.scalars(select(Usuario).where(Usuario.papel == "farmaceutico", Usuario.online, Usuario.ativo)).all()
    na_fila = db.scalar(select(func.count()).select_from(Conversa).where(Conversa.status == "aguardando")) or 0
    return {
        "nome": f.nome, "endereco": f.endereco, "responsavel_tecnico": f.responsavel_tecnico,
        "farmaceuticos_online": [{"nome": u.nome, "crf": u.crf, "crf_uf": u.crf_uf} for u in online],
        "na_fila": na_fila,
        "espera_estimada_min": (na_fila * 4 // max(1, len(online))) + 2 if online else None,
    }


@router.get("/produtos")
def produtos(db: Session = Depends(get_db)):
    return [produto_api(p) for p in db.scalars(select(Produto).order_by(Produto.categoria, Produto.nome))]


@router.get("/triagem/opcoes")
def opcoes():
    return {
        "temas": [{"id": k, "rotulo": v} for k, v in TEMAS.items()],
        "condicoes": [{"id": k, "rotulo": v} for k, v in CONDICOES.items()],
        "faixas_etarias": [{"id": k, "rotulo": v} for k, v in FAIXAS_ETARIAS.items()],
        "sinais_alerta": [{"id": k, "rotulo": v} for k, v in SINAIS_ALERTA.items()],
        "contatos_emergencia": CONTATOS_EMERGENCIA,
    }


@router.get("/termo")
def termo():
    return {"versao": get_settings().versao_termo, "texto": TERMO, "hash": TERMO_HASH}


class ReconhecerIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)


@router.post("/medicamentos/reconhecer")
def reconhecer_medicamento(body: ReconhecerIn):
    """Só diz se o nome foi reconhecido (para o chip na triagem). Alertas de interação não vão para o cliente."""
    m = reconhecer(body.nome)
    return {"informado": m.informado, "reconhecido": m.principio_ativo is not None, "principio_ativo": m.principio_ativo}
