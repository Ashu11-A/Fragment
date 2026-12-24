import { createRouter } from '../../src/trpc'
import { create } from './create'
import { list } from './list'
import { revoke } from './revoke'

export const keys = createRouter({ create, list, revoke })
