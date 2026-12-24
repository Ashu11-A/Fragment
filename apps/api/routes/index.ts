import { createRouter } from '../src/trpc'
import { admin } from './admin'
import { auth } from './auth'
import { billing } from './billing'
import { bots } from './bots'
import { nodes } from './nodes'

export const router = createRouter({ admin, auth, billing, bots, nodes })
export type AppRouter = typeof router
