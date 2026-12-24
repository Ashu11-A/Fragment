import { createKeyInput, createKeyOutput } from '../../src/schemas/key'
import { keys } from '../../src/services/keys'
import { userProcedure } from '../../src/trpc'

export const create = userProcedure.input(createKeyInput).output(createKeyOutput).mutation(({ ctx, input }) => keys.create(ctx.user, input.name, input.scope))
