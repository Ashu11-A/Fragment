export type TemplateType = 'button' | 'select' | 'modal'

export interface Category {
	title: string
	emoji: string
}

export interface Select extends Category {
	description: string
}

/** A field of the form that opens the ticket. */
export interface Question {
	title: string
}

/** A switch of the panel, such as `MoreDetails`. */
export interface System {
	name: string
	isEnabled: boolean
}
