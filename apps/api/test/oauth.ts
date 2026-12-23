import { createHash, randomUUID } from 'node:crypto'
import { parseArgs } from 'node:util'

type Service = 'discord' | 'google'

export interface Person {
	id: string
	name: string
	email: string
	verified: boolean
}

interface Grant {
	service: Service
	person: Person
	redirectUri: string
	challenge: string
}

const refuse = (error: string, status = 400) => Response.json({ error }, { status })

/** Discord and Google logins in memory. Point `DISCORD_OAUTH_URL` at `<url>/discord` and `GOOGLE_OAUTH_URL` at `<url>/google`. */
export class FakeOAuth {
	/** Who is signed in to each service. The login page confirms at once in their name. */
	private readonly people = new Map<Service, Person>()
	private readonly codes = new Map<string, Grant>()
	private readonly tokens = new Map<string, Grant>()
	private readonly http: Bun.Server<undefined>

	constructor(port = 0) {
		this.http = Bun.serve({
			port,
			hostname: '127.0.0.1',
			routes: {
				'/fake/people/:service': {
					POST: async request => {
						this.enter(request.params.service as Service, await request.json() as Person)
						return new Response(null, { status: 204 })
					},
				},
				'/:service/authorize': request => this.authorize(request.params.service as Service, new URL(request.url).searchParams),
				'/:service/token': { POST: async request => this.exchange(request.params.service as Service, new URLSearchParams(await request.text())) },
				'/:service/user': request => this.describe(request.params.service as Service, request.headers.get('authorization')),
			},
		})
	}

	get url() {
		return `http://127.0.0.1:${this.http.port}`
	}

	stop() {
		return this.http.stop(true)
	}

	enter(service: Service, person: Person) {
		this.people.set(service, person)
	}

	private authorize(service: Service, query: URLSearchParams) {
		const person = this.people.get(service)
		const challenge = query.get('code_challenge')
		const redirectUri = query.get('redirect_uri')
		if (!person) return refuse('login_required')
		if (!redirectUri || !challenge || query.get('code_challenge_method') !== 'S256') return refuse('invalid_request')
		const code = randomUUID()
		this.codes.set(code, { service, person, redirectUri, challenge })
		const target = new URL(redirectUri)
		target.search = new URLSearchParams({ code, state: query.get('state') ?? '' }).toString()
		return Response.redirect(target.href)
	}

	/** A code works once, as in the real services. */
	private exchange(service: Service, body: URLSearchParams) {
		const code = body.get('code') ?? ''
		const grant = this.codes.get(code)
		this.codes.delete(code)
		const challenge = createHash('sha256').update(body.get('code_verifier') ?? '').digest('base64url')
		if (grant?.service !== service || grant.redirectUri !== body.get('redirect_uri') || grant.challenge !== challenge) return refuse('invalid_grant')
		const token = randomUUID()
		this.tokens.set(token, grant)
		return Response.json({ access_token: token, token_type: 'Bearer' })
	}

	private describe(service: Service, authorization: string | null) {
		const grant = this.tokens.get(authorization?.replace('Bearer ', '') ?? '')
		if (grant?.service !== service) return refuse('invalid_token', 401)
		const { id, name, email, verified } = grant.person
		return Response.json(service === 'discord'
			? { id, username: name.toLowerCase(), global_name: name, avatar: null, email, verified }
			: { sub: id, name, picture: 'https://example.com/picture.png', email, email_verified: verified })
	}
}

if (import.meta.main) {
	const { values } = parseArgs({ options: { port: { type: 'string', default: '0' } } })
	console.log(new FakeOAuth(Number(values.port)).url)
}
