# Frontend de AI Studio para el VPS: se compila con Vite y lo sirve Caddy
# (ver Infrastructure/vps/README.md). El Caddyfile se monta desde docker-compose.prod.yml.
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Dirección pública de la API, por ejemplo https://aiblocks.online/api
ARG VITE_API_URL
RUN test -n "$VITE_API_URL" || (echo "Falta VITE_API_URL" && exit 1)
ENV VITE_API_URL=$VITE_API_URL
RUN npm run build

FROM caddy:2.10-alpine
COPY --from=build /app/dist /srv
