FROM oven/bun:1.4.0-slim AS source
WORKDIR /build
COPY . .

FROM source AS dashboard
RUN bun install --frozen-lockfile --filter @fragment/dashboard
RUN bun run --cwd apps/dashboard build

FROM source AS api
RUN bun install --frozen-lockfile --production --linker hoisted --filter @fragment/api

FROM oven/bun:1.4.0-slim
# Bun reads the decorator flags from the tsconfig.json of this folder.
WORKDIR /apps/api
COPY --from=api /build/node_modules /node_modules
COPY --from=api /build/packages /packages
COPY --from=api /build/tsconfig.base.json /
COPY --from=api /build/apps/api .
COPY --from=dashboard /build/apps/dashboard/dist /apps/dashboard/dist
RUN install -d -o bun -g bun /data
VOLUME /data
USER bun
CMD ["bun", "index.ts"]
