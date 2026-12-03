#!/usr/bin/env bash
# Despliega AI Studio en el VPS. Lo ejecuta GitHub Actions por SSH (a través de deploy-ci.sh),
# o una persona a mano:
#   bash Infrastructure/vps/deploy.sh [referencia]      # por defecto origin/main
# Pasos: respaldo → actualizar el código → reconstruir → esperar a que todo esté sano.
# Si algo falla, vuelve al commit anterior y termina con error.
# Ojo: volver al commit anterior no deshace una migración ya aplicada; para eso está el
# respaldo "predeploy" (ver restore.sh).
set -euo pipefail

# Todo va dentro de main(): bash lee el archivo completo antes de ejecutar, así que el
# "git checkout" de más abajo puede cambiar este mismo script sin mezclar dos versiones.
main() {
  cd "$(dirname "$0")/../.."
  local COMPOSE=(docker compose -f docker-compose.prod.yml)
  local REF="${1:-origin/main}"

  # Un solo despliegue a la vez (GitHub Actions y una persona podrían coincidir).
  exec 9>/run/lock/aistudio-deploy.lock
  flock -n 9 || { log "Ya hay un despliegue en curso; inténtalo cuando termine."; exit 1; }

  local ANTERIOR
  ANTERIOR=$(git rev-parse HEAD)
  log "En producción: $(git log -1 --format='%h %s')"

  bash Infrastructure/vps/backup.sh predeploy

  git fetch --quiet --prune origin
  git checkout --quiet --detach "$REF"
  log "Desplegando:   $(git log -1 --format='%h %s')"

  if levantar; then
    docker image prune -f >/dev/null
    log "Despliegue correcto."
    exit 0
  fi

  log "ERROR: el sistema no quedó sano. Volviendo a $(git rev-parse --short "$ANTERIOR")..."
  "${COMPOSE[@]}" logs --tail 40 backend || true
  git checkout --quiet --detach "$ANTERIOR"
  if levantar; then
    log "Reversión completa: sigue en producción el commit anterior."
  else
    log "ERROR: la reversión también falló. Seguir docs/INCIDENTES.md."
  fi
  exit 1
}

log() { printf '[%s] %s\n' "$(date '+%F %T')" "$*"; }
# DEPLOY_WAIT_TIMEOUT: segundos que se espera a que todo quede sano (300 por defecto).
levantar() { docker compose -f docker-compose.prod.yml up -d --build --remove-orphans --wait --wait-timeout "${DEPLOY_WAIT_TIMEOUT:-300}"; }

main "$@"
exit
