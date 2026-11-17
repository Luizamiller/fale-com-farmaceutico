"""Autenticação (JWT em cookie httpOnly), senhas com Argon2, RBAC e proteção CSRF."""
from __future__ import annotations

import time
from collections import defaultdict, deque
from datetime import UTC, datetime, timedelta

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from .config import get_settings
from .db import get_db
from .models import Usuario

COOKIE = "fcf_sessao"
_ph = PasswordHasher()


def hash_senha(s: str) -> str:
    return _ph.hash(s)


def conferir_senha(h: str, s: str) -> bool:
    try:
        return _ph.verify(h, s)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def emitir_token(u: Usuario) -> str:
    cfg = get_settings()
    agora = datetime.now(UTC)
    return jwt.encode({"sub": str(u.id), "papel": u.papel, "iat": agora, "exp": agora + timedelta(minutes=cfg.jwt_minutos)},
                      cfg.jwt_secret, algorithm="HS256")


def usuario_atual(request: Request, db: Session = Depends(get_db)) -> Usuario:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Entre na sua conta para continuar.")
    try:
        dados = jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Sua sessão expirou. Entre de novo.")
    u = db.get(Usuario, int(dados["sub"]))
    if not u or not u.ativo or u.anonimizado_em:
        raise HTTPException(401, "Conta indisponível.")
    return u


def exigir(*papeis: str):
    """RBAC: libera a rota só para os papéis indicados."""
    def dep(u: Usuario = Depends(usuario_atual)) -> Usuario:
        if u.papel not in papeis:
            raise HTTPException(403, "Seu perfil não tem acesso a este recurso.")
        return u
    return dep


async def csrf(request: Request):
    """Requisições que alteram estado precisam do cabeçalho X-Requested-With (bloqueia formulários de outros sites).
    Junto com SameSite=Strict no cookie, cobre CSRF sem token de formulário."""
    if request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.headers.get("x-requested-with") != "fcf-web":
        raise HTTPException(403, "Requisição recusada.")


class LimiteTentativas:
    """Limite simples em memória para login (por e-mail + IP). Em produção, usar Redis ou o API gateway."""

    def __init__(self, maximo: int = 5, janela_s: int = 300):
        self.maximo, self.janela = maximo, janela_s
        self._t: dict[str, deque] = defaultdict(deque)

    def checar(self, chave: str) -> None:
        agora = time.monotonic()
        fila = self._t[chave]
        while fila and agora - fila[0] > self.janela:
            fila.popleft()
        if len(fila) >= self.maximo:
            raise HTTPException(429, "Muitas tentativas. Aguarde alguns minutos.")
        fila.append(agora)

    def limpar(self, chave: str) -> None:
        self._t.pop(chave, None)


limite_login = LimiteTentativas()
