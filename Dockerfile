FROM node:22-bookworm-slim

RUN npm install -g pnpm@10.8.1

WORKDIR /app
ENV CI=true

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY sdk/package.json sdk/
COPY services/common/package.json services/common/
COPY services/price/package.json services/price/
COPY services/indexer/package.json services/indexer/
COPY services/liquidator/package.json services/liquidator/
COPY services/relayer/package.json services/relayer/
COPY scripts/package.json scripts/
COPY app/package.json app/
RUN pnpm install --frozen-lockfile --filter "!@solpred/app"

COPY sdk sdk
COPY services services
COPY scripts scripts
COPY RELEASE ./

EXPOSE 8080
CMD ["pnpm", "--silent", "--filter", "@solpred/scripts", "supervise"]
