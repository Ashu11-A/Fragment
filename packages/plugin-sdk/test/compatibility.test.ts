import { expect, test } from 'bun:test'
import { ButtonStyle } from 'discord.js'
import { BaseEntity, Entity } from 'typeorm'
import { bind, Button, Command, inspect, Modal, StringSelect } from '../src'

const buttons = [
	'/ticket/AddSelect', '/ticket/Category', '/ticket/Claim', '/ticket/Close', '/ticket/Close-With-Question', '/ticket/Config',
	'/ticket/Delete', '/ticket/DeleteTemplate', '/ticket/MoreDetails', '/ticket/Open', '/ticket/Panel', '/ticket/Save',
	'/ticket/SetButton', '/ticket/SetModal', '/ticket/SetSelect', '/ticket/Switch', '/ticket/Transcript', '/ticket/setColor',
	'/ticket/setDescription', '/ticket/setImage', '/ticket/setThumbnail', '/ticket/setTitle',
]
const modals = [
	'/ticket/AddSelect', '/ticket/Close-Question-Submit', '/ticket/ModalOpen', '/ticket/MoreDetails', '/ticket/setColor',
	'/ticket/setDescription', '/ticket/setImage', '/ticket/setThumbnail', '/ticket/setTitle',
]
const selects = ['/ticket/EditSelectMenu', '/ticket/PanelSelect', '/ticket/SelectCategory', '/ticket/SelectMenu']

@Entity('guilds')
class Guild extends BaseEntity {}
@Entity('configs')
class Config extends BaseEntity {}
@Entity('templates')
class Template extends BaseEntity {}
@Entity()
class Tickets extends BaseEntity {}
@Entity('ticket_claims')
class Claim extends BaseEntity {}

const parserOf = (id: string) => id.slice('/ticket/'.length)
const handler = async () => {}

test('keeps the ids and tables of tickets that messages and databases already hold', async () => {
	const sdk = bind({ name: 'plugin-ticket', version: '1.0.0' })
	const command = new Command({ name: 'ticket', description: 'Tickets' })
	for (const id of buttons) command.action(id, new Button({ parser: parserOf(id), onClick: handler }))
	for (const id of modals) command.action(id, new Modal({ parser: parserOf(id), onSubmit: handler }))
	for (const id of selects.slice(1)) command.action(id, new StringSelect({ parser: parserOf(id), onSelect: handler }))
	command.action('absolute', new StringSelect({ parser: '/ticket/EditSelectMenu', onSelect: handler }))

	const manifest = await inspect(new sdk.Plugin({
		sdk: '^2.0.0',
		async setup(ctx) {
			ctx.registerSchema({ guild: Guild, config: Config, template: Template, ticket: Tickets, claim: Claim })
			ctx.command(command)
		},
	}))

	const pairs = manifest.components.map(({ type, id }) => `${type} ${id}`)
	expect(pairs).toHaveLength(35)
	expect(pairs.sort()).toEqual([
		...buttons.map(id => `button ${id}`),
		...modals.map(id => `modal ${id}`),
		...selects.map(id => `select.string ${id}`),
	].sort())
	expect(manifest.tables).toEqual(['ticket_guilds', 'ticket_configs', 'ticket_templates', 'ticket_tickets', 'ticket_claims'])

	const posted = [
		...buttons.map(id => new sdk.ButtonBuilder({ customId: parserOf(id), style: ButtonStyle.Primary }).data),
		...modals.map(id => new sdk.ModalBuilder({ customId: parserOf(id), title: 'Título' }).data),
		...selects.map(id => new sdk.StringSelectMenuBuilder({ customId: parserOf(id), options: [] }).data),
	]
	expect(posted.map(item => 'custom_id' in item && item.custom_id)).toEqual([...buttons, ...modals, ...selects])
})
