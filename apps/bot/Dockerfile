# The dependencies have no native code: they are installed on the platform of the builder and serve all the others.
FROM --platform=$BUILDPLATFORM oven/bun:1.4.0-slim AS build
WORKDIR /build
COPY . .
# Hoisted: a single copy of each dependency, in a folder that the files of /plugins also find.
RUN bun install --frozen-lockfile --production --linker hoisted --filter @fragment/bot
RUN mkdir /empty

# Without RUN, which would need emulation to build for another platform.
FROM oven/bun:1.4.0-slim
WORKDIR /
COPY --from=build /build/node_modules node_modules
COPY --from=build /build/packages packages
COPY --from=build /build/apps/bot apps/bot
COPY --from=build /empty /plugins
COPY --from=build --chown=bun:bun /empty /data
VOLUME /data
USER bun
CMD ["bun", "/apps/bot/src/index.ts"]
