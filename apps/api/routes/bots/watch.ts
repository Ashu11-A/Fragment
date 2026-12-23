import { eventsOf, watchEvent } from '../../src/schemas/feed'
import { feed } from '../../src/services/feed'
import { botProcedure } from '../../src/trpc'

export const watch = botProcedure.output(eventsOf(watchEvent)).subscription(({ ctx, signal }) => feed.watch(ctx.bot, signal))
