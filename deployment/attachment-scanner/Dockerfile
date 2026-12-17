FROM node:22-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update \
    && apt-get install -y --no-install-recommends clamav-daemon clamav-freshclam ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.mjs ./server.mjs
COPY clamd.conf /etc/clamav/clamd.conf
COPY start.sh /usr/local/bin/start-attachment-scanner
RUN chmod 0755 /usr/local/bin/start-attachment-scanner \
    && mkdir -p /run/clamav /var/lib/clamav \
    && chown -R clamav:clamav /run/clamav /var/lib/clamav

ENV NODE_ENV=production PORT=8080 CLAMD_HOST=127.0.0.1 CLAMD_PORT=3310
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=300s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["/usr/local/bin/start-attachment-scanner"]
