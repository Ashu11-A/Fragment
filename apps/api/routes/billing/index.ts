import { createRouter } from '../../src/trpc'
import { buy } from './buy'
import { cancel } from './cancel'
import { connection } from './connection'
import { memory } from './memory'
import { payouts } from './payouts'
import { plans } from './plans'
import { purchases } from './purchases'
import { sales } from './sales'
import { services } from './services'
import { subscribe } from './subscribe'
import { subscription } from './subscription'

export const billing = createRouter({ buy, cancel, connection, memory, payouts, plans, purchases, sales, services, subscribe, subscription })
