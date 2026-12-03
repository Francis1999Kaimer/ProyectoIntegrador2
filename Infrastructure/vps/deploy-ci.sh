#!/usr/bin/env bash
# Comando forzado de la llave de GitHub Actions. Se instala una vez fuera del repositorio:
#   sudo install -m 755 Infrastructure/vps/deploy-ci.sh /usr/local/bin/aistudio-deploy-ci
# y la llave se registra en ~aistudio/.ssh/authorized_keys así:
#   restrict,command="/usr/local/bin/aistudio-deploy-ci" ssh-ed25519 AAAA... github-actions
# Con eso, esa llave no abre una terminal ni ejecuta otra cosa: solo despliega el commit que
# recibe (el SHA completo que ya pasó las pruebas en GitHub Actions).
set -euo pipefail
REF="${SSH_ORIGINAL_COMMAND:-}"
if [[ ! "$REF" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Esta llave solo despliega: se esperaba el SHA completo de un commit." >&2
  exit 2
fi
exec bash /opt/aistudio/Infrastructure/vps/deploy.sh "$REF"
