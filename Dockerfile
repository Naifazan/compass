# syntax=docker/dockerfile:1

# ---- build: install from the committed lockfile, compile the frontend ----
FROM oven/bun:1 AS build
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

# ---- runtime: Node serves the API and the built frontend ----
FROM node:24-bookworm-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/tsconfig.json ./tsconfig.json
COPY --from=build /app/firebase-applet-config.json ./firebase-applet-config.json
COPY --from=build /app/server.ts ./server.ts
COPY --from=build /app/server ./server
COPY --from=build /app/src ./src
COPY --from=build /app/db ./db
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/dist ./dist

RUN chmod +x ./scripts/docker-entrypoint.sh \
    && chown -R node:node /app
USER node

EXPOSE 3000
CMD ["./scripts/docker-entrypoint.sh"]
