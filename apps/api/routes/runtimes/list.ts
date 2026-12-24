import { Runtime } from '../../src/database/entity/Runtime'
import { runtimesOutput } from '../../src/schemas/runtime'
import { adminProcedure } from '../../src/trpc'

/** The newest one first. */
export const list = adminProcedure.output(runtimesOutput).query(() => Runtime.find({ order: { id: 'DESC' } }))
