FROM python:3.13-slim
COPY --from=ghcr.io/astral-sh/uv:0.11.6 /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen
COPY . .
EXPOSE 8070
CMD ["sh", "-c", "uv run --frozen alembic upgrade head && uv run --frozen uvicorn fleetwatch.app:app --host 0.0.0.0 --port 8070"]
