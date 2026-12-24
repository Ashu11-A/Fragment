import { createRouter } from '../../src/trpc'
import { changePlan } from './changePlan'
import { users } from './users'

export const admin = createRouter({ changePlan, users })
