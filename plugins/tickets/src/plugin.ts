import { definePlugin } from '@fragment/plugin-sdk'
import { registerCommand } from './commands/ticket'
import { registerClaim } from './components/claim'
import { registerGuests } from './components/manage'
import { registerTemplate } from './components/template'
import { registerTicket } from './components/ticket'
import { Claim } from './database/entity/Claim'
import { Config } from './database/entity/Config'
import { Guild } from './database/entity/Guild'
import { Template } from './database/entity/Template'
import { Ticket } from './database/entity/Ticket'
import { TicketMessage } from './database/entity/TicketMessage'
import { setupGuild } from './events/guild'
import { registerMessages } from './events/message'
import { registerVoice } from './events/voice'
import { english } from './locales/en'
import { portuguese } from './locales/pt-BR'
import { CallService } from './services/Call'
import { TeamChannels } from './services/Channel'
import { ClaimService } from './services/Claim'
import { TemplateService } from './services/Template'
import { TicketService } from './services/Ticket'
import { TranscriptService } from './services/Transcript'

export default definePlugin({
	sdk: '^2.0.0',
	// `MessageContent` is privileged: without it in the Discord portal, the bot does not connect.
	intents: ['Guilds', 'GuildMessages', 'MessageContent', 'GuildVoiceStates'],
	entities: {
		guilds: Guild,
		configs: Config,
		templates: Template,
		tickets: Ticket,
		claims: Claim,
		messages: TicketMessage,
	},
	texts: { 'pt-BR': portuguese, en: english },
	setup(ctx) {
		ctx.onGuild(setupGuild)
		const panels = new TemplateService(ctx)
		const channels = new TeamChannels()
		const transcripts = new TranscriptService(ctx, channels)
		const tickets = new TicketService(ctx, transcripts)
		const claims = new ClaimService(ctx, channels, tickets)
		const calls = new CallService(ctx, tickets)
		registerCommand(ctx, { panels, tickets, claims, calls })
		registerTemplate(ctx, panels)
		registerTicket(ctx, { panels, tickets, claims, transcripts, calls })
		registerGuests(ctx, { tickets, claims })
		registerClaim(ctx, { tickets, claims, transcripts })
		registerMessages(ctx, { panels, tickets, claims })
		registerVoice(ctx, calls)
	},
})
