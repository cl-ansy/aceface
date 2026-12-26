#!/usr/bin/env bash
# Builds the schema in an empty database and tests it there, in a throwaway
# Postgres 18 that it starts with podman and leaves running for the next time.
# This stops it and removes it:
#   podman stop aceface-db-tests
# With --accept it rewrites queries.expected from this run, to be read over by hand.
set -euo pipefail
cd "$(dirname "$0")"

readonly CONTAINER=aceface-db-tests
readonly DATABASE=aceface_test
readonly QUERY_DATABASE=aceface_test_queries

sql() {
  local role=$1 database=$2
  shift 2
  podman exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$role" -d "$database" "$@"
}

# One query of queries.sql, as it's written there.
query() {
  awk -v RS= -v name="-- name: $1" 'index($0, name "\n") == 1' ../queries.sql
}

if [[ -z $(podman ps -q --filter "name=^$CONTAINER\$") ]]; then
  echo "== Starting $CONTAINER"
  podman run -d --rm --name "$CONTAINER" -e POSTGRES_PASSWORD=throwaway \
    docker.io/library/postgres:18 > /dev/null
fi
# Over TCP, since the image's setup starts a server first that has only a socket.
for attempt in {1..60}; do
  podman exec "$CONTAINER" pg_isready -q -h 127.0.0.1 && break
  [[ $attempt -lt 60 ]] || { echo "Postgres didn't start" >&2; exit 1; }
  sleep 0.5
done

echo "== An empty database, then roles.sql, schema.sql and grants.sql"
sql postgres postgres -q <<SQL
SET client_min_messages = warning;
DROP DATABASE IF EXISTS $DATABASE WITH (FORCE);
DROP DATABASE IF EXISTS $QUERY_DATABASE WITH (FORCE);
DROP ROLE IF EXISTS aceface_owner, aceface_worker;
CREATE DATABASE $DATABASE;
SQL
sql postgres $DATABASE -q < ../roles.sql
sql aceface_owner $DATABASE -q --single-transaction < ../schema.sql
sql aceface_owner $DATABASE -q --single-transaction < ../grants.sql
sql postgres postgres -q -c "CREATE DATABASE $QUERY_DATABASE TEMPLATE $DATABASE"
sql postgres $DATABASE -q < helpers.sql

sql aceface_owner $DATABASE -q <<SQL
CREATE FUNCTION added_later() RETURNS integer LANGUAGE sql AS 'SELECT 1';
SQL

echo "== The rules, as aceface_worker"
sql aceface_worker $DATABASE -qtA -v player_rounds="$(query player_rounds)" \
  -v refund="$(query refund)" -v cash_out="$(query cash_out)" < rules.sql

echo "== Races, over connections of aceface_worker's"
sql postgres $DATABASE -qtA < races.sql

echo "== Every query in queries.sql, as aceface_worker"
# Each "-- name:" line prints itself, so one answer can be told from the next.
# Bob gets the questions about a player too, but not what writes. Eve gets the
# one her case is for.
# Times are different in every run.
named=$(sed -E 's/^-- name: (.*)$/\\echo\n\\echo == \1/' ../queries.sql)
actual=$(
  {
    echo '\o /dev/null'
    cat fixture.sql
    echo '\o'
    echo '\echo ======== BOB'
    cat bob.sql
    sed '/^-- WHAT THE WORKER RUNS TODAY/,$d' <<< "$named"
    echo '\echo ======== EVE'
    cat eve.sql
    sed -n '/== peak_worth_at_a_table$/,/;$/p' <<< "$named"
    echo '\echo ======== ANN'
    cat ann.sql
    echo "$named"
  } |
    sql aceface_worker $QUERY_DATABASE -A |
    sed -n '/^======== BOB$/,$p' |
    sed -E 's/[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9:.]+\+00/<time>/g'
)
if [[ ${1:-} == --accept ]]; then
  echo "$actual" > queries.expected
fi
diff queries.expected <(echo "$actual")
echo "ok - all $(grep -c '^-- name:' ../queries.sql) queries give the expected answers"

echo "== Everything passed"
