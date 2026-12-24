import { z } from 'zod'
import { releaseInput } from '../../src/schemas/plugin'
import { registry } from '../../src/services/registry'
import { userProcedure } from '../../src/trpc'

export const withdraw = userProcedure.input(releaseInput).output(z.void()).mutation(({ ctx, input }) => registry.withdraw(ctx.user, input.key, input.version))
