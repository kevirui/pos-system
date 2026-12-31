# ==============================================================================
# Stage 1: Compilar Frontend (React + TypeScript + Vite + Tailwind)
# ==============================================================================
FROM node:22-alpine AS frontend-builder

WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ==============================================================================
# Stage 2: Runtime liviano Python (FastAPI + Uvicorn + Frontend estático)
# ==============================================================================
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    POS_HOST=0.0.0.0 \
    POS_PORT=8000 \
    POS_DB_PATH=/app/backend/data/pos.db

WORKDIR /app/backend

COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY backend/app ./app
COPY backend/certs ./.certs_placeholder
RUN mkdir -p /app/backend/data /app/backend/certs && rm -rf ./.certs_placeholder

# Copiar el bundle estático compilado desde Stage 1
COPY --from=frontend-builder /app/frontend/dist /app/frontend/dist

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1"]
