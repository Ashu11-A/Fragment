import { ButtonStyle, ComponentType, EmbedBuilder } from 'discord.js'
import { ActionDrawer, ButtonBuilder } from './builder'
import { componentId } from './plugin'
import type { AnyInteraction } from './types/interaction'

const ANSWER_TIME = 120_000
const CANCELLED_TIME = 5_000

/** Thrown by a plugin to answer the user with the message instead of logging an error. */
export class UserError extends Error {
	override readonly name = 'UserError'
}

/** Asks with two buttons. `false` when the user cancels or does not answer in time. */
export async function askConfirmation(key: string | undefined, interaction: AnyInteraction, title = 'Tem certeza que deseja fazer isso?') {
	const confirmId = componentId(key, 'confirm-button')
	const cancelId = componentId(key, 'cancel-button')
	const question = {
		embeds: [new EmbedBuilder({ title }).setColor('Orange')],
		components: ActionDrawer([
			new ButtonBuilder({ customId: confirmId, label: 'Confirmar', style: ButtonStyle.Success }),
			new ButtonBuilder({ customId: cancelId, label: 'Cancelar', style: ButtonStyle.Danger }),
		]),
	}
	const message = await send(interaction, question)
	const click = await message.awaitMessageComponent({
		componentType: ComponentType.Button,
		filter: item => item.user.id === interaction.user.id && [confirmId, cancelId].includes(item.customId),
		time: ANSWER_TIME,
	}).catch(() => null)
	if (!click) return false
	if (click.customId === confirmId) {
		await click.update({ components: [] })
		return true
	}
	await click.update({ embeds: [new EmbedBuilder({ title: 'Ação cancelada!' }).setColor('Red')], components: [] })
	setTimeout(() => void click.deleteReply().catch(() => undefined), CANCELLED_TIME)
	return false
}

function send(interaction: AnyInteraction, question: { embeds: EmbedBuilder[], components: ReturnType<typeof ActionDrawer<ButtonBuilder>> }) {
	if (interaction.replied) return interaction.followUp(question)
	if (interaction.deferred) return interaction.editReply(question)
	return interaction.reply(question)
}
