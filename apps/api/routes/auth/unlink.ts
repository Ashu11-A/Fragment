import { z } from 'zod'
import { oauthService } from '../../src/schemas/account'
import { accounts } from '../../src/services/accounts'
import { userProcedure } from '../../src/trpc'

export const unlink = userProcedure.input(z.object({ service: oauthService })).output(z.void()).mutation(({ ctx, input }) => accounts.unlink(ctx.user.id, input.service))
