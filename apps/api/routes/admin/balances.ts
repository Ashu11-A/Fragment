import { balancesOutput } from '../../src/schemas/admin'
import { payouts } from '../../src/services/payouts'
import { adminProcedure } from '../../src/trpc'

export const balances = adminProcedure.output(balancesOutput).query(() => payouts.balances())
