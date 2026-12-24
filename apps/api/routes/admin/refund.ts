import { refundInput, refundOutput } from '../../src/schemas/admin'
import { billing } from '../../src/services/billing'
import { adminProcedure } from '../../src/trpc'

export const refund = adminProcedure.input(refundInput).output(refundOutput).mutation(({ input }) => billing.refundSale(input.purchaseId))
