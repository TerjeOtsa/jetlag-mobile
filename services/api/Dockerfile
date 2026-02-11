FROM node:20-bullseye-slim AS base
WORKDIR /app
COPY package.json package-lock.json* ./
COPY packages/shared/package.json packages/shared/package.json
COPY services/api/package.json services/api/package.json
COPY tsconfig.base.json tsconfig.base.json
COPY packages/shared/tsconfig.json packages/shared/tsconfig.json
COPY services/api/tsconfig.json services/api/tsconfig.json
RUN npm install

COPY packages/shared packages/shared
COPY services/api services/api

RUN npm run -w services/api prisma:generate
RUN npm run -w packages/shared build
RUN npm run -w services/api build

FROM node:20-bullseye-slim
WORKDIR /app
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/services/api ./services/api
COPY --from=base /app/packages/shared ./packages/shared
ENV NODE_ENV=production
CMD ["node", "services/api/dist/src/main.js"]
