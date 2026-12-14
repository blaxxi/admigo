#!/usr/bin/env sh
set -eu

compose_file="$(dirname "$0")/../compose.yaml"
test_database=lumen_test

compose() {
    docker compose -f "$compose_file" "$@"
}

if ! compose exec -T db psql -U lumen -d lumen -tAc "SELECT 1 FROM pg_database WHERE datname = '$test_database'" | grep -q 1; then
    compose exec -T db createdb -U lumen "$test_database"
fi

compose exec -T -e DB_CONNECTION=pgsql -e DB_DATABASE="$test_database" app vendor/bin/phpunit "$@"

compose up -d --force-recreate --wait app worker

base_url="http://localhost:${LUMEN_PORT:-8080}/storage"
missing=0
for path in $(compose exec -T db psql -U lumen -d lumen -tAc "SELECT image_path FROM products WHERE image_path IS NOT NULL UNION SELECT path FROM product_images"); do
    status="$(curl -s -o /dev/null -w '%{http_code}' "$base_url/$path")"
    if [ "$status" != "200" ]; then
        echo "Product image $path answered $status after the app was recreated." >&2
        missing=$((missing + 1))
    fi
done
if [ "$missing" -gt 0 ]; then
    exit 1
fi
