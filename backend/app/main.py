import logging
from pathlib import Path

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .api import auth, conversas, privacidade, publico
from .config import get_settings
from .security import csrf

cfg = get_settings()
logging.basicConfig(level=cfg.log_level, format="%(asctime)s %(levelname)s %(name)s · %(message)s")
log = logging.getLogger("fcf")
if cfg.ambiente != "desenvolvimento" and cfg.jwt_secret.startswith("dev-"):
    raise RuntimeError("Defina JWT_SECRET para rodar fora do ambiente de desenvolvimento.")

app = FastAPI(title="Fale com o Farmacêutico", version="2.0.0", docs_url="/api/docs", openapi_url="/api/openapi.json",
              dependencies=[Depends(csrf)])
app.add_middleware(CORSMiddleware, allow_origins=cfg.cors_origins, allow_credentials=True,
                   allow_methods=["GET", "POST", "PUT", "DELETE"], allow_headers=["Content-Type", "X-Requested-With"])
for r in (publico.router, auth.router, conversas.router, privacidade.router):
    app.include_router(r)


@app.middleware("http")
async def cabecalhos_seguranca(request: Request, call_next):
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("Referrer-Policy", "same-origin")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    if request.url.path.startswith("/api/"):
        resp.headers.setdefault("Cache-Control", "no-store")  # respostas com dados de saúde não ficam em cache
    return resp


@app.exception_handler(Exception)
async def erro_inesperado(request: Request, exc: Exception):
    log.exception("erro em %s %s", request.method, request.url.path)  # sem corpo da requisição no log: pode conter dado de saúde
    return JSONResponse({"detail": "Algo deu errado do nosso lado. Tente de novo."}, status_code=500)


if cfg.ambiente == "desenvolvimento":
    from .seed import CONTAS_DEMO

    @app.get("/api/demo/contas", tags=["demo"])
    def contas_demo():
        """Só em desenvolvimento: contas fictícias para explorar os três perfis."""
        return [{k: c[k] for k in ("papel", "nome", "email", "senha")} for c in CONTAS_DEMO]


DIST = Path(__file__).resolve().parents[2] / "web" / "dist"
if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{caminho:path}", include_in_schema=False)
    def spa(caminho: str):
        alvo = DIST / caminho
        return FileResponse(alvo if alvo.is_file() else DIST / "index.html")
