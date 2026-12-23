import type { ProtocolError } from '../types/gateway'

const closeCodes: Record<ProtocolError['code'], number> = {
	unauthorized: 4001,
	unsupported_version: 4002,
	invalid_message: 4003,
	not_found: 4004,
	failed: 4005,
}

/** Ends the connection. The other side reads the code in the reason of the close and, when it made a request, in the answer. */
export class Refusal extends Error {
	constructor(readonly code: ProtocolError['code'], message: string) {
		super(message)
	}

	get closeCode() {
		return closeCodes[this.code]
	}
}
