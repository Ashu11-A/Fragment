import type { PluginContext } from '@fragment/plugin-sdk'
import type { Message, PartialMessage } from 'discord.js'
import type { ClaimService } from '../services/Claim'
import type { TemplateService } from '../services/Template'
import type { TicketService } from '../services/Ticket'

interface Services {
	panels: TemplateService
	tickets: TicketService
	claims: ClaimService
}

export function registerMessages(ctx: PluginContext, services: Services) {
	ctx.event({
		name: 'recordMessage',
		event: 'messageCreate',
		async run(message) {
			if (message.author.id !== message.client.user.id) await services.tickets.recordMessage(message)
		},
	})
	ctx.event({
		name: 'deletedMessage',
		event: 'messageDelete',
		run: message => handleDeletion(services, message),
	})
	// Moderation bots delete many messages at once, and Discord sends only this event for them.
	ctx.event({
		name: 'deletedMessages',
		event: 'messageDeleteBulk',
		async run(messages) {
			await Promise.all(messages.map(message => handleDeletion(services, message)))
		},
	})
}

/** Uses only the ids, because a message from before a restart arrives without author and content. */
async function handleDeletion({ panels, tickets, claims }: Services, { id, guild }: Message | PartialMessage) {
	if (!guild) return
	await tickets.markDeleted(id)
	await panels.restoreMessage(id)
	await tickets.restoreMessage(id, guild)
	await claims.restoreMessage(id, guild)
}
