import { z } from 'zod'
import { refuseSubmissionInput } from '../../src/schemas/plugin'
import { registry } from '../../src/services/registry'
import { adminProcedure } from '../../src/trpc'

export const refuse = adminProcedure.input(refuseSubmissionInput).output(z.void()).mutation(({ input }) => registry.refuse(input.id, input.reason))
