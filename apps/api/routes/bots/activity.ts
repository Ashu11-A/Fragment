import { activityEvent, activityInput, eventsOf } from '../../src/schemas/feed'
import { feed } from '../../src/services/feed'
import { botProcedure } from '../../src/trpc'

export const activity = botProcedure
	.input(activityInput)
	.output(eventsOf(activityEvent))
	.subscription(({ ctx, input, signal }) => feed.activity(ctx.bot.id, input.lastEventId, signal))
