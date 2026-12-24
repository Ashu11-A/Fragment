import { ActionDrawer, ModalBuilder, StringSelectMenuBuilder, type PluginContext } from '@fragment/plugin-sdk'
import { TextInputBuilder, TextInputStyle, type ModalSubmitFields } from 'discord.js'
import type { Template } from '../database/entity/Template'
import type { TicketForm } from '../types/opening'
import type { Question } from '../types/template'

const maxLength = 255
/** Starts the id of the field of a question. The rest is the question, which the panel may lose while the form is open. */
const questionPrefix = 'question:'

/** The form that opens the ticket. With `choice`, its id carries the panel and the chosen position, so that it works after a restart. */
export function renderTicketForm({ type, messageId, questions }: Template, choice: string | undefined, t: PluginContext['t']) {
	const id = type === 'modal' ? 'ModalOpen' : 'MoreDetails'
	const inputs = questions.length ? questions.map(renderQuestion) : [renderDescription(t)]
	return new ModalBuilder({
		customId: choice === undefined ? id : `${id}/${messageId}/${choice}`,
		title: t(`form.${id}`),
		components: ActionDrawer(inputs, 1),
	})
}

function renderQuestion({ title }: Question) {
	return new TextInputBuilder({ customId: questionPrefix + title, label: title, maxLength, style: TextInputStyle.Short })
}

function renderDescription(t: PluginContext['t']) {
	return new TextInputBuilder({
		customId: 'description',
		label: t('form.ticket.description'),
		placeholder: t('form.ticket.description.example'),
		maxLength,
		style: TextInputStyle.Paragraph,
	})
}

export function readTicketForm(form: ModalSubmitFields): TicketForm {
	const ids = [...form.fields.keys()]
	return {
		description: ids.includes('description') ? form.getTextInputValue('description') : undefined,
		answers: ids.filter(id => id.startsWith(questionPrefix)).map(id => ({ question: id.slice(questionPrefix.length), answer: form.getTextInputValue(id) })),
	}
}

export function renderCategories({ messageId, categories }: Template, t: PluginContext['t']) {
	const options = categories.map(({ title, emoji }, index) => ({ label: title, emoji, value: `${messageId}_${index}` }))
	return ActionDrawer([new StringSelectMenuBuilder({ customId: 'SelectCategory', placeholder: t('select.SelectCategory'), options })])
}
