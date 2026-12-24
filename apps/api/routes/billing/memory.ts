import { memoryOutput } from '../../src/schemas/billing'
import { entitlements } from '../../src/services/entitlements'
import { userProcedure } from '../../src/trpc'

/** For the creation of a bot. An existing one has the memory of its owner in `bots.get`. */
export const memory = userProcedure.output(memoryOutput).query(({ ctx }) => entitlements.memoryOf(ctx.user.id))
