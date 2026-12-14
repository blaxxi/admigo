#!/usr/bin/env sh
set -eu

cd "$(dirname "$0")/.."

database="$(mktemp)"
spec="$(mktemp)"
trap 'rm -f "$database" "$spec"' EXIT

export APP_NAME="Lumen Store"
export APP_ENV=local
export APP_URL=http://localhost:8080
export DB_CONNECTION=sqlite
export DB_DATABASE="$database"
export CACHE_STORE=array
export SESSION_COOKIE=lumen_session

php artisan migrate --force --no-interaction > /dev/null
php artisan scramble:export --path="$spec" > /dev/null
cat "$spec"
