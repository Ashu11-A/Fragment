import { Key } from '../../src/database/entity/Key'
import { keysOutput } from '../../src/schemas/key'
import { userProcedure } from '../../src/trpc'

export const list = userProcedure.output(keysOutput).query(({ ctx }) => Key.find({ where: { userId: ctx.user.id }, order: { id: 'DESC' } }))
