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
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/packages/shared ./packages/shared
COPY --from=build /app/web ./web
WORKDIR /app/web
USER node
EXPOSE 3000
CMD ["npm", "start"]
