import type { Category } from './template'
import type { Answer } from './ticket'

/** What the form that opens the ticket collected. A panel with questions has no description field. */
export interface TicketForm {
	description?: string
	answers: Answer[]
}

/** The category or the menu option that the member chose. Only a menu option has a description. */
export interface Choice extends Category {
	description?: string
}

/** What the first message of the ticket shows. */
export interface TicketContent {
	ownerId: string
	title: string | null
	description: string | null
	answers: Answer[]
	closed: boolean
}
