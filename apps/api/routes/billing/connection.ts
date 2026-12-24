import { connectionOutput } from '../../src/schemas/billing'
import { sellers } from '../../src/services/sellers'
import { userProcedure } from '../../src/trpc'

export const connection = userProcedure.output(connectionOutput).query(async ({ ctx }) => await sellers?.current(ctx.user.id) ?? null)
