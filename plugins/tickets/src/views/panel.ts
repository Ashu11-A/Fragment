import { ActionDrawer, ButtonBuilder, StringSelectMenuBuilder, type PluginContext } from '@fragment/plugin-sdk'
import { ButtonStyle } from 'discord.js'
import type { PanelContent, PanelMode } from '../types/panel'
import type { TemplateType } from '../types/template'

const editButtons = {
	setTitle: '📝',
	setDescription: '📑',
	setThumbnail: '🖼️',
	setImage: '🌄',
	setColor: '🎨',
	SetSelect: '🗄️',
	AddSelect: '📝',
	SetButton: '🔘',
	SetModal: '📄',
	Category: '🔖',
	MoreDetails: '📃',
	Save: '✔️',
	DeleteTemplate: '✖️',
}

/** Buttons that choose the type of the panel. */
export const typeButtons = { SetSelect: 'select', SetButton: 'button', SetModal: 'modal' } as const satisfies Record<string, TemplateType>

export function renderPanel(panel: PanelContent, mode: PanelMode, t: PluginContext['t']) {
	const buttons = mode === 'debug' ? renderEditor(panel, t) : renderOpening(panel, t)
	return {
		embeds: [panel.embed],
		components: [...ActionDrawer(buttons), ...ActionDrawer(renderSelect(panel, mode, t))],
	}
}

function renderEditor(panel: PanelContent, t: PluginContext['t']) {
	const disabled: Record<string, boolean> = {
		AddSelect: panel.type !== 'select',
		Category: panel.type === 'select',
		MoreDetails: panel.type === 'modal',
	}
	return Object.entries(editButtons).map(([customId, emoji]) => new ButtonBuilder({
		customId,
		emoji,
		label: t(`button.${customId}`),
		style: styleOf(customId, panel),
		disabled: disabled[customId],
	}))
}

function styleOf(customId: string, { type, properties, systems }: PanelContent) {
	if (customId === 'Save') return ButtonStyle.Success
	if (customId === 'DeleteTemplate') return ButtonStyle.Danger
	const isActive = properties[customId]
		|| systems.some(({ name, isEnabled }) => name === customId && isEnabled)
		|| Object.entries(typeButtons).some(([id, value]) => id === customId && value === type)
	return isActive ? ButtonStyle.Primary : ButtonStyle.Secondary
}

function renderOpening({ type }: PanelContent, t: PluginContext['t']) {
	if (type === 'select') return []
	return [
		new ButtonBuilder({ customId: 'Open', label: t('button.Open'), emoji: '🎫', style: ButtonStyle.Success }),
		new ButtonBuilder({ customId: 'Config', emoji: '⚙️', style: ButtonStyle.Secondary }),
	]
}

/** In edit mode, choosing an option removes it. */
function renderSelect({ type, selects }: PanelContent, mode: PanelMode, t: PluginContext['t']) {
	if (type !== 'select') return []
	if (mode === 'production') {
		const config = { label: t('select.config'), description: t('select.config.description'), emoji: '⚙️', value: 'config' }
		const options = selects.map(({ title, description, emoji }, index) => ({ label: title, description, emoji, value: String(index) }))
		return [new StringSelectMenuBuilder({ customId: 'SelectMenu', placeholder: t('select.SelectMenu'), options: [config, ...options] })]
	}
	// Discord refuses a menu without options.
	if (!selects.length) return []
	const options = selects.map(({ title, description, emoji }) => ({ label: title, description, emoji, value: title }))
	return [new StringSelectMenuBuilder({ customId: 'EditSelectMenu', placeholder: t('select.EditSelectMenu'), options })]
}
