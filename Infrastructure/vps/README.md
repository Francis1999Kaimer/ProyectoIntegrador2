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
| `Infrastructure/vps/deploy.sh` | Despliegue con respaldo previo y vuelta automática al commit anterior si falla. |
| `Infrastructure/vps/backup.sh` | Respaldo comprimido de MySQL en `/var/backups/aistudio`. |
| `Infrastructure/vps/restore.sh` | Restauración en una base aparte (simulacro) o en producción. |
| `Backend/scripts/create-admin.cjs` | Crea un administrador con contraseña temporal. |

## Servidor

- Ubuntu 24.04 LTS, 2 vCPU, 2 GB de RAM + 2 GB de swap, 40 GB de disco.
- Entrada solo por SSH con llave, con el usuario `aistudio` (administrador).
- Firewall `ufw`: solo 22, 80 y 443 abiertos.
- Actualizaciones de seguridad automáticas (`unattended-upgrades`).

## Desplegar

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

## Restaurar un respaldo

```bash
# Simulacro: restaura en una base aparte; producción no se toca.
bash Infrastructure/vps/restore.sh /var/backups/aistudio/<archivo>.sql.gz aistudio_simulacro
# Producción: pide escribir RESTAURAR y respalda antes el estado actual.
bash Infrastructure/vps/restore.sh /var/backups/aistudio/<archivo>.sql.gz aistudio
```
