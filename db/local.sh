#!/usr/bin/env bash
# Starts the Postgres 18 that pnpm dev and the Worker's tests use, with podman,
# and leaves it running. It keeps its data when it stops. This removes both:
#   podman rm -f -v aceface-postgres
set -euo pipefail
cd "$(dirname "$0")"

local_setting() {
  node -p "require('./local.ts').$1"
}
CONTAINER=$(local_setting LOCAL_CONTAINER)
PORT=$(local_setting LOCAL_PORT)
PASSWORD=$(local_setting LOCAL_ADMIN_PASSWORD)
readonly CONTAINER PORT PASSWORD
# Every test file running at once holds a few, and Vitest runs one for each core.
readonly MAX_CONNECTIONS=300

if podman container exists "$CONTAINER"; then
  podman start "$CONTAINER" > /dev/null
else
  podman run -d --name "$CONTAINER" -e POSTGRES_PASSWORD="$PASSWORD" \
    -p "127.0.0.1:$PORT:5432" docker.io/library/postgres:18 \
    -c max_connections="$MAX_CONNECTIONS" > /dev/null
fi
# Over TCP, since the image's setup starts a server first that has only a socket.
for attempt in {1..60}; do
  podman exec "$CONTAINER" pg_isready -q -h 127.0.0.1 && break
  [[ $attempt -lt 60 ]] || { echo "Postgres didn't start" >&2; exit 1; }
  sleep 0.5
done
echo "$CONTAINER is up on 127.0.0.1:$PORT"
