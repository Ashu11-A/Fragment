import { servicesOutput } from '../../src/schemas/billing'
import { billing } from '../../src/services/billing'
import { userProcedure } from '../../src/trpc'

/** Where a plan can be paid. */
export const services = userProcedure.output(servicesOutput).query(() => billing.services)
