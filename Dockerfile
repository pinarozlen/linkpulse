FROM node:26-bookworm-slim AS development
WORKDIR /app
# Watch only src: reinstalling packages must not restart the server mid-install.
CMD ["node", "--watch-path=src", "src/server.ts"]
