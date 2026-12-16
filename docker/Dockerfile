# Build context: repository root.

FROM --platform=$BUILDPLATFORM node:24-slim AS build

ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH
RUN corepack enable

WORKDIR /repo

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch

COPY . .
RUN pnpm install --offline --frozen-lockfile && pnpm build


FROM node:24-slim AS runtime

ENV NODE_ENV=production PORT=3100

WORKDIR /app

COPY --from=build /repo/apps/api/dist apps/api/dist
COPY --from=build /repo/apps/web/dist apps/web/dist
COPY --from=build /repo/packages/db/migrations packages/db/migrations
COPY docker/healthcheck.mjs ./

USER node
EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD ["node", "healthcheck.mjs"]

CMD ["node", "apps/api/dist/main.js"]
