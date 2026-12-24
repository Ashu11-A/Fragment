import { createRouter } from '../../src/trpc'
import { plans } from './plans'

export const billing = createRouter({ plans })
