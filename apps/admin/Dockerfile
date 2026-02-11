FROM node:20-alpine AS base
WORKDIR /app
COPY package.json package-lock.json* ./
COPY apps/admin/package.json apps/admin/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY tsconfig.base.json tsconfig.base.json
COPY packages/shared/tsconfig.json packages/shared/tsconfig.json
COPY apps/admin/tsconfig.json apps/admin/tsconfig.json
RUN npm install

COPY apps/admin apps/admin
COPY packages/shared packages/shared

RUN npm run -w packages/shared build
RUN npm run -w apps/admin build

FROM node:20-alpine
WORKDIR /app
COPY --from=base /app/node_modules ./node_modules
COPY --from=base /app/apps/admin .
ENV NODE_ENV=production
EXPOSE 3002
CMD ["node", "node_modules/next/dist/bin/next", "start", "-p", "3002"]