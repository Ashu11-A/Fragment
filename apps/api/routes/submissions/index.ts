import { createRouter } from '../../src/trpc'
import { approve } from './approve'
import { list } from './list'
import { refuse } from './refuse'

export const submissions = createRouter({ approve, list, refuse })
