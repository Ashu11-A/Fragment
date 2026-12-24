/** `pending` waits for the review. `withdrawn` stops new use, and the bots that have the version keep it. */
export type ReleaseStatus = 'pending' | 'approved' | 'refused' | 'withdrawn'

/** What a key may do. */
export type KeyScope = 'plugins:publish' | 'runtime:publish'

/** A file that a node is reading. Until the end, only this node can download it, and it is not stored yet. */
export interface Inspection {
	nodeId: number
	sha256: string
	content: Buffer
}
