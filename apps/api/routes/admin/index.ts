import { createRouter } from '../../src/trpc'
import { changePlan } from './changePlan'

export const admin = createRouter({ changePlan })
