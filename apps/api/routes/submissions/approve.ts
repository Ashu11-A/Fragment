import { z } from 'zod'
import { submissionInput } from '../../src/schemas/plugin'
import { registry } from '../../src/services/registry'
import { adminProcedure } from '../../src/trpc'

export const approve = adminProcedure.input(submissionInput).output(z.void()).mutation(({ input }) => registry.approve(input.id))
