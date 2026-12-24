import { In, Like, Raw } from 'typeorm'
import { Identity } from '../../src/database/entity/Identity'
import { User } from '../../src/database/entity/User'
import { usersInput, usersOutput } from '../../src/schemas/admin'
import { adminProcedure } from '../../src/trpc'

const PAGE_SIZE = 50

export const users = adminProcedure.input(usersInput).output(usersOutput).query(async ({ input: { search, page } }) => {
	// `%` and `_` are common in names and e-mails, and LIKE would read them as wildcards.
	const term = `%${search.replace(/[\\%_]/g, '\\$&')}%`
	const [found, total] = await User.findAndCount({
		where: [
			{ name: Like(term) },
			{ id: Raw(column => `${column} IN (SELECT userId FROM identities WHERE email LIKE :term)`, { term }) },
		],
		order: { id: 'ASC' },
		skip: (page - 1) * PAGE_SIZE,
		take: PAGE_SIZE,
	})
	const identities = await Identity.find({ where: { userId: In(found.map(({ id }) => id)) }, order: { id: 'ASC' } })
	const identitiesOf = Map.groupBy(identities, ({ userId }) => userId)
	return { users: found.map(user => ({ ...user, identities: identitiesOf.get(user.id) ?? [] })), total, pageSize: PAGE_SIZE }
})
