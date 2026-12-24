export interface User {
	id: string
	name: string
	displayName: string
}

export interface Role {
	id: string
	name: string
}

/** Who wrote a message of the ticket. */
export type AuthorRole = 'member' | 'team' | 'guest' | 'admin'

export interface Voice {
	id: string
	messageId: string
}

/** The question is copied, because the panel may change or be deleted while the ticket is open. */
export interface Answer {
	question: string
	answer: string
}

export interface TicketEvent {
	user: { id: string, name: string }
	message: string
	/** ISO 8601. */
	date: string
}
