FROM node:26-bookworm-slim AS development
WORKDIR /app
CMD ["node", "--watch", "src/server.ts"]
