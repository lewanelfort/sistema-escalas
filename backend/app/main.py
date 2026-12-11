from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import (
    assignments,
    auth,
    ministries,
    ministry_teams,
    schedule,
    services,
    users,
    volunteers,
)
from app.core.config import settings

app = FastAPI(title="Sistema de Gestão e Escalas de Voluntários", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(ministries.router)
app.include_router(ministry_teams.router)
app.include_router(volunteers.router)
app.include_router(services.router)
app.include_router(assignments.router)
app.include_router(schedule.router)


@app.get("/api/health", tags=["health"])
def health():
    return {"status": "ok"}
