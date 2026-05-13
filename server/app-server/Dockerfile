FROM node:22-alpine

WORKDIR /app

RUN corepack enable && corepack prepare pnpm@latest --activate

COPY package.json pnpm-lock.yaml* ./
COPY .npmrc* ./

RUN pnpm install --frozen-lockfile

COPY . .

# Generate Prisma client
RUN pnpm exec prisma generate

# Build TypeScript
RUN pnpm build

EXPOSE 4000

CMD ["node", "dist/server.js"]
