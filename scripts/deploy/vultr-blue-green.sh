#!/usr/bin/env bash
set -Eeuo pipefail

install_dir="${INSTALL_DIR:-/opt/aerosuite}"
state="$install_dir/blue-green"
gateway=aerosuite-release-gateway
mysql_network=aerosuite-release-db
mkdir -p "$state"
exec 9>"$state/deploy.lock"
flock -n 9 || { echo "Outro deploy já está em execução." >&2; exit 1; }

write_route() {
  printf 'set $active_web %s;\nset $previous_web %s;\n' "$1" "$2" > "$state/route.tmp"
  mv "$state/route.tmp" "$state/route.conf"
}

write_status() {
  jq -n --arg target "$target" --arg state "$1" --argjson progress "$2" --arg stage "$3" \
    '{target: $target, state: $state, progress: $progress, stage: $stage}' > "$state/status.tmp"
  mv "$state/status.tmp" "$state/deployment-status.json"
  echo "$2% — $3"
}

write_active() {
  printf '%s\n' "$1" > "$state/active.tmp"
  mv "$state/active.tmp" "$state/active-slot"
}

release_sha() {
  curl -fsS --max-time 10 -H 'Cache-Control: no-cache' "$1/api/public/deployment?deploy_check=$(date +%s%N)" |
    jq -er '.commitSha | select(test("^[a-f0-9]{40}$"))'
}

if [[ "${1:-}" == init ]]; then
  if docker container inspect "$gateway" >/dev/null 2>&1; then
    echo "O gateway já existe. Confira http://127.0.0.1:8181/deployment-status.json."
    exit 0
  fi
  target=$(release_sha http://127.0.0.1:8081)
  cp "$(dirname "$0")/blue-green-gateway.conf" "$state/gateway.conf"
  write_route 8081 8081
  write_active legacy
  write_status idle 0 'Gateway pronto'
  if ! docker network inspect "$mysql_network" >/dev/null 2>&1; then
    docker network create "$mysql_network"
  fi
  if [[ "$(docker inspect aerosuite-mysql-local --format '{{if index .NetworkSettings.Networks "aerosuite-release-db"}}yes{{end}}')" != yes ]]; then
    docker network connect --alias mysql "$mysql_network" aerosuite-mysql-local
  fi
  docker run -d --name "$gateway" --restart unless-stopped --network host \
    -v "$state:/release-state:ro" \
    -v "$state/gateway.conf:/etc/nginx/conf.d/default.conf:ro" nginx:1.28-alpine
  exit 0
fi

: "${TARBALL:?Informe o pacote da versão}"
: "${PUBLIC_URL:?Informe a URL pública de produção}"
target=${RELEASE_SHA:?Informe o SHA da versão}
[[ "$target" =~ ^[a-f0-9]{40}$ ]]
origin=http://127.0.0.1:8181
published=$(release_sha "$PUBLIC_URL")
[[ "$(release_sha "$origin")" == "$published" ]] || { echo 'A origem pública diverge do gateway local.' >&2; exit 1; }
curl -fsS --max-time 10 "$PUBLIC_URL/deployment-status.json?deploy_check=$(date +%s%N)" |
  jq -e '.state | IN("idle", "running", "complete", "failed")' >/dev/null
if [[ "$published" == "$target" ]]; then
  echo "Versão $target já publicada."
  exit 0
fi

active=$(<"$state/active-slot")
case "$active" in
  legacy) slot=blue; api_port=8480; web_port=8481; old_web=8081 ;;
  green)  slot=blue; api_port=8480; web_port=8481; old_web=8581 ;;
  blue)   slot=green; api_port=8580; web_port=8581; old_web=8481 ;;
  *) echo "Ambiente ativo inválido: $active" >&2; exit 1 ;;
esac
[[ "$(release_sha "http://127.0.0.1:$old_web")" == "$published" ]]
release=$(mktemp -d "$state/release-${target:0:12}-XXXXXX")
cp "$state/route.conf" "$release/previous-route.conf"
switch_started=false
rollback() {
  local result=$?
  trap - EXIT
  if (( result == 0 )); then return; fi
  if [[ "$switch_started" == true ]]; then
    cp "$release/previous-route.conf" "$state/route.tmp"
    mv "$state/route.tmp" "$state/route.conf"
    if docker exec "$gateway" nginx -s reload && wait_for_release "$origin" "$published"; then
      write_active "$active"
    else
      echo 'Falha ao restaurar o tráfego. Verifique o gateway.' >&2
    fi
  fi
  write_status failed 0 'Falha na publicação'
  rm -rf -- "$release"
  exit "$result"
}
trap rollback EXIT
trap 'exit 130' INT TERM

wait_for_release() {
  local endpoint=$1 expected=$2
  for attempt in {1..12}; do
    if [[ "$(release_sha "$endpoint")" == "$expected" ]]; then return; fi
    sleep 2
  done
  return 1
}

write_status running 10 'Preparando a nova versão'
tar -xzf "$TARBALL" -C "$release"
printf '%s\n' "$target" > "$release/backend/src/main/resources/deployment-sha.txt"
printf "export const deployedFrontendSha: string = '%s';\n" "$target" \
  > "$release/frontend/src/app/shared/footer/deployed-frontend-sha.ts"

export RELEASE_ROOT="$release" RELEASE_STATE="$state" RELEASE_SLOT="$slot" MYSQL_NETWORK="$mysql_network"
export RELEASE_API_PORT="$api_port" RELEASE_WEB_PORT="$web_port"
compose=(docker compose --project-directory "$install_dir" -p "aerosuite-$slot"
  --env-file "$install_dir/.env.production"
  -f "$release/docker-compose.yml" -f "$release/docker-compose.local-mysql.yml"
  -f "$release/docker-compose.production.yml" -f "$release/docker-compose.blue-green.yml")
"${compose[@]}" config -q
write_status running 30 'Montando a nova versão em paralelo'
"${compose[@]}" build api web
write_status running 55 'Iniciando o ambiente candidato'
"${compose[@]}" up -d --no-deps api web

write_status running 70 'Validando o backend e o frontend'
for attempt in {1..60}; do
  if curl -fsS --max-time 5 "http://127.0.0.1:$api_port/q/health/ready" >/dev/null 2>&1 &&
     [[ "$(release_sha "http://127.0.0.1:$web_port")" == "$target" ]] &&
     curl -fsS --max-time 5 "http://127.0.0.1:$web_port/" >/dev/null; then
    break
  fi
  [[ "$attempt" != 60 ]]
  sleep 3
done

write_status running 90 'Transferindo o tráfego para a nova versão'
legacy_workers=''
if [[ "$active" == legacy ]]; then
  legacy_workers=$(docker top "$gateway" -eo pid,args | awk '/nginx: worker process/ {print $1}')
fi
switch_started=true
write_route "$web_port" "$old_web"
docker exec "$gateway" nginx -t
docker exec "$gateway" nginx -s reload
wait_for_release "$PUBLIC_URL" "$target"
write_active "$slot"
write_status complete 100 'Nova versão publicada'
trap - EXIT
rm -rf -- "$release"

# O backend legado não conhece o controle de tarefas por ambiente.
# O frontend legado permanece disponível para servir arquivos de abas abertas.
if [[ "$active" == legacy ]]; then
  for worker in $legacy_workers; do
    while true; do
      workers=$(docker top "$gateway" -eo pid)
      if ! grep -qw "$worker" <<< "$workers"; then break; fi
      sleep 2
    done
  done
  docker stop --time 90 aerosuite-backend
fi
