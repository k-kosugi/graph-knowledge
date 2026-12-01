FROM node:22-alpine AS build
WORKDIR /src
COPY frontend/package.json frontend/package-lock.json frontend/
RUN npm --prefix frontend ci
COPY frontend frontend
COPY infra/ontology infra/ontology
RUN npm --prefix frontend run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=8080
COPY api/package.json api/package-lock.json ./
RUN npm ci --omit=dev
COPY api/server.mjs .
COPY --from=build /src/frontend/dist public
USER node
EXPOSE 8080
CMD ["node", "server.mjs"]
