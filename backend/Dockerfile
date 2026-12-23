FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_DEFAULT_TIMEOUT=120 PIP_RETRIES=10
WORKDIR /app
COPY requirements.txt .
# waits longer and retries if a download drops (slow or unsteady internet)
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
RUN useradd -m eschool && chown eschool /app
COPY --chown=eschool . .
# files sent in messages (kept in the uploads volume, see docker-compose.yml)
RUN mkdir -p /app/app/legacy/uploads && chown -R eschool /app/app/legacy/uploads
USER eschool
EXPOSE 8000
# runs database migrations, then starts the API
CMD ["sh", "-c", "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port 8000 --proxy-headers"]
