import { z } from 'zod'
import { memoryInput } from '../../src/schemas/bot'
import { capacity } from '../../src/services/capacity'
import { botProcedure } from '../../src/trpc'

/** The new generation recreates the container with the new memory. */
export const setMemory = botProcedure.input(memoryInput).output(z.void()).mutation(({ ctx, input }) => capacity.setMemory(ctx.bot, input.memoryMb))
