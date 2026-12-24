import { ActionDrawer, ModalBuilder, type PluginContext } from '@fragment/plugin-sdk'
import { TextInputBuilder, TextInputStyle, type APIEmbed } from 'discord.js'
import type { EmbedField } from '../types/panel'

const embedInputs = {
	title: { style: TextInputStyle.Short, maxLength: 256 },
	description: { style: TextInputStyle.Paragraph, maxLength: 4000 },
	thumbnail: { style: TextInputStyle.Short, maxLength: 2048 },
	image: { style: TextInputStyle.Short, maxLength: 2048 },
	color: { style: TextInputStyle.Short, maxLength: 7 },
}

/** The report that goes with the transcript when the ticket is archived. */
export function renderReportForm(t: PluginContext['t']) {
	const inputs = ['observation', 'reason'].map(customId => new TextInputBuilder({
		customId,
		label: t(`form.report.${customId}`),
		placeholder: t(`form.report.${customId}.example`),
		maxLength: 255,
		style: TextInputStyle.Paragraph,
	}))
	return new ModalBuilder({ customId: 'Close-Question-Submit', title: t('form.report'), components: ActionDrawer(inputs, 1) })
}

/** The form that changes one field of the panel, filled with the current value. */
export function renderEmbedForm(customId: string, field: EmbedField, embed: APIEmbed, t: PluginContext['t']) {
	const input = new TextInputBuilder({
		...embedInputs[field],
		customId: 'content',
		label: t(`form.${field}`),
		placeholder: t(`form.${field}.example`),
		value: currentValue(embed, field),
	})
	return new ModalBuilder({ customId, title: t('form.embed'), components: ActionDrawer([input], 1) })
}

function currentValue(embed: APIEmbed, field: EmbedField) {
	switch (field) {
		case 'title':
		case 'description': return embed[field]
		case 'thumbnail':
		case 'image': return embed[field]?.url
		case 'color': return embed.color === undefined ? undefined : `#${embed.color.toString(16).padStart(6, '0')}`
	}
}

export function renderSelectForm(t: PluginContext['t']) {
	// 100 is the limit of Discord for the label and the description of an option.
	const inputs = [
		{ customId: 'title', maxLength: 100 },
		{ customId: 'description', maxLength: 100 },
		{ customId: 'emoji', maxLength: 10, value: '💰' },
	].map(input => new TextInputBuilder({
		...input,
		label: t(`form.select.${input.customId}`),
		placeholder: t(`form.select.${input.customId}.example`),
		style: TextInputStyle.Short,
	}))
	return new ModalBuilder({ customId: 'AddSelect', title: t('form.select'), components: ActionDrawer(inputs, 1) })
}
