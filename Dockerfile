# Serviço único de produção: builda o frontend e roda o backend
# servindo a tela (SPA) e a API no mesmo endereço/porta.
# Usado pelo Render; o dev local continua no docker-compose.yml.

# ---- Etapa 1: build do frontend ----
FROM node:20-alpine AS frontend-build
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# Sem VITE_API_URL: a API é chamada na mesma origem (relativa).
RUN npm run build

# ---- Etapa 2: backend + frontend compilado ----
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    FRONTEND_DIST=/app/frontend_dist \
    PORT=8000
WORKDIR /app
COPY backend/requirements.txt ./
RUN pip install --upgrade pip && pip install -r requirements.txt
COPY backend/ ./
COPY --from=frontend-build /build/dist ./frontend_dist
EXPOSE 8000
# O Render injeta PORT; localmente cai no padrão 8000.
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
