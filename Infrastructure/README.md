# Infrastructure — entornos APF2

## Desarrollo

- **MySQL** instalado en el equipo: `127.0.0.1:3306`, base `aiblockstudio`. Crear usuario específico para la aplicación cuando se implemente la BD (hito 2); la cuenta administrativa `root` no es una cuenta de aplicación recomendada.
- **Docker Compose** no es obligatorio. El servicio opcional `mariadb` usa perfil `db-container` y puerto de host 3307 para no colisionar con MySQL.

## Prueba alternativa con MariaDB en contenedor

1. Crear un archivo raíz `.env` a partir de `.env.example`, estableciendo secretos fuertes y privados para `MARIADB_ROOT_PASSWORD` y `MARIADB_APP_PASSWORD`.
2. Ejecutar `docker compose --profile db-container up -d mariadb`.
3. Apuntar `DATABASE_URL` al puerto `3307`, con el usuario y la contraseña del contenedor.
4. Nunca conectar ambos motores a la vez como si fueran una misma BD; son dos entornos separados.

No es necesario arrancar Docker para el frontend mock actual.

## Producción

La producción corre en un VPS Linux con Docker Compose: **https://aiblocks.online**. El plan anterior
de usar Plesk se reemplazó por este VPS.

- Operación diaria: [vps/README.md](vps/README.md).
- Instalación, seguridad y respaldos: [docs/DESPLIEGUE_VPS.md](../docs/DESPLIEGUE_VPS.md).
- Incidentes, recuperación y simulacros: [docs/INCIDENTES.md](../docs/INCIDENTES.md).
