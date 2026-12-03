#!/usr/bin/env bash
# Respaldo de la base de datos de AI Studio (incluye datasets, modelos y métricas).
#   bash Infrastructure/vps/backup.sh [etiqueta]     # etiqueta: diario (por defecto), predeploy, ...
# Crea /var/backups/aistudio/aistudio-AAAAMMDD-HHMMSS-<etiqueta>.sql.gz
# Conserva los 7 respaldos diarios y los 5 previos a despliegues más recientes.
set -euo pipefail
cd "$(dirname "$0")/../.."
COMPOSE=(docker compose -f docker-compose.prod.yml)
DESTINO="${BACKUP_DIR:-/var/backups/aistudio}"
ETIQUETA="${1:-diario}"

if [ -z "$("${COMPOSE[@]}" ps -q --status running mysql 2>/dev/null)" ]; then
  echo "MySQL no está corriendo: no hay nada que respaldar."
  exit 0
fi

mkdir -p "$DESTINO"
ARCHIVO="$DESTINO/aistudio-$(date +%Y%m%d-%H%M%S)-$ETIQUETA.sql.gz"
trap 'rm -f "$ARCHIVO.tmp"' ERR
"${COMPOSE[@]}" exec -T mysql sh -c \
  'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysqldump -uroot --single-transaction --routines --triggers --hex-blob --no-tablespaces "$MYSQL_DATABASE"' \
  | gzip > "$ARCHIVO.tmp"
gzip -t "$ARCHIVO.tmp"
mv "$ARCHIVO.tmp" "$ARCHIVO"
chmod 600 "$ARCHIVO"
echo "Respaldo creado: $ARCHIVO ($(du -h "$ARCHIVO" | cut -f1))"

# Retención. "|| true": si aún no hay respaldos de un tipo, ls no encuentra nada y no es un error.
(ls -1t "$DESTINO"/aistudio-*-diario.sql.gz 2>/dev/null || true) | tail -n +8 | xargs -r rm -f
(ls -1t "$DESTINO"/aistudio-*-predeploy.sql.gz 2>/dev/null || true) | tail -n +6 | xargs -r rm -f
