# Cloud service image for the Kubernetes cluster (games.skylar.technology).
# The website's guides, compiled from their Markdown (D-513): with the Markdown library, which stays out of the image.
FROM node:26-bookworm-slim AS guides
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY apps/cloud/src/site-docs.ts apps/cloud/src/site-docs-compile.ts ./apps/cloud/src/
COPY scripts/compile-site-docs.ts ./scripts/compile-site-docs.ts
COPY docs ./docs
RUN mkdir -p apps/cloud/public && node scripts/compile-site-docs.ts

FROM node:26-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY packages ./packages
COPY apps/cloud ./apps/cloud
# The extra-game repositories every start lists (D-098).
COPY deploy/game-repos.json ./deploy/game-repos.json
# The developer guide it serves at /llms.txt, /llms-full.txt and /docs/game-development.md (D-160), and the local
# installation runbook at /docs/local-docker.md (D-174; only that runbook, the others are about the cluster).
COPY llms.txt ./llms.txt
COPY docs/developers ./docs/developers
COPY docs/runbooks/local-docker.md ./docs/runbooks/local-docker.md
COPY docs/install ./docs/install
COPY --from=guides /app/apps/cloud/public/site-docs.json ./apps/cloud/public/site-docs.json
# Calendar version (YYYY.MM.DD.N), stamped by the deploy workflow; any other build reports "dev".
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION
ENV PORT=8081
EXPOSE 8081
# DATA_DIR in Docker: /data owned by uid 1000, so a new named volume there inherits that owner (in the cluster the
# PVC is mounted over it). Without it a fresh volume is root's and the service can't start (EACCES on /data/snapshots).
RUN mkdir -p /data && chown 1000:1000 /data
# Numeric, so the image is verifiably non-root on its own (uid 1000 is the image's 'node' user).
USER 1000:1000
CMD ["node", "apps/cloud/src/main.ts"]
