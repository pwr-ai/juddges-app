# ==============================================================================
# Unified Frontend Dockerfile with Multi-Stage Build
# ==============================================================================
# This Dockerfile supports both development and production builds using targets:
#   - development: Hot reload, npm run dev, port 3000
#   - production: Optimized standalone build, port 3006
#
# Usage:
#   Development: docker build --target development -t frontend:dev .
#   Production:  docker build --target production --build-context release-notes=../release-notes -t frontend:prod .
# ==============================================================================

# ==============================================================================
# Release notes (#879)
# ==============================================================================
# /changelog reads the repo-root release-notes/ directory, which is outside this
# build context (./frontend). Supply it as a named build context:
#   docker build --build-context release-notes=../release-notes ...
# (docker-compose.yml: additional_contexts; scripts/build_and_push_prod.sh).
# Without it this stage is empty and the builder stage fails the build
# instead of shipping a /changelog that silently renders "No release notes yet".
FROM scratch AS release-notes

# ==============================================================================
# Base Stage - Common Setup
# ==============================================================================
FROM node:24.11-alpine AS base
WORKDIR /app

# ==============================================================================
# Development Target
# ==============================================================================
FROM base AS development

# Use the existing 'node' user which has UID 1000
# This matches the host user UID for proper file permissions in development

# Copy package files
COPY package.json package-lock.json* ./

# Install dependencies as root, then fix ownership
RUN npm install --legacy-peer-deps && \
    chown -R node:node /app

# Copy the rest of the application
COPY --chown=node:node . .

# Create .next directory
RUN mkdir -p .next && chown -R node:node .next

# Switch to node user for runtime
USER node

# Expose the port Next.js runs on
EXPOSE 3000

# Run Next.js in development mode
CMD ["npm", "run", "dev"]

# ==============================================================================
# Dependencies Stage - Production Dependencies Only
# ==============================================================================
FROM base AS deps

# Copy package files
COPY package*.json ./

# Install dependencies from lockfile for production reproducibility
# npm ci is preferred over npm install for production builds:
# - Faster, reliable, reproducible builds using package-lock.json
# - Automatically removes node_modules before installing
# Development uses npm install for flexibility with dependency resolution
RUN npm ci --legacy-peer-deps

# ==============================================================================
# Builder Stage - Production Build
# ==============================================================================
FROM base AS builder

# Copy dependencies from deps stage
COPY --from=deps /app/node_modules ./node_modules

# Copy application files
COPY . .

# Release notes are read while `next build` prerenders /changelog (force-static)
# and /changelog/[version] (generateStaticParams), so they must exist here, not
# only in the production stage. Fail early rather than bake an empty page.
COPY --from=release-notes / /app/release-notes
RUN ls /app/release-notes/prod-v*.md >/dev/null 2>&1 || \
    { echo "ERROR: no release-notes/prod-v*.md in the image; pass --build-context release-notes=<repo>/release-notes" >&2; exit 1; }
ENV CHANGELOG_DIR=/app/release-notes

# Build arguments for Next.js public environment variables.
# They only seed the inline baseline in prerendered HTML; the running
# container's values win at request time via /runtime-env.js and the
# computed lookups in lib/env/server.ts, so the image works without them.
# Release builds leave NEXT_PUBLIC_API_BASE_URL empty: no browser code reads
# it, and a dev value would land in every prerendered page (#578).
ARG NEXT_PUBLIC_API_BASE_URL
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY

# Expose build args to the `next build` process (baseline only, see above)
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL
ENV NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY

# Sentry source-map upload (#194). The release name and org/project are not
# secret; the auth token is mounted as a BuildKit secret so it never lands in
# a layer or in `docker history`. Without the secret (or without org/project)
# next.config.ts skips the upload and the build still succeeds.
ARG SENTRY_RELEASE
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ENV SENTRY_RELEASE=$SENTRY_RELEASE
ENV SENTRY_ORG=$SENTRY_ORG
ENV SENTRY_PROJECT=$SENTRY_PROJECT

# Build the application with optimizations
ENV NEXT_TELEMETRY_DISABLED=1
RUN --mount=type=secret,id=sentry_auth_token,required=false \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" \
    npm run build

# Guard (#879): the prerendered /changelog must contain release entries.
RUN grep -Eq "/changelog/v[0-9]+" .next/server/app/changelog.html || \
    { echo "ERROR: prerendered /changelog has no release entries" >&2; exit 1; }

# Guard (#578): refuse an image whose browser-facing output (client chunks,
# prerendered HTML/RSC) points at localhost/127.0.0.1 -- in a visitor's browser
# that is their own machine. Catches dev .env values passed as the build args
# above. Pass --build-arg ALLOW_LOCAL_ORIGINS=1 only for an image that will
# never leave this machine.
ARG ALLOW_LOCAL_ORIGINS=0
RUN if [ "$ALLOW_LOCAL_ORIGINS" = "1" ]; then \
      echo "WARNING: ALLOW_LOCAL_ORIGINS=1, skipping the local-origin guard"; \
    else \
      node scripts/assert-no-local-origins.js .next; \
    fi

# ==============================================================================
# Production Target - Optimized Runtime
# ==============================================================================
FROM node:24.11-alpine AS production

# Create a non-root user for security
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nextjs -u 1001

WORKDIR /app

# Set production environment variables
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Release name for the server/edge SDKs and /runtime-env.js (#194).
ARG SENTRY_RELEASE
ENV SENTRY_RELEASE=$SENTRY_RELEASE

# Copy only production dependencies (optimization)
COPY --from=deps --chown=nextjs:nodejs /app/node_modules ./node_modules

# Copy necessary files from builder stage
# Copy the standalone server files from the nested app directory
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone/app/server.js ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone/app/package.json ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone/app/.next ./.next
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone/app/node_modules ./node_modules
# Copy static files
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Copy public files
COPY --from=builder --chown=nextjs:nodejs /app/public ./public

# Release notes for /changelog, its RSS feed and /changelog/[version]
# (read at runtime via CHANGELOG_DIR, see lib/changelog.ts).
COPY --from=builder --chown=nextjs:nodejs /app/release-notes /app/release-notes
ENV CHANGELOG_DIR=/app/release-notes

# Copy the entrypoint. It exports the runtime NEXT_PUBLIC_* values (with
# defaults) for the server process; the browser receives them from the
# /runtime-env.js route handler, so no files in .next are patched at start.
COPY --chown=nextjs:nodejs docker-entrypoint.sh ./
RUN chmod +x docker-entrypoint.sh

# Switch to non-root user for security
USER nextjs

# Expose the port the app runs on
EXPOSE 3006

# Start the application using the entrypoint script
# The entrypoint generates runtime config, then starts Next.js server
ENTRYPOINT ["./docker-entrypoint.sh"]
CMD ["node", "server.js"]
