import { z } from 'zod'
import { User } from '../../src/database/entity/User'
import { LICENSE_VERSION } from '../../src/services/accounts'
import { userProcedure } from '../../src/trpc'

export const acceptLicense = userProcedure.output(z.void()).mutation(async ({ ctx }) => {
	await User.update(ctx.user.id, { licenseVersion: LICENSE_VERSION, licenseAcceptedAt: new Date() })
})
