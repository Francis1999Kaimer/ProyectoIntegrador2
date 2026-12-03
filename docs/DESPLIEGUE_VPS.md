# Despliegue de AI Studio en un VPS

**Producción:** https://aiblocks.online, desde el 3 de diciembre de 2026.

Este documento es el procedimiento completo para instalar AI Studio en un servidor Linux. Sirve
también para reconstruir el sistema en un servidor nuevo si se pierde el actual
([INCIDENTES.md](INCIDENTES.md), escenario 6). La operación diaria está resumida en
[Infrastructure/vps/README.md](../Infrastructure/vps/README.md).

## 1. Arquitectura

```
Internet ──HTTPS──► Caddy (puertos 80/443, certificado automático de Let's Encrypt)
                      ├─ /      → frontend compilado (archivos estáticos)
                      └─ /api/* → backend NestJS ──► MySQL 8.4
                                  (red interna de Docker, sin puertos públicos)
```

| Componente | Imagen / versión | Función |
|---|---|---|
| `web` | Caddy 2.10 + frontend compilado con Vite | HTTPS, archivos estáticos, rutas de la app y proxy de `/api` hacia el backend. |
| `backend` | Node.js 22 + NestJS + Prisma 6.19 | API. Al arrancar aplica las migraciones pendientes (`prisma migrate deploy`). |
| `mysql` | MySQL 8.4 LTS | Base de datos `aistudio`, incluidos los datasets ZIP, los modelos y las métricas. |

Todo se define en [`docker-compose.prod.yml`](../docker-compose.prod.yml). Los datos viven en el
volumen `aistudio_mysql_data` y los certificados en `aistudio_caddy_data`.

## 2. Servidor y dominio

- **VPS:** Elastika (Lima, Perú), máquina virtual KVM con 2 vCPU, 2 GB de RAM, 40 GB de disco e
  IPv4 pública `149.34.50.240`.
- **Sistema operativo:** Ubuntu 24.04.5 LTS.
- **Dominio:** `aiblocks.online` (DNS en GoDaddy): registro `A @ → 149.34.50.240` y
  `CNAME www → aiblocks.online`.

## 3. Preparación del servidor (una sola vez)

Se ejecuta como `root` la primera vez; después, todo se hace con el usuario `aistudio`.

```bash
# 3.1 Usuario administrador con llave SSH (nunca se trabaja como root)
adduser --disabled-password --gecos "" aistudio
usermod -aG sudo aistudio
echo "aistudio ALL=(ALL) NOPASSWD:ALL" > /etc/sudoers.d/90-aistudio && chmod 440 /etc/sudoers.d/90-aistudio
install -d -m 700 -o aistudio -g aistudio /home/aistudio/.ssh
# Copiar la llave pública personal a /home/aistudio/.ssh/authorized_keys (permisos 600).

# 3.2 Memoria de intercambio de 2 GB (colchón para compilar con 2 GB de RAM)
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo "/swapfile none swap sw 0 0" >> /etc/fstab
echo "vm.swappiness=10" > /etc/sysctl.d/90-swappiness.conf

# 3.3 Actualizaciones de seguridad automáticas (Ubuntu ya trae unattended-upgrades)
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' \
  > /etc/apt/apt.conf.d/20auto-upgrades

# 3.4 Docker
apt-get update && apt-get install -y docker.io docker-compose-v2
usermod -aG docker aistudio

# 3.5 Firewall: solo SSH, HTTP y HTTPS
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw --force enable
```

**3.6 SSH solo con llave.** Antes de este paso hay que comprobar que `aistudio` entra con su llave
y que `sudo` funciona; si no, uno puede quedarse fuera del servidor. El archivo debe ir
alfabéticamente antes que `00-cloud-init.conf`, que activa las contraseñas.

```bash
cat > /etc/ssh/sshd_config.d/00-aistudio.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AllowUsers aistudio
MaxAuthTries 3
EOF
sshd -t && systemctl restart ssh
```

## 4. Instalación de la aplicación

El dominio tiene que apuntar al servidor **antes** de arrancar `web`: Caddy pide el certificado a
Let's Encrypt al arrancar, y varios intentos fallidos seguidos obligan a esperar.

```bash
sudo install -d -o aistudio -g aistudio -m 755 /opt/aistudio
sudo install -d -o aistudio -g aistudio -m 700 /var/backups/aistudio
git clone https://github.com/Francis1999Kaimer/ProyectoIntegrador2.git /opt/aistudio
cd /opt/aistudio

# Secretos generados en el propio servidor; el archivo nunca se sube a Git.
umask 077
cat > .env <<EOF
DOMAIN=aiblocks.online
MYSQL_PASSWORD=$(openssl rand -hex 24)
MYSQL_ROOT_PASSWORD=$(openssl rand -hex 32)
JWT_SECRET=$(openssl rand -hex 48)
EOF

docker compose -f docker-compose.prod.yml up -d --build --wait

# Primer administrador de la app (contraseña temporal; el sistema obliga a cambiarla).
docker compose -f docker-compose.prod.yml exec backend node scripts/create-admin.cjs administrador "Administrador"

# Respaldo diario a las 3:30.
(crontab -l 2>/dev/null; echo "30 3 * * * cd /opt/aistudio && bash Infrastructure/vps/backup.sh diario >> /var/backups/aistudio/backup.log 2>&1") | crontab -

# Comando forzado para la llave de GitHub Actions (sección 5).
sudo install -o root -g root -m 755 Infrastructure/vps/deploy-ci.sh /usr/local/bin/aistudio-deploy-ci
```

En el VPS de Elastika, compilar las imágenes tomó 74 s y Caddy obtuvo los certificados de
`aiblocks.online` y `www.aiblocks.online` en segundos.

## 5. Despliegue continuo con GitHub Actions

Cada push a `main` que cambia la aplicación ejecuta [`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml):

1. Corre las pruebas del backend (56) y del frontend (40) y compila el frontend.
2. Si pasan, se conecta al VPS por SSH y despliega **el commit exacto que pasó las pruebas** con
   [`deploy.sh`](../Infrastructure/vps/deploy.sh):
   respaldo previo → `git checkout` → `docker compose up --build` → espera a que todo esté sano.
3. Si el sistema no queda sano, `deploy.sh` vuelve solo al commit anterior y el workflow falla.
4. Comprueba `https://aiblocks.online/api/health` desde fuera.

Los cambios que solo tocan documentación (`docs/`, `*.md`) o `QA/` no despliegan. También se
puede desplegar a mano desde *Actions → Despliegue → Run workflow*, o en el servidor con
`bash Infrastructure/vps/deploy.sh <commit>` (sirve para volver a una versión concreta).

**La llave de GitHub Actions solo puede desplegar.** Está registrada en
`~aistudio/.ssh/authorized_keys` así:

```
restrict,command="/usr/local/bin/aistudio-deploy-ci" ssh-ed25519 AAAA... github-actions-aistudio
```

`restrict` impide terminales y túneles, y el comando forzado solo acepta el SHA de un commit. En
GitHub hay dos variables (`VPS_HOST`, `VPS_USER`) y dos secretos: `VPS_SSH_KEY`, la llave privada,
que solo existe en GitHub, y `VPS_KNOWN_HOSTS`, la huella del servidor, para no conectarse a uno
que se haga pasar por él.

## 6. Seguridad

| Capa | Medida | Comprobación (3 dic 2026) |
|---|---|---|
| Red | Firewall con solo 22, 80 y 443. MySQL y el backend no publican puertos. | Desde fuera: 22, 80 y 443 abiertos; 3000 y 3306 cerrados. |
| SSH | Solo llave, sin `root`, solo el usuario `aistudio`, 3 intentos por conexión. | `root` rechazado; el servidor solo ofrece `publickey`. Antes de esto, en 24 h hubo 13 184 intentos de contraseña desde 45 IP. |
| HTTPS | Let's Encrypt con renovación automática; HTTP redirige a HTTPS (308). Cabeceras HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY` y `Referrer-Policy`; se oculta `Server`. | Certificado válido hasta marzo de 2027; cabeceras presentes. |
| Secretos | Generados en el servidor con `openssl rand`, en `.env` con permisos 600, nunca en Git. La app usa el usuario de BD `aistudio`, no `root`. Sin cuentas demo en producción. | `.env` legible solo por `aistudio`. |
| Despliegue | Llave de Actions limitada a desplegar; huella del servidor fijada. | Con esa llave: `cat .env` rechazado, terminal rechazada, túnel rechazado (`administratively prohibited`). |
| Aplicación | Contraseñas con bcrypt (costo 12), JWT, roles y propiedad de recursos, validación de datos, límite de 22 MB por petición, límite de intentos de inicio de sesión por IP real (`TRUST_PROXY`). Primer administrador con contraseña temporal de cambio obligatorio. | Inicio de sesión incorrecto: mensaje genérico 401. |
| Sistema | Actualizaciones de seguridad automáticas; registros de Docker rotados (3 × 10 MB por servicio). | `unattended-upgrades` activo. |
| Datos personales | Los respaldos (con fotos y voces de alumnos) no se suben a GitHub, que es público; la copia en la PC queda fuera de carpetas sincronizadas. | — |

## 7. Respaldos

| | |
|---|---|
| **Qué** | `mysqldump` completo de la base `aistudio`: estructura y datos, incluidos los ZIP, modelos y métricas. Usa `--single-transaction`, así que no detiene el servicio. |
| **Cuándo** | Diario a las 3:30 (se conservan 7), antes de cada despliegue (se conservan 5) y antes de restaurar en producción. |
| **Dónde** | `/var/backups/aistudio` en el VPS (permisos 600) y copia en la PC con [`descargar-respaldos.ps1`](../Infrastructure/vps/descargar-respaldos.ps1), que verifica cada archivo con SHA-256 y conserva 30. |
| **Verificación** | [`simulacro.sh`](../Infrastructure/vps/simulacro.sh) restaura el último respaldo en una base aparte y la compara con producción tabla por tabla. Resultados en [INCIDENTES.md](INCIDENTES.md#simulacros-realizados). |

Para restaurar, ver [INCIDENTES.md](INCIDENTES.md), escenario 5.

## 8. Verificación del despliegue (3 dic 2026)

| Comprobación | Resultado |
|---|---|
| Página principal | 200 en ~0,7 s |
| `GET /api/health` | `{"status":"ok","database":"up"}` |
| Ruta interna de la app (`/salones`) | 200 (Caddy devuelve `index.html`) |
| `http://` y `www.` | Redirigen a `https://aiblocks.online` |
| API a la que llama el frontend | `https://aiblocks.online/api` |
| Migraciones | 5 de 5 aplicadas en MySQL 8.4 |
| Primer despliegue automático | Correcto: [ejecución 47176945823](https://github.com/Francis1999Kaimer/ProyectoIntegrador2/actions/runs/47176945823) |
| Memoria en uso | ~420 MB entre MySQL y backend; 1 GB libre más 2 GB de swap |
