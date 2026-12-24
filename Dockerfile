FROM node:22-alpine
WORKDIR /app
COPY package.json server.js ./
COPY public ./public
COPY skills ./skills
COPY lib ./lib
# Railway mounts the volume over /data at runtime (root-owned), hiding the
# build-time chown. Start as root, fix /data ownership, then drop to node.
RUN apk add --no-cache su-exec && mkdir -p /data && chown -R node:node /app /data
ENV NODE_ENV=production PORT=3000 DATA_FILE=/data/nexus-hosted.json
EXPOSE 3000
CMD ["sh", "-c", "mkdir -p /data && chown -R node:node /data 2>/dev/null || true; exec su-exec node node server.js"]
