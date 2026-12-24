# Build from the project root:  docker build -f web/Dockerfile .
FROM node:22-alpine AS build
WORKDIR /app
# Packages first: this slow step is only redone when the package list changes, not on every code change.
COPY packages/shared/package.json ./packages/shared/
COPY web/package.json web/package-lock.json ./web/
# slow or unsteady internet: wait longer for each download, retry it, and if a download still drops, try again
ENV npm_config_fetch_retries=6 npm_config_fetch_retry_mintimeout=20000 npm_config_fetch_retry_maxtimeout=180000 npm_config_fetch_timeout=900000
RUN --mount=type=cache,target=/root/.npm cd web && \
    (npm ci --prefer-offline --no-audit --no-fund || (sleep 10 && npm ci --prefer-offline --no-audit --no-fund) || (sleep 30 && npm ci --prefer-offline --no-audit --no-fund))
COPY packages/shared ./packages/shared
COPY web ./web
# Next.js keeps a build cache between builds, so a small change builds faster
RUN --mount=type=cache,target=/app/web/.next/cache cd web && npm run build

FROM node:22-alpine
ENV NODE_ENV=production HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
# Only the standalone server (about 1,600 files) goes into the image, not the whole node_modules
# (tens of thousands of files), which took hours to save on a slow hard disk and could fail.
COPY --from=build --chown=node /app/web/.next/standalone ./
COPY --from=build --chown=node /app/web/public ./web/public
COPY --from=build --chown=node /app/web/.next/static ./web/.next/static
WORKDIR /app/web
USER node
EXPOSE 3000
CMD ["node", "server.js"]
