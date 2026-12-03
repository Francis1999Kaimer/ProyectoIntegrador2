#!/usr/bin/env bash
# Restaura un respaldo creado por backup.sh.
#   bash Infrastructure/vps/restore.sh <respaldo.sql.gz> <base>
#   - <base> distinta de "aistudio" (por ejemplo aistudio_simulacro): restaura en una base APARTE.
#     Producción no se toca; sirve para simulacros de recuperación.
#   - <base> = aistudio: REEMPLAZA los datos de producción. Pide escribir RESTAURAR, respalda antes
#     el estado actual y detiene el backend mientras restaura.
set -euo pipefail
cd "$(dirname "$0")/../.."
COMPOSE=(docker compose -f docker-compose.prod.yml)
ARCHIVO="${1:?Uso: restore.sh <respaldo.sql.gz> <base>}"
BASE="${2:?Indica la base de destino: aistudio_simulacro (simulacro) o aistudio (producción)}"
[[ "$BASE" =~ ^[A-Za-z0-9_]{1,64}$ ]] || { echo "Nombre de base inválido."; exit 1; }
gzip -t "$ARCHIVO"

mysql_root() {
  "${COMPOSE[@]}" exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot "$@"' sh "$@"
}

INICIO=$(date +%s)
if [ "$BASE" = aistudio ]; then
  read -r -p "Esto REEMPLAZA los datos de producción con $ARCHIVO. Escribe RESTAURAR para seguir: " RESPUESTA
  [ "$RESPUESTA" = RESTAURAR ] || { echo "Cancelado."; exit 1; }
  bash Infrastructure/vps/backup.sh antes-de-restaurar
  "${COMPOSE[@]}" stop backend
fi
mysql_root -e "DROP DATABASE IF EXISTS \`$BASE\`; CREATE DATABASE \`$BASE\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
gunzip -c "$ARCHIVO" | mysql_root "$BASE"
if [ "$BASE" = aistudio ]; then
  "${COMPOSE[@]}" up -d --wait backend
fi

echo "Restaurado en la base \"$BASE\" en $(( $(date +%s) - INICIO )) s."
mysql_root -N -e "SELECT 'cuentas', COUNT(*) FROM \`$BASE\`.users UNION ALL SELECT 'proyectos', COUNT(*) FROM \`$BASE\`.projects;"
