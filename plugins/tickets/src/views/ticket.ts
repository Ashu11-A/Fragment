import { ActionDrawer, ButtonBuilder, buttonRedirect, StringSelectMenuBuilder, type PluginContext } from '@fragment/plugin-sdk'
import { ButtonStyle, codeBlock, Colors, escapeCodeBlock, userMention, type APIEmbed, type Guild as DiscordGuild, type User } from 'discord.js'
import type { TicketContent } from '../types/opening'

/** Actions of the menu that only the staff sees. */
const staffActions = ['CreateCall', 'AddUser', 'RemoveUser']
const actions = { CreateCall: '🔊', AddUser: '👤', RemoveUser: '🗑️', Transcript: '💾', Delete: '🗑️' }

/** The first message of the ticket. */
export function renderTicket({ ownerId, title, description, answers, closed }: TicketContent, guild: DiscordGuild, t: PluginContext['t']) {
	const embed: APIEmbed = {
		title: t('ticket.welcome'),
		description: userMention(ownerId),
		color: Colors.Blue,
		fields: [
			...title ? [renderField(t('ticket.reason'), title)] : [],
			...description ? [renderField(t('ticket.description'), description)] : [],
			...answers.map(({ question, answer }) => renderField(question, answer)),
		],
		footer: renderFooter(guild, t),
	}
	return { embeds: [embed], components: ActionDrawer(renderControls(closed, t)) }
}

/** Only a closed ticket can be deleted from its own channel. */
function renderControls(closed: boolean, t: PluginContext['t']) {
	const buttons = [
		renderSwitch(closed, t),
		new ButtonBuilder({ customId: 'Panel', label: t('button.Panel'), emoji: '🖥️', style: ButtonStyle.Success }),
	]
	if (!closed) return buttons
	return [
		...buttons,
		new ButtonBuilder({ customId: 'Close-With-Question', label: t('button.Close-With-Question'), emoji: '📝', style: ButtonStyle.Primary }),
		new ButtonBuilder({ customId: 'Close', label: t('button.Close'), emoji: '🗑️', style: ButtonStyle.Danger }),
	]
}

export function renderSwitch(closed: boolean, t: PluginContext['t']) {
	return new ButtonBuilder({
		customId: 'Switch',
		label: t(closed ? 'button.Switch.open' : 'button.Switch.close'),
		emoji: closed ? '🔒' : '🔓',
		style: closed ? ButtonStyle.Success : ButtonStyle.Danger,
	})
}

export function renderField(name: string, text: string) {
	return { name, value: codeBlock(escapeCodeBlock(text)) }
}

export function renderFooter(guild: DiscordGuild, t: PluginContext['t']) {
	return { text: `${t('panel.team')} ${guild.name}`, icon_url: guild.iconURL({ size: 64 }) ?? undefined }
}

/** Tells the people in the ticket what someone did to it. */
export function renderNotice(title: string, user: User, color: number) {
	const embed: APIEmbed = { title, color, footer: { text: `${user.displayName} | ID: ${user.id}`, icon_url: user.displayAvatarURL() } }
	return { embeds: [embed] }
}

/** Tells the people in the ticket that the voice call exists. */
export function renderCall(guildId: string, channelId: string, user: User, t: PluginContext['t']) {
	return { ...renderNotice(t('call.title'), user, Colors.Green), components: [renderCallLink(guildId, channelId, t)] }
}

export function renderCallLink(guildId: string, channelId: string, t: PluginContext['t']) {
	return buttonRedirect({ guildId, channelId, emoji: { name: '🔊' }, label: t('button.goCall') })
}

/** The menu that the button `Panel` shows. */
export function renderActions({ isAdmin, isStaff }: { isAdmin: boolean, isStaff: boolean }, t: PluginContext['t']) {
	const options = Object.entries(actions)
		.filter(([value]) => value === 'Delete' ? isAdmin : isStaff || !staffActions.includes(value))
		.map(([value, emoji]) => ({ value, emoji, label: t(`action.${value}`) }))
	return ActionDrawer([new StringSelectMenuBuilder({ customId: 'PanelSelect', placeholder: t('select.PanelSelect'), options })])
}
