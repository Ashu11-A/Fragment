import { createRouter } from '../../src/trpc'
import { memory } from './memory'
import { plans } from './plans'

export const billing = createRouter({ memory, plans })
