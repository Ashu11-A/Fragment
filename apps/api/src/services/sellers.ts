import type { FastifyBaseLogger } from 'fastify'
import { LessThan } from 'typeorm'
import { Connection } from '../database/entity/billing/Connection'
import type { Session } from '../database/entity/Session'
import { callbackQuery } from '../schemas/account'
import { LoginError, random } from './accounts'
import { mercadopago } from './mercadopago'
import { vault } from './vault'

const RENEWAL_MS = 30 * 24 * 60 * 60 * 1000

/** Mercado Pago accounts of the creators, which receive the sales. */
class Sellers {
	constructor(private readonly gateway: NonNullable<typeof mercadopago>) {}

	/** `flow` goes in a cookie, so that only this browser and this session can finish what they started. */
	start(session: Session) {
		const state = random()
		return { address: this.gateway.authorize(state), flow: `${session.id}.${state}` }
	}

	/** Checks the return of Mercado Pago against the `flow` of the browser and saves the account. */
	async finish(session: Session, flow: string | undefined, query: unknown) {
		const { data } = callbackQuery.safeParse(query)
		if (!data || flow !== `${session.id}.${data.state}`) throw new LoginError('expired')
		if (!data.code) throw new LoginError('cancelled')
		const { externalId, ...tokens } = await this.gateway.exchange(data.code).catch(cause => {
			throw new LoginError('unavailable', { cause })
		})
		// Another account gets another row, because the older sales still need the one that received them.
		await Connection.upsert({
			userId: session.userId,
			externalId,
			...encrypt(tokens),
			lost: false,
			disconnectedAt: null,
			connectedAt: () => 'CURRENT_TIMESTAMP(6)',
		}, ['externalId', 'userId'])
	}

	/** The last account connected, also when it is lost. Null after a disconnection, because an older account must not receive the sales. */
	async current(userId: number) {
		const connection = await Connection.findOne({ where: { userId }, order: { connectedAt: 'DESC' } })
		return connection?.disconnectedAt ? null : connection
	}

	/** Stops the next sales. The account stays saved, because the older sales still need it. */
	async disconnect(userId: number) {
		const connection = await this.current(userId)
		if (connection) await Connection.update(connection.id, { disconnectedAt: new Date() })
	}

	/** The account that receives the next sales, or null when there is none to receive them. */
	async receiver(userId: number) {
		const connection = await this.current(userId)
		return connection && !connection.lost && connection.expiresAt > new Date() ? connection : null
	}

	/** Renews the tokens close to the end, those of the older and disconnected accounts included. */
	async renew(log: FastifyBaseLogger) {
		const connections = await Connection.findBy({ lost: false, expiresAt: LessThan(new Date(Date.now() + RENEWAL_MS)) })
		for (const connection of connections) {
			await this.renewTokens(connection).catch(error => log.error(error))
		}
	}

	private async renewTokens({ id, refreshToken }: Connection) {
		const tokens = await this.gateway.renew(vault.decrypt(refreshToken))
		const values = tokens ? encrypt(tokens) : { lost: true }
		// The creator can connect again during the renewal, and those tokens are newer.
		await Connection.update({ id, refreshToken }, values)
	}
}

function encrypt({ accessToken, refreshToken, expiresAt }: Pick<Connection, 'accessToken' | 'refreshToken' | 'expiresAt'>) {
	return { accessToken: vault.encrypt(accessToken), refreshToken: vault.encrypt(refreshToken), expiresAt }
}

/** Undefined when Mercado Pago is not offered. */
export const sellers = mercadopago && new Sellers(mercadopago)
