# One container for the game: builds the React client, compiles the server,
# and runs the server, which delivers both the game's pages and its /api.

FROM node:20-slim AS build
WORKDIR /app
COPY client/package.json client/package-lock.json client/
RUN cd client && npm ci
COPY server/package.json server/package-lock.json server/
RUN cd server && npm ci
COPY client client
COPY server server
RUN cd client && npm run build
RUN cd server && npm run build && npm prune --omit=dev

FROM node:20-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/server/package.json server/package.json
COPY --from=build /app/server/node_modules server/node_modules
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/client/dist client/dist
WORKDIR /app/server
EXPOSE 8787
CMD ["node", "dist/index.js"]
