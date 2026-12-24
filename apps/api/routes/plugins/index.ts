import { createRouter } from '../../src/trpc'
import { get } from './get'
import { list } from './list'
import { mine } from './mine'
import { withdraw } from './withdraw'

export const plugins = createRouter({ get, list, mine, withdraw })
