# AI Studio en el VPS

Producción de AI Studio en un VPS Linux (Elastika, Lima): **https://aiblocks.online**.

```
Internet ──HTTPS──► Caddy (80/443, certificado automático de Let's Encrypt)
                      ├─ /      → frontend compilado (archivos estáticos)
                      └─ /api/* → backend NestJS ──► MySQL 8.4
```

Todo corre con Docker Compose (`docker-compose.prod.yml`). Solo Caddy publica puertos; MySQL y el
backend quedan en la red interna de Docker. Los datos viven en el volumen `aistudio_mysql_data`.

| Archivo | Para qué |
|---|---|
| `docker-compose.prod.yml` | Servicios `mysql`, `backend` y `web` (Caddy con el frontend). |
| `Infrastructure/vps/Caddyfile` | HTTPS, `/api` hacia el backend, rutas de la app y cabeceras de seguridad. |
| `Infrastructure/vps/env.example` | Plantilla de `/opt/aistudio/.env` (secretos; nunca en Git). |
| `.github/workflows/deploy.yml` | Pruebas y despliegue automático en cada push a `main`. |
| `Infrastructure/vps/deploy.sh` | Despliegue con respaldo previo y vuelta automática al commit anterior si falla. |
| `Infrastructure/vps/deploy-ci.sh` | Comando forzado de la llave de GitHub Actions: solo puede desplegar. |
| `Infrastructure/vps/backup.sh` | Respaldo comprimido de MySQL en `/var/backups/aistudio`. |
| `Infrastructure/vps/restore.sh` | Restauración en una base aparte (simulacro) o en producción. |
| `Infrastructure/vps/simulacro.sh` | Simulacro de recuperación: restaura en una base aparte y compara con producción. |
| `Infrastructure/vps/descargar-respaldos.ps1` | Copia los respaldos a la PC (Windows) y los verifica con SHA-256. |
| `Backend/scripts/create-admin.cjs` | Crea un administrador con contraseña temporal. |

## Servidor

- Ubuntu 24.04 LTS, 2 vCPU, 2 GB de RAM + 2 GB de swap, 40 GB de disco.
- Entrada solo por SSH con llave, con el usuario `aistudio` (administrador).
- Firewall `ufw`: solo 22, 80 y 443 abiertos.
- Actualizaciones de seguridad automáticas (`unattended-upgrades`).

## Despliegue automático (GitHub Actions)

```
push a main ──► pruebas del backend y del frontend ──► SSH al VPS ──► deploy.sh <commit>
                                                                      ├─ respaldo "predeploy"
                                                                      ├─ git checkout + docker compose up --build
                                                                      ├─ espera a que todo esté sano
                                                                      └─ si falla: vuelve al commit anterior
```

- Se omite si el push solo cambia documentación (`docs/`, `*.md`) o `QA/`. Se puede lanzar a mano
  desde la pestaña **Actions → Despliegue → Run workflow**.
- Variables del repositorio: `VPS_HOST` y `VPS_USER`. Secretos: `VPS_SSH_KEY` (llave propia de
  GitHub Actions) y `VPS_KNOWN_HOSTS` (huella del servidor, para no conectarse a uno falso).
- La llave de GitHub Actions está registrada con `restrict,command="/usr/local/bin/aistudio-deploy-ci"`:
  no abre una terminal ni ejecuta otra cosa; solo despliega el commit que recibe. Si se filtrara, lo
  único que permitiría es desplegar código que ya está en GitHub.
- Si cambia `deploy-ci.sh`, hay que reinstalarlo:
  `sudo install -m 755 Infrastructure/vps/deploy-ci.sh /usr/local/bin/aistudio-deploy-ci`.
- `deploy.sh` ejecuta el respaldo con la versión que ya está en el servidor, antes de descargar la
  nueva. Un cambio en `backup.sh` rige desde el despliegue siguiente; si el cambio corrige un error
  que impide desplegar, se actualiza el servidor una vez a mano
  (`git fetch && git checkout --detach origin/main`) y se reintenta el workflow.

## Desplegar a mano

```bash
cd /opt/aistudio
bash Infrastructure/vps/deploy.sh                # despliega origin/main
bash Infrastructure/vps/deploy.sh origin/<rama>  # otra rama o commit
```

## Operación diaria

```bash
cd /opt/aistudio
docker compose -f docker-compose.prod.yml ps               # estado de los servicios
docker compose -f docker-compose.prod.yml logs -f backend  # registros del backend
bash Infrastructure/vps/backup.sh                          # respaldo manual
docker compose -f docker-compose.prod.yml exec backend node scripts/create-admin.cjs <usuario> "<Nombre>"
```

## Copia de los respaldos en la PC

Desde la carpeta del repositorio, en PowerShell. Descarga lo que falte a `%USERPROFILE%\AIStudio-respaldos`:

```powershell
powershell -ExecutionPolicy Bypass -File Infrastructure\vps\descargar-respaldos.ps1
```

## Simulacro de recuperación

```bash
bash Infrastructure/vps/simulacro.sh   # no toca producción; anotar el resultado en docs/INCIDENTES.md
```

## Restaurar un respaldo

Procedimiento completo y escenarios en [docs/INCIDENTES.md](../../docs/INCIDENTES.md).

```bash
# Simulacro: restaura en una base aparte; producción no se toca.
bash Infrastructure/vps/restore.sh /var/backups/aistudio/<archivo>.sql.gz aistudio_simulacro
# Producción: pide escribir RESTAURAR y respalda antes el estado actual.
bash Infrastructure/vps/restore.sh /var/backups/aistudio/<archivo>.sql.gz aistudio
```
