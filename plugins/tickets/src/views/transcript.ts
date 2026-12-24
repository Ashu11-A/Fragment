import type { PluginContext } from '@fragment/plugin-sdk'
import { AttachmentBuilder, Colors, time, TimestampStyles, userMention, type APIEmbed, type Guild as DiscordGuild } from 'discord.js'
import type { Ticket } from '../database/entity/Ticket'
import type { TicketMessage } from '../database/entity/TicketMessage'
import type { User } from '../types/ticket'
import type { Report } from '../types/transcript'
import { renderField, renderFooter } from './ticket'

/** The message of the logs channel: a summary of the ticket and a file with the whole conversation. */
export function renderTranscript(ticket: Ticket, messages: TicketMessage[], guild: DiscordGuild, report: Report | undefined, t: PluginContext['t']) {
	const { id, ownerId, team, createAt } = ticket
	const details = listDetails(ticket, report, t)
	const embed: APIEmbed = {
		title: `${t('transcript.title')} ${id}`,
		color: Colors.Green,
		fields: [
			{ name: t('claim.owner'), value: `${userMention(ownerId)} (${ownerId})` },
			{ name: t('claim.team'), value: team.map(user => `${userMention(user.id)} (${user.id})`).join(', ') || t('transcript.nobody') },
			{ name: t('claim.opened'), value: time(createAt, TimestampStyles.LongDateTime) },
			...details.map(({ name, text }) => renderField(name, text)),
		],
		footer: renderFooter(guild, t),
	}
	const text = [
		`${t('transcript.title')} ${id}`,
		`${t('claim.owner')}: ${ownerId}`,
		`${t('claim.team')}: ${listUsers(team, t)}`,
		`${t('transcript.guests')}: ${listUsers(ticket.users, t)}`,
		...details.map(detail => `${detail.name}: ${indent(detail.text)}`),
		'',
		t('transcript.times'),
		'',
		...listLines(ticket, messages, t),
	].join('\n')
	return { embeds: [embed], files: [new AttachmentBuilder(Buffer.from(text), { name: `${ownerId}.log` })] }
}

function listDetails({ category, title, description, answers }: Ticket, report: Report | undefined, t: PluginContext['t']) {
	return [
		{ name: t('ticket.reason'), text: title ?? category.title },
		...description ? [{ name: t('ticket.description'), text: description }] : [],
		...answers.map(({ question, answer }) => ({ name: question, text: answer })),
		...report ? [
			{ name: t('form.report.observation'), text: report.observation },
			{ name: t('form.report.reason'), text: report.reason },
		] : [],
	]
}

/** The messages and what was done to the ticket, in order. */
function listLines({ events }: Ticket, messages: TicketMessage[], t: PluginContext['t']) {
	return [
		...messages.map(({ createAt, role, deleted, authorName, content }) => {
			const mark = deleted ? ` [${t('transcript.deleted')}]` : ''
			return { date: createAt, text: `[${t(`role.${role}`)}]${mark} ${authorName}: ${indent(content)}` }
		}),
		...events.map(({ date, message, user }) => ({ date: new Date(date), text: `${message} (${user.name})` })),
	]
		.sort((one, other) => one.date.getTime() - other.date.getTime())
		.map(({ date, text }) => `[${date.toISOString().slice(0, 16).replace('T', ' ')}] ${text}`)
}

function listUsers(users: User[], t: PluginContext['t']) {
	return users.map(({ id, name }) => `${name} (${id})`).join(', ') || t('transcript.nobody')
}

/** Keeps the other lines of a text from looking like messages of someone else. */
function indent(text: string) {
	return text.replaceAll('\n', '\n\t')
}
