# Procedimiento ante incidentes — AI Studio

Qué hacer cuando algo falla en producción (https://aiblocks.online). La instalación está descrita
en [DESPLIEGUE_VPS.md](DESPLIEGUE_VPS.md).

Los comandos se ejecutan en el VPS, dentro de `/opt/aistudio`, después de entrar con:

```bash
ssh -i ~/.ssh/aistudio_vps aistudio@149.34.50.240
cd /opt/aistudio
C="docker compose -f docker-compose.prod.yml"   # abreviatura usada abajo
```

## Objetivos de recuperación

| Indicador | Valor | De dónde sale |
|---|---|---|
| Datos que se pueden perder (RPO) si falla la app o se dañan datos | Hasta 24 h. Si el daño lo causó un despliegue, nada: hay respaldo justo antes. | Respaldo diario a las 3:30 y respaldo previo a cada despliegue. |
| Datos que se pueden perder (RPO) si se pierde el VPS | Lo ocurrido desde la última copia en la PC. | `descargar-respaldos.ps1`: conviene ejecutarlo a diario y siempre antes de una fecha importante. |
| Tiempo para restaurar la base (RTO) | 1 s con la base actual de 1 MB (simulacro del 3 dic 2026). Crece con los datos. | `simulacro.sh` |
| Tiempo para volver a la versión anterior | Automático. Medido el 3 dic 2026: 28 s desde el inicio del despliegue fallido hasta la reversión completa, con unos 14 s sin servicio. Puede subir a 1–2 min si la versión anterior hay que recompilarla. | `deploy.sh` y prueba de reversión |
| Tiempo para levantar todo en un servidor nuevo | Estimado: 30–45 min (crear el VPS, secciones 3 y 4 de DESPLIEGUE_VPS.md, cambio de DNS ≤ 10 min). Medido: compilar 74 s, certificados en segundos. | Estimación; no se ha simulado la pérdida del VPS. |

## Pasos generales

1. **Detectar.** `https://aiblocks.online/api/health` no responde `"status":"ok"`, GitHub avisa por
   correo de un despliegue fallido, o un usuario reporta un problema.
2. **Diagnosticar** con los comandos de abajo.
3. **Contener.** Evitar que empeore: por ejemplo, no desplegar mientras tanto o bloquear una IP.
4. **Recuperar** según el escenario.
5. **Verificar.** `/api/health` responde bien, se puede iniciar sesión y abrir un proyecto.
6. **Registrar** el incidente en la tabla del final.

## Diagnóstico rápido

```bash
curl -s https://aiblocks.online/api/health   # ¿responde la API y la base de datos?
$C ps                                        # estado de mysql, backend y web
$C logs --tail 100 backend                   # registros del backend
$C logs --tail 100 web                       # registros de Caddy (HTTPS, certificados)
df -h / ; free -h                            # disco y memoria
git log -1 --oneline                         # versión que está en producción
```

## Escenarios

### 1. La página no carga

- `$C ps`: si `web` no está `Up`, arrancarlo con `$C up -d web`.
- Si el navegador avisa de un certificado: `$C logs web | grep -i certificate`. Revisar que el
  dominio siga apuntando a `149.34.50.240` con `nslookup aiblocks.online`.
- Si el servidor no responde ni por SSH: revisar en el panel de Elastika que el VPS esté encendido
  y usar la consola web del panel.

### 2. La página carga, pero la API falla o no se puede iniciar sesión

- `curl -s https://aiblocks.online/api/health`. Si dice `"database":"down"`, pasar al escenario 3.
- `$C logs --tail 100 backend` para ver el error y `$C restart backend` para reiniciarlo.
- Si empezó justo después de un despliegue, volver a la versión anterior:
  `bash Infrastructure/vps/deploy.sh <commit-anterior>`. Para ver los commits: `git log --oneline -5 origin/main`.

### 3. MySQL no arranca o el disco está lleno

- `df -h /`. Si el disco está lleno, liberar imágenes viejas de Docker con `docker image prune -a -f`
  y revisar `/var/backups/aistudio`.
- `$C logs --tail 100 mysql` y luego `$C up -d mysql`.
- Si los archivos de la base están dañados, restaurar el último respaldo (escenario 5).

### 4. Un despliegue falla

- `deploy.sh` ya volvió solo a la versión anterior. Revisar el registro en *GitHub → Actions*.
- Corregir el error en el código y hacer push otra vez.
- **Límite:** volver al commit anterior no deshace una migración de la base ya aplicada. Si la
  versión fallida alcanzó a migrar, restaurar el respaldo `predeploy` (escenario 5).
- Si el error está en `backup.sh` o `deploy.sh`, el arreglo solo rige desde el despliegue
  siguiente. Para destrabarlo, actualizar el servidor una vez a mano con
  `git fetch && git checkout --detach origin/main` y reintentar el workflow. Así ocurrió el 3 dic
  2026; ver el registro de incidentes.

### 5. Datos borrados o dañados por error

1. Elegir el respaldo: `ls -lt /var/backups/aistudio`. Para deshacer un despliegue se usa el
   `predeploy` de ese momento; para otros casos, el último `diario` anterior al daño.
2. Revisarlo primero sin tocar producción:
   `bash Infrastructure/vps/restore.sh <archivo> aistudio_revision`. Luego se consulta esa base y
   se borra con `DROP DATABASE aistudio_revision`.
3. Restaurar en producción: `bash Infrastructure/vps/restore.sh <archivo> aistudio`. Pide escribir
   `RESTAURAR`, respalda antes el estado actual y detiene el backend mientras restaura.
4. Se pierde lo que ocurrió entre el respaldo y la restauración: avisar a docentes y alumnos.

### 6. Se pierde el VPS

1. Crear un VPS nuevo con Ubuntu 24.04 y prepararlo según [DESPLIEGUE_VPS.md](DESPLIEGUE_VPS.md),
   secciones 3 y 4, sin crear el administrador.
2. Subir el último respaldo desde la PC, en PowerShell:
   `scp -i $env:USERPROFILE\.ssh\aistudio_vps $env:USERPROFILE\AIStudio-respaldos\<último>.sql.gz aistudio@<IP-nueva>:/var/backups/aistudio/`
3. Restaurar: `bash Infrastructure/vps/restore.sh /var/backups/aistudio/<último>.sql.gz aistudio`.
4. Cambiar en GoDaddy el registro `A @` a la IP nueva.
5. En GitHub: actualizar la variable `VPS_HOST` y el secreto `VPS_KNOWN_HOSTS`
   (`ssh-keyscan -t ed25519 <IP-nueva>`), y registrar una llave de despliegue nueva (escenario 7).
6. Como el `.env` tiene secretos nuevos, todos deberán iniciar sesión otra vez.

### 7. Se filtra un secreto o una cuenta está comprometida

- **`JWT_SECRET`:** cambiarlo en `.env` (`openssl rand -hex 48`) y aplicar con `$C up -d backend`.
  **Cierra todas las sesiones**: es la única forma de hacerlo, porque las sesiones no vencen por tiempo.
- **Contraseña de MySQL:** entrar con
  `$C exec mysql sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD"'`, ejecutar
  `ALTER USER 'aistudio'@'%' IDENTIFIED BY '<nueva>';`, poner la misma en `MYSQL_PASSWORD` de
  `.env` y aplicar con `$C up -d backend`. Cambiar solo el `.env` no basta: ese valor solo se usa
  al crear la base por primera vez.
- **Llave de GitHub Actions:** borrar la línea `github-actions-aistudio` de
  `~/.ssh/authorized_keys`, lo que la anula al instante. Generar otra con
  `ssh-keygen -t ed25519 -C github-actions-aistudio`, registrarla con
  `restrict,command="/usr/local/bin/aistudio-deploy-ci"` y guardar la privada con
  `gh secret set VPS_SSH_KEY`.
- **Llave SSH personal perdida o robada:** desde la consola web de Elastika (entra como `root` con
  su contraseña; la restricción de SSH no afecta a la consola), quitar la llave vieja de
  `/home/aistudio/.ssh/authorized_keys` y agregar una nueva.
- **Cuenta de la app:** un administrador restablece su contraseña o la suspende desde la app.

### 8. Muchos intentos de acceso o tráfico anormal

- SSH ya solo acepta llaves; ver los intentos con `sudo journalctl -u ssh --since "1 hour ago"`.
- El inicio de sesión de la app limita los intentos por IP.
- Bloquear una IP: `sudo ufw insert 1 deny from <IP>`.

## Simulacros realizados

| Fecha | Prueba | Resultado |
|---|---|---|
| 2026-12-03 | `simulacro.sh`: respaldo de producción y restauración en una base aparte | Correcto. 23 tablas idénticas a producción en filas y en suma de verificación del contenido; 35 claves foráneas y 49 restricciones CHECK conservadas. Base de 1 MB, respaldo de 7 KB; 1 s en total. Hay que repetirlo con datos reales antes de la sustentación. |
| 2026-12-03 | `simulacro.sh` repetido con los datos de la suite de QA, que acababa de correr contra producción: 7 cuentas, 3 salones, 1 tarea entregada, 9 proyectos, 5 datasets ZIP y 4 entrenamientos | Correcto. 23 tablas idénticas en filas y contenido, 35 claves foráneas y 49 CHECK. Respaldo de 1,5 MB; restauración en 1 s. Luego la QA borró sus datos. |
| 2026-12-03 | Prueba de reversión: se desplegó a mano (`DEPLOY_WAIT_TIMEOUT=90 deploy.sh <commit>`) una versión rota a propósito, con un backend que no arranca en producción, desde una rama temporal ya borrada. Un monitor consultó `/api/health` cada 2 s desde fuera. | Correcto. 14:08:32 inicio y respaldo previo; 14:08:51 `deploy.sh` detecta el backend no sano (19 s); 14:09:00 reversión completa al commit `a8d9419` (28 s en total) y `deploy.sh` termina con error 1. **La API estuvo sin servicio unos 14 s** (14:08:45–14:08:59: respuestas 502 y una sin respuesta); antes y después, 200. Sin intervención manual. |

## Registro de incidentes

| Fecha | Qué pasó | Impacto | Causa | Solución |
|---|---|---|---|---|
| 2026-12-03 13:41 | El primer despliegue automático falló justo después del respaldo previo. | Ninguno: se detuvo antes de cambiar el código. | En `backup.sh`, con `pipefail`, el `ls` de la retención devolvía error cuando aún no había respaldos antiguos. | Corrección en el commit `d1a558a`. |
| 2026-12-03 13:43 | El despliegue de la corrección falló igual. | Ninguno. | El servidor ejecutó el `backup.sh` antiguo antes de descargar el nuevo. | Actualización manual única del servidor y reintento correcto. Quedó documentado en el escenario 4. |
