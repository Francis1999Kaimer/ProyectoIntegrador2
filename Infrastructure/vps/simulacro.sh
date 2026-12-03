#!/usr/bin/env bash
# Simulacro de recuperación: respalda producción, restaura ese respaldo en una base APARTE y
# comprueba que coincida con producción tabla por tabla (filas y suma de verificación del
# contenido) y en sus restricciones. Producción no se toca. Al final borra la base de prueba.
#   bash Infrastructure/vps/simulacro.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
COMPOSE=(docker compose -f docker-compose.prod.yml)
PROD=aistudio
PRUEBA=aistudio_simulacro

# Ejecuta el SQL que recibe por la entrada estándar y devuelve solo los valores.
sql() { "${COMPOSE[@]}" exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot -N -B'; }

echo "Simulacro de recuperación · $(date '+%F %T') · commit $(git rev-parse --short HEAD)"
T0=$(date +%s)
bash Infrastructure/vps/backup.sh simulacro < /dev/null
ARCHIVO=$(ls -1t /var/backups/aistudio/aistudio-*-simulacro.sql.gz | head -1)
T1=$(date +%s)
bash Infrastructure/vps/restore.sh "$ARCHIVO" "$PRUEBA" < /dev/null
T2=$(date +%s)

mapfile -t TABLAS < <(echo "SELECT table_name FROM information_schema.tables WHERE table_schema='$PROD' ORDER BY table_name;" | sql)
lista() { local base=$1 t s=""; for t in "${TABLAS[@]}"; do s+="$base.\`$t\`,"; done; echo "${s%,}"; }
mapfile -t FILAS_P < <(for t in "${TABLAS[@]}"; do echo "SELECT COUNT(*) FROM $PROD.\`$t\`;"; done | sql)
mapfile -t FILAS_R < <(for t in "${TABLAS[@]}"; do echo "SELECT COUNT(*) FROM $PRUEBA.\`$t\`;"; done | sql)
mapfile -t SUMA_P < <(echo "CHECKSUM TABLE $(lista $PROD);" | sql | awk '{print $2}')
mapfile -t SUMA_R < <(echo "CHECKSUM TABLE $(lista $PRUEBA);" | sql | awk '{print $2}')

echo
printf '%-28s %10s %10s  %s\n' "Tabla" "Producción" "Restaurada" "Contenido"
DIFERENCIAS=0
for i in "${!TABLAS[@]}"; do
  estado="igual"
  if [ "${FILAS_P[$i]}" != "${FILAS_R[$i]}" ] || [ "${SUMA_P[$i]}" != "${SUMA_R[$i]}" ]; then
    estado="DIFERENTE"; DIFERENCIAS=$((DIFERENCIAS + 1))
  fi
  printf '%-28s %10s %10s  %s\n' "${TABLAS[$i]}" "${FILAS_P[$i]}" "${FILAS_R[$i]}" "$estado"
done

read -r FK_P FK_R CK_P CK_R < <(cat <<SQL | sql
SELECT
 (SELECT COUNT(*) FROM information_schema.referential_constraints WHERE constraint_schema='$PROD'),
 (SELECT COUNT(*) FROM information_schema.referential_constraints WHERE constraint_schema='$PRUEBA'),
 (SELECT COUNT(*) FROM information_schema.check_constraints WHERE constraint_schema='$PROD'),
 (SELECT COUNT(*) FROM information_schema.check_constraints WHERE constraint_schema='$PRUEBA');
SQL
)
[ "$FK_P" = "$FK_R" ] && [ "$CK_P" = "$CK_R" ] || DIFERENCIAS=$((DIFERENCIAS + 1))
TAMANO=$(echo "SELECT ROUND(SUM(data_length + index_length) / 1024 / 1024, 2) FROM information_schema.tables WHERE table_schema='$PROD';" | sql)

echo "DROP DATABASE \`$PRUEBA\`;" | sql
RESPALDO_KB=$(( $(stat -c %s "$ARCHIVO") / 1024 ))
rm -f "$ARCHIVO"

echo
echo "Claves foráneas: producción $FK_P · restaurada $FK_R"
echo "Restricciones CHECK: producción $CK_P · restaurada $CK_R"
echo "Base de datos: $TAMANO MB · respaldo comprimido: $RESPALDO_KB KB"
echo "Tiempo: respaldo $((T1 - T0)) s · restauración $((T2 - T1)) s · total $((T2 - T0)) s"
if [ "$DIFERENCIAS" -eq 0 ]; then
  echo "RESULTADO: correcto. ${#TABLAS[@]} tablas idénticas a producción. Base de prueba borrada."
else
  echo "RESULTADO: $DIFERENCIAS diferencias. Revisar antes de confiar en los respaldos."
  exit 1
fi
