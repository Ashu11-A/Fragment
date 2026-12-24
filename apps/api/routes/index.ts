import { createRouter } from '../src/trpc'
import { admin } from './admin'
import { auth } from './auth'
import { billing } from './billing'
import { bots } from './bots'
import { keys } from './keys'
import { nodes } from './nodes'
import { plugins } from './plugins'
import { runtimes } from './runtimes'
import { submissions } from './submissions'

export const router = createRouter({ admin, auth, billing, bots, keys, nodes, plugins, runtimes, submissions })
export type AppRouter = typeof router
