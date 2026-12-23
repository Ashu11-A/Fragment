import { afterAll, beforeAll, expect, test } from 'bun:test'
import { randomUUID } from 'node:crypto'
import cookie from '@fastify/cookie'
import fastify from 'fastify'
import { oauth } from '../routes/auth/oauth'
import { config } from '../src/config'
import { dataSource, openDatabase } from '../src/database/datasource'
import { Identity } from '../src/database/entity/Identity'
import type { OAuthService } from '../src/types/account'
import { FakeOAuth, type Person } from './oauth'

const services = new FakeOAuth()
const app = fastify()

beforeAll(async () => {
	config.discord.url = `${services.url}/discord`
	config.google.url = `${services.url}/google`
	await app.register(cookie)
	await app.register(oauth)
	await openDatabase()
})

afterAll(async () => {
	await app.close()
	await services.stop()
	await dataSource.destroy()
})

/** Goes through the whole login, as a browser without a session. */
async function signIn(service: OAuthService, person: Person) {
	services.enter(service, person)
	const start = await app.inject(`/auth/${service}/login`)
	const confirmation = await fetch(start.headers.location!, { redirect: 'manual' })
	const { pathname, search } = new URL(confirmation.headers.get('location')!)
	const response = await app.inject({ url: pathname + search, cookies: { oauth: start.cookies[0]!.value } })
	return { response, session: response.cookies.find(({ name }) => name === 'session') }
}

// CRIT-3. Nothing else would warn: the login works, only in the account of another person.
test('a login with the e-mail of an account does not enter it', async () => {
	const email = `${randomUUID()}@example.com`
	const owner = await signIn('discord', { id: randomUUID(), name: 'Owner', email, verified: true })
	expect(owner.session).toBeDefined()

	const stranger = { id: randomUUID(), name: 'Stranger', email, verified: true }
	const { response, session } = await signIn('google', stranger)
	expect(session).toBeUndefined()
	expect(response.statusCode).toBe(409)
	expect(response.json().message).toContain('Entre pelo Discord e vincule o Google')
	expect(await Identity.existsBy({ service: 'google', externalId: stranger.id })).toBe(false)
})
