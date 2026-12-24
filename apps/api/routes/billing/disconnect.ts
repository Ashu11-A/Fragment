import { z } from 'zod'
import { sellers } from '../../src/services/sellers'
import { userProcedure } from '../../src/trpc'

export const disconnect = userProcedure.output(z.void()).mutation(({ ctx }) => sellers?.disconnect(ctx.user.id))
