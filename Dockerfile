FROM node:24-bookworm-slim AS builder

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:24-bookworm-slim AS runner

WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=9001

RUN apt-get update \
  && apt-get install -y --no-install-recommends gosu \
  && rm -rf /var/lib/apt/lists/* \
  && groupadd --gid 1001 renewal \
  && useradd --uid 1001 --gid 1001 --create-home --shell /usr/sbin/nologin renewal

COPY --from=builder --chown=renewal:renewal /app/.next/standalone ./
COPY --from=builder --chown=renewal:renewal /app/.next/static ./.next/static
COPY --from=builder --chown=renewal:renewal /app/public ./public
COPY --from=builder --chown=renewal:renewal /app/scripts/admin.mjs ./scripts/admin.mjs
RUN mkdir -p /app/data && chown renewal:renewal /app/data

COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh

EXPOSE 9001

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:9001/api/auth/status').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

ENTRYPOINT ["/usr/local/bin/docker-entrypoint.sh"]
CMD ["node", "server.js"]
