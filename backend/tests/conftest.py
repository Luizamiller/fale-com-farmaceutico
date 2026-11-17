import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp()) / "teste.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp.as_posix()}"
os.environ["ANTHROPIC_API_KEY"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import semear  # noqa: E402

Base.metadata.create_all(engine)
with SessionLocal() as _db:
    semear(_db)

H = {"X-Requested-With": "fcf-web"}


def entrar(c: TestClient, email: str, senha: str):
    r = c.post("/api/auth/entrar", json={"email": email, "senha": senha}, headers=H)
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture
def cliente():
    with TestClient(app, headers=H) as c:
        entrar(c, "cliente@demo.bemviver.app", "cliente-demo-2026")
        yield c


@pytest.fixture
def farma():
    with TestClient(app, headers=H) as c:
        entrar(c, "helena@demo.bemviver.app", "farma-demo-2026")
        yield c


@pytest.fixture
def farma2():
    with TestClient(app, headers=H) as c:
        entrar(c, "rafael@demo.bemviver.app", "farma-demo-2026")
        yield c


@pytest.fixture
def dpo():
    with TestClient(app, headers=H) as c:
        entrar(c, "dpo@demo.bemviver.app", "dpo-demo-2026")
        yield c


@pytest.fixture
def anonimo():
    with TestClient(app) as c:
        yield c
