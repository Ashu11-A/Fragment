import { TRPCError } from '@trpc/server'
import { Key } from '../database/entity/Key'
import type { User } from '../database/entity/User'
import type { KeyScope } from '../types/plugin'
import { hash, random } from './accounts'

/** Credentials of the CLI and of the CI. */
class Keys {
	/** The answer is the only place with the key itself. */
	async create(user: User, name: string, scope: KeyScope) {
		if (scope === 'runtime:publish' && !user.admin) {
			throw new TRPCError({ code: 'FORBIDDEN', message: 'Só um administrador pode criar uma chave que publica versões do bot.' })
		}
		const key = random()
		const { id } = await Key.save({ name, scope, tokenHash: hash(key), userId: user.id })
		return { id, key }
	}

	/** Owner of the key in an `Authorization: Bearer <key>` header, which has to be of the `scope`. */
	async authenticate(authorization: string | undefined, scope: KeyScope) {
		const token = authorization?.match(/^Bearer (.+)$/i)?.[1]
		const key = token && await Key.findOne({ where: { tokenHash: hash(token) }, relations: { user: true } })
		if (!key) throw new TRPCError({ code: 'UNAUTHORIZED', message: 'A chave não é válida ou foi revogada.' })
		if (key.scope !== scope) throw new TRPCError({ code: 'FORBIDDEN', message: `Esta chave não tem o escopo ${scope}.` })
		return key.user
	}
}

export const keys = new Keys()
