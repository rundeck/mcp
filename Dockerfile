# syntax=docker/dockerfile:1
# ── Stage 1: build ────────────────────────────────────────────────────────────
FROM node:24-alpine AS builder
WORKDIR /app

# Install all deps (dev included — TypeScript compiler needed for build)
# Skip postinstall to avoid downloading docs during image build
# .npmrc points the registry at a private Cloudsmith mirror; package-lock.json's
# "resolved" URLs point there too, so it must be present for `npm ci` to work.
# External/OSS builders won't have CLOUDSMITH_NPM_TOKEN — in that case drop
# both files and fall back to a plain `npm install` against the public
# registry (still pinned by the deps in package.json, just not lockfile-exact).
# CAUTION: BuildKit's cache key for this RUN does not include the secret's
# value/presence. If you build once without the token (e.g. to test the
# fallback) and then rebuild WITH it on the same machine, Docker can silently
# reuse the cached tokenless layer instead of re-running `npm ci` — pass
# --no-cache whenever you've just toggled whether the token is provided.
COPY package*.json .npmrc ./
RUN --mount=type=secret,id=cloudsmith_token sh -c '\
    CLOUDSMITH_NPM_TOKEN="$(cat /run/secrets/cloudsmith_token 2>/dev/null || true)"; \
    if [ -z "$CLOUDSMITH_NPM_TOKEN" ]; then \
      echo "No CLOUDSMITH_NPM_TOKEN provided — falling back to the public npm registry"; \
      rm -f .npmrc package-lock.json; \
      npm install --ignore-scripts; \
    else \
      CLOUDSMITH_NPM_TOKEN="$CLOUDSMITH_NPM_TOKEN" npm ci --ignore-scripts; \
    fi'

# Compile TypeScript
COPY tsconfig.json ./
COPY src/ ./src/
# Bakes the release version into the User-Agent header (src/tools/api.ts's
# USER_AGENT constant). Passed as --build-arg by CI on tagged builds; stays
# "SNAPSHOT" otherwise (default below, and on any build that doesn't pass it).
ARG RUNDECK_MCP_VERSION=SNAPSHOT
RUN sed -i "s/rundeck-mcp\/SNAPSHOT/rundeck-mcp\/${RUNDECK_MCP_VERSION}/" src/tools/api.ts
RUN npm run build

# Prune to production deps only
RUN npm prune --omit=dev

# ── Stage 2: production image ─────────────────────────────────────────────────
FROM node:24-alpine AS production
WORKDIR /app

# git is used by the entrypoint for a sparse partial clone of Rundeck docs,
# skipping the media-heavy .vuepress/public tree (~4s/~2MB vs ~35s/~200MB
# for the old full tarball download)
# procps provides pgrep, used by the HEALTHCHECK
RUN apk add --no-cache git procps

# Copy build artifacts and pruned production dependencies
COPY --from=builder /app/dist            ./dist
COPY --from=builder /app/node_modules    ./node_modules
COPY --from=builder /app/package.json    ./package.json

# Copy the entrypoint script
COPY docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

# Use the built-in non-root user from node:alpine (node, UID 1000)
RUN chown -R node:node /app
USER node

ENV NODE_ENV=production \
    RUNDECK_API_VERSION=59

# Verify the stdio server process is still running
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
    CMD pgrep -f "[d]ist/index\\.js" || exit 1

# stdio transport — the MCP client launches this container and pipes stdin/stdout
ENTRYPOINT ["./docker-entrypoint.sh"]

# ── Target: local-otel ───────────────────────────────────────────────────────
# Runlayer (and some MCP clients) do not forward OTEL_* into docker run. This
# target reuses the production image with OTLP metrics enabled for a collector
# Default endpoint uses host.docker.internal (Runlayer/docker bridge — MCP is not on
# rundeck-envs-network). Collector must publish host port 4317 (docker/monitoring).
# Same-network compose: --build-arg OTEL_COLLECTOR_ENDPOINT=http://otel-collector:4317
#
#   docker build --target local-otel -t rundeck/mcp-ci:latest .
#
# Do not publish this target to Docker Hub — it is for local testing only.
FROM production AS local-otel

ARG OTEL_COLLECTOR_ENDPOINT=http://host.docker.internal:4317

ENV OTEL_SERVICE_NAME=rundeck-mcp \
    OTEL_METRICS_EXPORTER=otlp \
    OTEL_EXPORTER_OTLP_PROTOCOL=grpc \
    OTEL_EXPORTER_OTLP_ENDPOINT=${OTEL_COLLECTOR_ENDPOINT} \
    OTEL_METRIC_EXPORT_INTERVAL=60000

# ── Default target ───────────────────────────────────────────────────────────
# Must stay LAST: `docker build` without --target builds the final stage, and
# release/smoke-test builds rely on that being the telemetry-free production image.
FROM production AS release
