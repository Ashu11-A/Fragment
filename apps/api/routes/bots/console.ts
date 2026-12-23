import { consoleEvent, consoleInput, eventsOf } from '../../src/schemas/feed'
import { feed } from '../../src/services/feed'
import { botProcedure } from '../../src/trpc'

export const output = botProcedure
	.input(consoleInput)
	.output(eventsOf(consoleEvent))
	.subscription(({ ctx, input, signal }) => feed.console(ctx.bot.id, input.lastEventId, signal))
