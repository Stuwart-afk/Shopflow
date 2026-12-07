FROM node:22-alpine AS build

WORKDIR /app

# Prisma config requires DATABASE_URL during client generation; Compose supplies
# the real PostgreSQL URL at runtime.
ENV DATABASE_URL=postgresql://shopflow:build_placeholder@localhost:5432/shopflow?schema=public

COPY backend/package*.json ./
RUN npm ci

COPY backend/tsconfig*.json ./
COPY backend/nest-cli.json ./
COPY backend/prisma.config.ts ./
COPY backend/prisma ./prisma
COPY backend/src ./src
COPY shopflow-openapi.yaml /shopflow-openapi.yaml

RUN npx prisma generate
RUN npm run build

FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/package*.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/prisma.config.ts ./prisma.config.ts
COPY --from=build /shopflow-openapi.yaml /shopflow-openapi.yaml

EXPOSE 3001

CMD ["sh", "-c", "export SHOPFLOW_METRICS_TOKEN=$(cat /run/secrets/shopflow_metrics_token) && npx prisma migrate deploy && node dist/main.js"]
