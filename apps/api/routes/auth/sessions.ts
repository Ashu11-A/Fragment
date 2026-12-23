import { MoreThan } from 'typeorm'
import { Session } from '../../src/database/entity/Session'
import { sessionsOutput } from '../../src/schemas/account'
import { userProcedure } from '../../src/trpc'

export const sessions = userProcedure.output(sessionsOutput).query(async ({ ctx }) => {
	const open = await Session.find({ where: { userId: ctx.user.id, expiresAt: MoreThan(new Date()) }, order: { id: 'DESC' } })
	return open.map(session => ({ ...session, current: session.id === ctx.session.id }))
})
