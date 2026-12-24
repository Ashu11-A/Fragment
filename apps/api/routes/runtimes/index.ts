import { createRouter } from '../../src/trpc'
import { list } from './list'
import { promote } from './promote'
import { rollout } from './rollout'

export const runtimes = createRouter({ list, promote, rollout })
