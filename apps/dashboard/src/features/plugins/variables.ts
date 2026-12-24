import type { Outputs } from '../../shared/api'

/** As the manifest declares it. */
export type Variable = Outputs['plugins']['get']['manifest']['envs'][number]
export type SavedVariable = Outputs['bots']['get']['variables'][number]

/** There is a value, and the screen cannot show it. The type can become secret in a newer version. */
export const isHidden = ({ type }: Variable, saved?: SavedVariable) => Boolean(saved && (saved.secret || type === 'secret'))

export const visibleValue = (variable: Variable, saved?: SavedVariable) => isHidden(variable, saved) ? '' : saved?.value ?? ''
