FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates python3 ripgrep ffmpeg && rm -rf /var/lib/apt/lists/* && npm i -g pnpm@10
WORKDIR /opt/tarea
RUN npm init -y >/dev/null && npm i --omit=dev @anthropic-ai/claude-agent-sdk@0.3.357
COPY correr.mjs .
USER node
RUN git config --global user.name Hermes && git config --global user.email hermes@users.noreply.github.com
CMD ["node", "/opt/tarea/correr.mjs"]
