import { createRouter } from '../../src/trpc'
import { create } from './create'
import { remove } from './delete'
import { list } from './list'
import { maintenance } from './maintenance'

export const nodes = createRouter({ create, delete: remove, list, maintenance })
