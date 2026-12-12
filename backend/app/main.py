import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.routes import (
    assignments,
    auth,
    ministries,
    ministry_teams,
    program_parts,
    schedule,
    services,
    users,
    volunteers,
)
from app.core.config import settings
from app.core.init_db import init_db

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    # Banco nasce sozinho: tabelas (idempotente) + seed limpo.
    init_db()
    yield


app = FastAPI(
    title="Escala Viva — Escalas de Voluntários",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS fechado: em produção o frontend vem da mesma origem e nem precisa
# de CORS; a lista configurável cobre o dev local (Vite em outra porta).
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(ministries.router)
app.include_router(ministry_teams.router)
app.include_router(volunteers.router)
app.include_router(services.router)
app.include_router(assignments.router)
app.include_router(program_parts.router)
app.include_router(schedule.router)


@app.get("/api/health", tags=["health"])
def health():
    return {"status": "ok"}


def _frontend_dist() -> Path | None:
    """Localiza o build do frontend (produção). None no dev local."""
    candidates = []
    env_dir = os.getenv("FRONTEND_DIST")
    if env_dir:
        candidates.append(Path(env_dir))
    candidates += [
        Path("/app/frontend_dist"),  # imagem Docker da raiz
        Path(__file__).resolve().parents[2] / "frontend" / "dist",
        Path.cwd() / "frontend" / "dist",
    ]
    for candidate in candidates:
        if (candidate / "index.html").is_file():
            return candidate
    return None


_DIST = _frontend_dist()
if _DIST is not None:
    assets = _DIST / "assets"
    if assets.is_dir():
        app.mount("/assets", StaticFiles(directory=assets), name="assets")
    logger.info("Servindo frontend de %s", _DIST)
else:
    logger.info("Build do frontend não encontrado; servindo só a API (dev).")


@app.get("/{full_path:path}", include_in_schema=False)
def spa_fallback(full_path: str, request: Request):
    """Entrega o SPA nas rotas do React, sem engolir a API."""
    if full_path == "api" or full_path.startswith("api/"):
        return JSONResponse(status_code=404, content={"detail": "Rota não encontrada."})
    if _DIST is None:
        return JSONResponse(
            status_code=404,
            content={"detail": "Frontend não compilado neste ambiente."},
        )
    # Arquivos soltos do build (favicon etc.), sem sair da pasta dist.
    candidate = (_DIST / full_path).resolve()
    if full_path and candidate.is_file() and _DIST.resolve() in candidate.parents:
        return FileResponse(candidate)
    return FileResponse(
        _DIST / "index.html",
        headers={"Cache-Control": "no-cache"},
    )
