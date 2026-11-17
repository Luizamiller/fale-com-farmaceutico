from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..audit import registrar
from ..config import get_settings
from ..db import get_db
from ..models import Usuario
from ..security import COOKIE, conferir_senha, emitir_token, hash_senha, limite_login, usuario_atual
from .serial import usuario_api

router = APIRouter(prefix="/api/auth", tags=["auth"])


class EntrarIn(BaseModel):
    email: str = Field(min_length=3, max_length=160)
    senha: str = Field(min_length=1, max_length=200)


class CadastroIn(BaseModel):
    nome: str = Field(min_length=2, max_length=120)
    email: str = Field(min_length=5, max_length=160, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    senha: str = Field(min_length=10, max_length=200)


def _cookie(resp: Response, u: Usuario) -> None:
    cfg = get_settings()
    resp.set_cookie(COOKIE, emitir_token(u), httponly=True, samesite="strict", secure=cfg.cookie_seguro,
                    max_age=cfg.jwt_minutos * 60, path="/")


@router.post("/entrar")
def entrar(body: EntrarIn, request: Request, response: Response, db: Session = Depends(get_db)):
    chave = f"{body.email.lower()}|{request.client.host if request.client else ''}"
    limite_login.checar(chave)
    u = db.scalar(select(Usuario).where(Usuario.email == body.email.lower().strip()))
    if not u or not u.ativo or u.anonimizado_em or not conferir_senha(u.senha_hash, body.senha):
        registrar(db, "login_falhou", "usuario", detalhes={"motivo": "credenciais"}, ip=request.client.host if request.client else None)
        db.commit()
        raise HTTPException(401, "E-mail ou senha incorretos.")
    limite_login.limpar(chave)
    _cookie(response, u)
    if u.papel == "farmaceutico":
        u.online = True
    registrar(db, "login", "usuario", u.id, ator=u, ip=request.client.host if request.client else None)
    db.commit()
    return usuario_api(u)


@router.post("/cadastro", status_code=201)
def cadastro(body: CadastroIn, response: Response, db: Session = Depends(get_db)):
    email = body.email.lower().strip()
    if db.scalar(select(Usuario).where(Usuario.email == email)):
        raise HTTPException(409, "Já existe uma conta com este e-mail.")
    u = Usuario(email=email, nome=body.nome.strip(), papel="cliente", senha_hash=hash_senha(body.senha))
    db.add(u)
    db.flush()
    registrar(db, "cadastro", "usuario", u.id, ator=u)
    db.commit()
    _cookie(response, u)
    return usuario_api(u)


@router.post("/sair")
def sair(response: Response, u: Usuario = Depends(usuario_atual), db: Session = Depends(get_db)):
    if u.papel == "farmaceutico":
        u.online = False
    registrar(db, "logout", "usuario", u.id, ator=u)
    db.commit()
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/eu")
def eu(u: Usuario = Depends(usuario_atual)):
    return usuario_api(u)
