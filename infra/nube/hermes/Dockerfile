# Hermes (agente y web) para el servidor propio. Se construye allá mismo, con el paquete de subir-hermes.sh.
FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates ripgrep && rm -rf /var/lib/apt/lists/* && npm i -g pnpm@10.20.0
WORKDIR /app
COPY codigo/package.json codigo/pnpm-lock.yaml codigo/pnpm-workspace.yaml ./
COPY codigo/packages/shared/package.json packages/shared/
COPY codigo/apps/agent/package.json apps/agent/
COPY codigo/apps/web/package.json apps/web/
RUN pnpm install --frozen-lockfile --filter @hermes/agent... --filter @hermes/web...
COPY codigo/ ./
ARG NEXT_PUBLIC_HERMES_API_KEY NEXT_PUBLIC_HERMES_OWNER_NAME
ENV NEXT_PUBLIC_HERMES_NUBE=on NEXT_PUBLIC_HERMES_URL=http://localhost:8650 NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter @hermes/web build && rm -rf apps/web/.next/cache
# Los datos viven fuera de la imagen: HOME=/datos y .data apunta allá.
RUN ln -s /datos/data /app/.data
ENV HOME=/datos HERMES_NUBE=on HERMES_PORT=8650 HERMES_JOBS=off HERMES_HUB=off MACHINE_NAME=nube VAULT_PATH=/datos/notas TZ=America/Bogota \
    HERMES_GESTURES=off HERMES_BROWSER_AGENT=off HERMES_SALA=off HERMES_ESTACION=off HERMES_RULOVIEW=off HERMES_VISION=off HERMES_UPWORK=off HERMES_COPILOT=off HERMES_LEARNING=off
USER node
