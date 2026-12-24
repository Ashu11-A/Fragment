import { Rollout } from '../../src/database/entity/Rollout'
import { rolloutOutput } from '../../src/schemas/runtime'
import { adminProcedure } from '../../src/trpc'

export const rollout = adminProcedure.output(rolloutOutput).query(() => Rollout.findOne({ where: {}, order: { id: 'DESC' }, relations: { failedBot: true } }))
