set -eu

compose() {
    docker compose -p fleetwatch -f examples/fleetwatch/compose.yaml "$@"
}

if ! compose exec -T db psql -U fleetwatch -d fleetwatch -tAc "SELECT 1 FROM pg_database WHERE datname = 'fleetwatch_test'" | grep -q 1; then
    compose exec -T db createdb -U fleetwatch fleetwatch_test
fi

compose exec -T api uv run --frozen ruff check .
compose exec -T api uv run --frozen ruff format --check .
compose exec -T api uv run --frozen mypy --strict fleetwatch tests migrations
compose exec -T -e DATABASE_URL=postgresql+psycopg://fleetwatch:fleetwatch@db:5432/fleetwatch_test api uv run --frozen alembic upgrade head
compose exec -T api uv run --frozen alembic check
compose exec -T api uv run --frozen python -m fleetwatch.seed
compose exec -T \
    -e TEST_DATABASE_URL=postgresql+psycopg://fleetwatch:fleetwatch@db:5432/fleetwatch_test \
    -e MIGRATION_TEST_DATABASE_URL=postgresql+psycopg://fleetwatch:fleetwatch@db:5432/fleetwatch_migration_test \
    -e TEST_OIDC_ISSUER=http://keycloak:8082/realms/fleetwatch \
    -e PERFORMANCE_DATABASE_URL=postgresql+psycopg://fleetwatch:fleetwatch@db:5432/fleetwatch \
    api uv run --frozen pytest -q -s "$@"
