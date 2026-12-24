import { createRouter } from '../../src/trpc'
import { balances } from './balances'
import { changePlan } from './changePlan'
import { payouts } from './payouts'
import { refund } from './refund'
import { registerPayout } from './registerPayout'
import { sales } from './sales'
import { users } from './users'

export const admin = createRouter({ balances, changePlan, payouts, refund, registerPayout, sales, users })
