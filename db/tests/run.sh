#!/usr/bin/env bash
# Runs the migrations in an empty database and tests the schema there, in a throwaway
# Postgres 18 that it starts with podman and leaves running for the next time.
# This stops it and removes it:
#   podman stop aceface-db-tests
# With POSTGRES_ADMIN_URL set it uses that server, which has to be on this machine and set
# up by db/setUp.ts.
# With --accept it rewrites queries.expected from this run, to be read over by hand.
set -euo pipefail
cd "$(dirname "$0")"

readonly CONTAINER=aceface-db-tests
readonly DATABASE=aceface_test
readonly QUERY_DATABASE=aceface_test_queries
readonly GIVEN_SERVER=${POSTGRES_ADMIN_URL:-}
declare -rA URL_FUNCTIONS=(
  [postgres]=adminUrl [aceface_owner]=ownerUrl [aceface_worker]=workerUrl
)

sql() {
  local role=$1 database=$2
  shift 2
  if [[ -n $GIVEN_SERVER ]]; then
    local url
    url=$(node -p "require('../server.ts').${URL_FUNCTIONS[$role]}('$database')")
    psql -X -v ON_ERROR_STOP=1 -d "$url" "$@"
  else
    podman exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$role" -d "$database" "$@"
  fi
}

# One query of queries.sql, as it's written there.
query() {
  awk -v RS= -v name="-- name: $1" 'index($0, name "\n") == 1' ../queries.sql
}

if [[ -z $GIVEN_SERVER ]]; then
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
fi

echo "== An empty database, then roles.sql and the migrations"
sql postgres postgres -q <<SQL
SET client_min_messages = warning;
DROP DATABASE IF EXISTS $DATABASE WITH (FORCE);
DROP DATABASE IF EXISTS $QUERY_DATABASE WITH (FORCE);
CREATE DATABASE $DATABASE;
SQL
# A given server has the roles already, and its other databases depend on them.
if [[ -z $GIVEN_SERVER ]]; then
  sql postgres $DATABASE -q -c "DROP ROLE IF EXISTS aceface_owner, aceface_worker"
  sql postgres $DATABASE -q < ../roles.sql
fi
cat ../migrations/*.sql | sql aceface_owner $DATABASE -q --single-transaction
sql postgres postgres -q -c "CREATE DATABASE $QUERY_DATABASE TEMPLATE $DATABASE"
sql postgres $DATABASE -q < helpers.sql

sql aceface_owner $DATABASE -q <<SQL
CREATE FUNCTION added_later() RETURNS integer LANGUAGE sql AS 'SELECT 1';
SQL

echo "== The rules, as aceface_worker"
# The two visits lose their semicolons, so that \gset can keep what they answer.
sql aceface_worker $DATABASE -qtA -v player_rounds="$(query player_rounds)" \
  -v refund="$(query refund)" -v cash_out="$(query cash_out)" \
  -v visit_table="$(query visit_table | tr -d ';')" -v remove_table="$(query remove_table)" \
  -v visit_lobby_table="$(query visit_lobby_table | tr -d ';')" \
  -v stats_from_history="$(query stats_from_history)" \
  -v game_stats_from_history="$(query game_stats_from_history)" \
  < rules.sql

echo "== Races, over connections of aceface_worker's"
sql postgres $DATABASE -qtA < races.sql

echo "== The fills in 0010_player_stats.sql, on all that history"
fills=$(awk -v RS= -v ORS='\n\n' '/INSERT INTO (player|game)_stats\n/' \
  ../migrations/0010_player_stats.sql)
sql postgres $DATABASE -qtA <<SQL
CREATE TEMP TABLE triggers_player_stats AS TABLE player_stats;
CREATE TEMP TABLE triggers_game_stats AS TABLE game_stats;
DELETE FROM player_stats;
DELETE FROM game_stats;
$fills
SELECT test.ok(count(*) > 0 AND NOT EXISTS (
    (TABLE triggers_player_stats EXCEPT TABLE player_stats)
    UNION ALL (TABLE player_stats EXCEPT TABLE triggers_player_stats)),
  'player_stats is filled with the rows its triggers gave, for ' || count(*) || ' players')
FROM player_stats;
SELECT test.ok(count(*) > 0 AND NOT EXISTS (
    (TABLE triggers_game_stats EXCEPT TABLE game_stats)
    UNION ALL (TABLE game_stats EXCEPT TABLE triggers_game_stats)),
  'and so is game_stats, all ' || count(*) || ' rows')
FROM game_stats;
SQL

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
    sed -n '/== stats_from_history$/,/;$/p' <<< "$named"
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
