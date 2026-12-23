export type EntityClass = new (...args: never[]) => object
export type Schema = Record<string, EntityClass>

/** Extended by each plugin with `declare module '@fragment/plugin-sdk'`, so that `use()` knows its tables. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface DatabaseRegistry {}

/** Extended by 1.x plugins to list their keys. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface PluginRegistry {}

export interface Identity {
	key: string
	name: string
	version: string
}
