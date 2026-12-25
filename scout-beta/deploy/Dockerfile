# Build from the repository root:  docker build -f scout-beta/deploy/Dockerfile -t volleyscout .
FROM node:22-alpine
ENV NODE_ENV=production SCOUT_DB=/data/scout.sqlite SCOUT_BIND=0.0.0.0 PORT=8787
WORKDIR /app
COPY scout-beta/server/server.cjs scout-beta/server/
COPY scout-beta/rebuild/index.html scout-beta/rebuild/manifest.webmanifest scout-beta/rebuild/icon.svg scout-beta/rebuild/apple-touch-icon.png scout-beta/rebuild/icon-192.png scout-beta/rebuild/icon-512.png scout-beta/rebuild/engine.js scout-beta/rebuild/match.js scout-beta/rebuild/
COPY scout-beta/rebuild/review-demo.mp4 scout-beta/rebuild/review-demo.webm scout-beta/rebuild/
COPY scout-beta/rebuild/sw*.js scout-beta/rebuild/
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD node -e "fetch('http://127.0.0.1:8787/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node","--disable-warning=ExperimentalWarning","scout-beta/server/server.cjs","serve"]
