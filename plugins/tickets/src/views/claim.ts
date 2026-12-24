import { ActionDrawer, ButtonBuilder, type PluginContext } from '@fragment/plugin-sdk'
import { ButtonStyle, channelLink, Colors, time, TimestampStyles, userMention, type APIEmbed, type Guild as DiscordGuild } from 'discord.js'
import type { Ticket } from '../database/entity/Ticket'
import { renderField, renderFooter, renderSwitch } from './ticket'

/** The message of the ticket in the claim channel. */
export function renderClaim(ticket: Ticket, guild: DiscordGuild, t: PluginContext['t']) {
	const { ownerId, team, category, description, answers, createAt } = ticket
	const isClaimed = team.length > 0
	const embed: APIEmbed = {
		title: t(isClaimed ? 'claim.claimed' : 'claim.waiting'),
		color: isClaimed ? Colors.Orange : Colors.Red,
		fields: [
			{ name: t('claim.owner'), value: `${userMention(ownerId)} (${ownerId})` },
			renderField(t('ticket.reason'), `${category.emoji} ${category.title}`),
			...description ? [renderField(t('ticket.description'), description)] : [],
			...answers.map(({ question, answer }) => renderField(question, answer)),
			{ name: t('claim.team'), value: team.map(({ id }) => userMention(id)).join(', ') || t('claim.nobody') },
			{ name: t('claim.opened'), value: time(createAt, TimestampStyles.RelativeTime) },
		],
		footer: renderFooter(guild, t),
	}
	return { embeds: [embed], components: ActionDrawer(renderControls(ticket, guild.id, t)) }
}

function renderControls({ team, closed, channelId }: Ticket, guildId: string, t: PluginContext['t']) {
	return [
		new ButtonBuilder({ customId: 'Claim', label: t('button.Claim'), emoji: '🛎️', style: ButtonStyle.Success, disabled: team.length > 0 }),
		new ButtonBuilder({ customId: 'Transcript', label: t('button.Transcript'), emoji: '📃', style: ButtonStyle.Primary }),
		renderSwitch(closed, t),
		new ButtonBuilder({ customId: 'Delete', label: t('button.Delete'), emoji: '🗑️', style: ButtonStyle.Danger }),
		new ButtonBuilder({ url: channelLink(channelId, guildId), label: t('button.goTicket'), emoji: '🎫', style: ButtonStyle.Link }),
	]
}
