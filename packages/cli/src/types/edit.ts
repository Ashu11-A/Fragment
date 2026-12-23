/** Replaces the text between two positions of a file. */
export interface Edit {
	start: number
	end: number
	text: string
}
