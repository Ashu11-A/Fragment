FROM oven/bun:1.4.0-slim AS build
WORKDIR /build
COPY . .
# Hoisted: a single copy of each dependency, in a folder that the files of /plugins also find.
RUN bun install --frozen-lockfile --production --linker hoisted --filter @fragment/bot

FROM oven/bun:1.4.0-slim
WORKDIR /
COPY --from=build /build/node_modules node_modules
COPY --from=build /build/packages packages
COPY --from=build /build/apps/bot apps/bot
RUN install -d /plugins && install -d -o bun -g bun /data
VOLUME /data
USER bun
CMD ["bun", "/apps/bot/src/index.ts"]
