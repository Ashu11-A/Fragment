import { Identity } from '../../src/database/entity/Identity'
import { accountOutput } from '../../src/schemas/account'
import { LICENSE_VERSION } from '../../src/services/accounts'
import { userProcedure } from '../../src/trpc'

export const current = userProcedure.output(accountOutput).query(async ({ ctx: { user } }) => ({
	...user,
	identities: await Identity.findBy({ userId: user.id }),
	license: { current: LICENSE_VERSION, accepted: user.licenseVersion, acceptedAt: user.licenseAcceptedAt },
}))
