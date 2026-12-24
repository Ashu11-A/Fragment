import { createRouter } from '../../src/trpc'
import { list } from './list'
import { promote } from './promote'

export const runtimes = createRouter({ list, promote })
