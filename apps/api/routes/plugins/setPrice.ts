import { TRPCError } from '@trpc/server'
import { z } from 'zod'
import { Plugin } from '../../src/database/entity/Plugin'
import { setPriceInput } from '../../src/schemas/plugin'
import { userProcedure } from '../../src/trpc'

/** Reaches only the next checkouts and installations. */
export const setPrice = userProcedure.input(setPriceInput).output(z.void()).mutation(async ({ ctx, input: { key, price } }) => {
	const plugin = await Plugin.findOneBy({ key })
	if (!plugin) throw new TRPCError({ code: 'NOT_FOUND', message: 'Plugin não encontrado.' })
	if (plugin.userId !== ctx.user.id) throw new TRPCError({ code: 'FORBIDDEN', message: 'Só o criador do plugin pode mudar o preço.' })
	await Plugin.update(plugin.id, { price })
})
