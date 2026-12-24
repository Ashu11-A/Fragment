import { ActionDrawer, customId, StringSelectMenuBuilder, type PluginContext } from '@fragment/plugin-sdk'
import { UserSelectMenuBuilder } from 'discord.js'
import type { User } from '../types/ticket'

/** Limit of options in a Discord menu. `/ticket manage remove-user` reaches the other guests. */
const menuSize = 25

/** The menu that chooses who enters the ticket, or which of the guests leaves it. */
export function renderGuests(action: 'AddUser' | 'RemoveUser', guests: User[], t: PluginContext['t']) {
	const placeholder = t(`select.${action}`)
	return ActionDrawer([action === 'AddUser' ? searchMenu(placeholder) : guestMenu(guests, placeholder)])
}

function searchMenu(placeholder: string) {
	return new UserSelectMenuBuilder({ customId: customId('AddUser'), placeholder })
}

function guestMenu(guests: User[], placeholder: string) {
	const options = guests.slice(0, menuSize).map(({ id, displayName }) => ({ label: displayName, value: id }))
	return new StringSelectMenuBuilder({ customId: 'RemoveUser', placeholder, options })
}
