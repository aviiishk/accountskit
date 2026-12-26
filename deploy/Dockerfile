# One image for the five programs: website, customer app, admin app, API and worker. compose.yml starts each one with its
# own command and only the settings it needs. The image holds no secret.
#
#   docker build -f deploy/Dockerfile --build-arg NEXT_PUBLIC_SITE_URL=... --build-arg NEXT_PUBLIC_APP_URL=... .
FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# First only what decides about the packages: then a new release does not download them again.
COPY package.json package-lock.json ./
COPY apps/admin/package.json apps/admin/
COPY apps/api/package.json apps/api/
COPY apps/app/package.json apps/app/
COPY apps/website/package.json apps/website/
COPY apps/worker/package.json apps/worker/
COPY packages/accounting/package.json packages/accounting/
COPY packages/auth/package.json packages/auth/
COPY packages/config/package.json packages/config/
COPY packages/contracts/package.json packages/contracts/
COPY packages/database/package.json packages/database/
COPY packages/design-tokens/package.json packages/design-tokens/
COPY packages/files/package.json packages/files/
COPY packages/integrations/package.json packages/integrations/
COPY packages/jobs/package.json packages/jobs/
COPY packages/observability/package.json packages/observability/
COPY packages/platform-core/package.json packages/platform-core/
COPY packages/ui/package.json packages/ui/
RUN npm ci --no-audit --no-fund --fetch-timeout=60000 --fetch-retries=5
COPY . .
# These three are public. The website's pages are made now, so changing them needs a new image.
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_APP_URL
ARG NEXT_PUBLIC_CONTACT_EMAIL
RUN npm run build && npm prune --omit=dev --no-audit --no-fund && rm -rf apps/*/.next/cache

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app .
# The programs cannot change their own files. `node` is an ordinary user without rights.
USER node
CMD ["node", "apps/api/src/main.ts"]
