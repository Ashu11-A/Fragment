import type { PluginContext } from '@fragment/plugin-sdk'
import type { CallService } from '../services/Call'
import type { ClaimService } from '../services/Claim'
import type { TemplateService } from '../services/Template'
import type { TicketService } from '../services/Ticket'
import { itemGroups } from './items'
import { manageSubcommand } from './manage'
import { panelSubcommands } from './panel'

interface Services {
	panels: TemplateService
	tickets: TicketService
	claims: ClaimService
	calls: CallService
}

/** Visible to every member, because the support roles use `manage`. Each subcommand checks who runs it. */
export function registerCommand(ctx: PluginContext, { panels, ...services }: Services) {
	ctx.command({
		name: 'ticket',
		description: ctx.t('command.ticket'),
		options: [...panelSubcommands(ctx, panels), manageSubcommand(ctx, services), ...itemGroups(ctx, panels)],
	})
}
