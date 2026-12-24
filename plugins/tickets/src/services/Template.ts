import { checkURL, UserError, type PluginContext } from '@fragment/plugin-sdk'
import { Colors, DiscordAPIError, RESTJSONErrorCodes, type APIEmbed, type Guild as DiscordGuild, type GuildTextBasedChannel } from 'discord.js'
import { Guild } from '../database/entity/Guild'
import { Template } from '../database/entity/Template'
import type { EmbedField, PanelContent, PanelItems, PanelMode } from '../types/panel'
import { renderPanel } from '../views/panel'

const limits = {
	/** A Discord menu has up to 25 options, and the menu of the panel also has the one that edits it. */
	selects: 24,
	categories: 25,
	/** Limit of fields in a Discord form. */
	questions: 5,
}

const failures: Record<number | string, string> = {
	[RESTJSONErrorCodes.UnknownChannel]: 'error.message',
	[RESTJSONErrorCodes.UnknownMessage]: 'error.message',
	[RESTJSONErrorCodes.MissingAccess]: 'error.access',
	[RESTJSONErrorCodes.MissingPermissions]: 'error.access',
	[RESTJSONErrorCodes.InvalidFormBodyOrContentType]: 'error.refused',
}

/** Rules of the panels. The stored row is the source of what each panel shows. */
export class TemplateService {
	constructor(private readonly ctx: PluginContext) {}

	async find(guildId: string, messageId: string) {
		const panel = await Template.findOneBy({ messageId, guild: { guildId } })
		if (!panel) throw this.refuse('error.panel')
		return panel
	}

	async create(channel: GuildTextBasedChannel, title: string | null, description: string | null) {
		const guild = await Guild.findOneByOrFail({ guildId: channel.guildId })
		const panel = this.describe(channel.guild, title, description)
		const message = await this.request(() => channel.send(renderPanel(panel, 'debug', this.ctx.t)))
		await Template.insert({ ...panel, guild, channelId: channel.id, messageId: message.id })
	}

	/** Shows the change before storing it, so that the row never keeps something that Discord refuses. */
	async edit(panel: Template, changes: Partial<PanelContent>, mode: PanelMode) {
		await this.request(async () => {
			const channel = await this.fetchChannel(panel)
			await channel.messages.edit(panel.messageId, renderPanel({ ...panel, ...changes }, mode, this.ctx.t))
		})
		if (Object.keys(changes).length) await Template.update(panel.id, changes)
	}

	/** The fields are as the user wrote them. `button` is the edit button to mark as used. */
	setFields(panel: Template, fields: Partial<Record<EmbedField, string>>, mode: PanelMode, button?: string) {
		const embed = Object.entries(fields).reduce((current, [field, text]) => this.applyField(current, field as EmbedField, text), panel.embed)
		const properties = button ? { ...panel.properties, [button]: true } : panel.properties
		return this.edit(panel, { embed, properties }, mode)
	}

	/** Turns on or off the form that asks for more details. */
	toggleDetails(panel: Template) {
		const name = 'MoreDetails'
		const isEnabled = panel.systems.some(system => system.name === name && system.isEnabled)
		const others = panel.systems.filter(system => system.name !== name)
		return this.edit(panel, { systems: [...others, { name, isEnabled: !isEnabled }] }, 'debug')
	}

	/** Refuses a repeated title, because an item is removed by its title. */
	async addItem<List extends keyof PanelItems>(panel: Template, list: List, item: PanelItems[List]) {
		if ('emoji' in item) this.checkEmoji(item.emoji)
		const items: { title: string }[] = panel[list]
		if (items.some(({ title }) => title.toLowerCase() === item.title.toLowerCase())) throw this.refuse('error.repeated')
		if (items.length >= limits[list]) throw this.refuse('error.limit')
		await this.saveItems(panel, list, [...items, item])
	}

	async removeItem(panel: Template, list: keyof PanelItems, title: string) {
		const items: { title: string }[] = panel[list]
		const kept = items.filter(item => item.title !== title)
		if (kept.length === items.length) throw this.refuse('error.item')
		await this.saveItems(panel, list, kept)
	}

	/** The row goes first: while it exists, a deleted panel message is posted again. The tickets stay, without a panel. */
	async remove(panel: Template) {
		await Template.delete(panel.id)
		try {
			const channel = await this.fetchChannel(panel)
			await channel.messages.delete(panel.messageId)
		} catch (error) {
			// Someone may have deleted the message or the channel before.
			if (!(error instanceof DiscordAPIError) || failures[error.code] !== 'error.message') throw error
		}
	}

	/** Posts the message of a panel again after someone deletes it. */
	async restoreMessage(messageId: string) {
		const panel = await Template.findOneBy({ messageId })
		if (!panel) return
		const channel = await this.fetchChannel(panel)
		const { id } = await channel.send(renderPanel(panel, 'production', this.ctx.t))
		await Template.update(panel.id, { messageId: id })
	}

	/** What a new panel shows. */
	private describe(guild: DiscordGuild, title: string | null, description: string | null): PanelContent {
		const { t } = this.ctx
		return {
			embed: {
				title: title ?? t('panel.title'),
				description: description ?? t('panel.description'),
				footer: { text: `${t('panel.team')} ${guild.name}`, icon_url: guild.iconURL({ size: 64 }) ?? undefined },
			},
			type: 'button',
			selects: [],
			properties: {},
			systems: [],
		}
	}

	private async fetchChannel({ channelId }: Template) {
		return await this.ctx.client.channels.fetch(channelId) as GuildTextBasedChannel
	}

	private applyField(embed: APIEmbed, field: EmbedField, text: string): APIEmbed {
		if (field === 'color') return { ...embed, color: this.parseColor(text) }
		const value = text.toLowerCase() === this.ctx.t('panel.empty') ? undefined : text
		if (field === 'title' || field === 'description') return { ...embed, [field]: value }
		if (value === undefined) return { ...embed, [field]: undefined }
		if (!checkURL(value)[0]) throw this.refuse('error.url')
		return { ...embed, [field]: { url: value } }
	}

	/** Accepts `#13fc03` and the values that the command suggests. */
	private parseColor(text: string) {
		if (/^#[\da-f]{6}$/i.test(text)) return Number.parseInt(text.slice(1), 16)
		const color = Object.values(Colors).find(value => String(value) === text)
		if (color === undefined) throw this.refuse('error.color')
		return color
	}

	/** Discord would refuse the whole menu that has an invalid emoji. */
	private checkEmoji(emoji: string) {
		if (!/^(?:\p{RGI_Emoji}|\p{Extended_Pictographic})$/v.test(emoji)) throw this.refuse('error.emoji')
	}

	/** Only the options of the menu appear in the message of the panel. */
	private async saveItems(panel: Template, list: keyof PanelItems, items: { title: string }[]) {
		const changes = { [list]: items }
		if (list === 'selects') await this.edit(panel, changes, 'debug')
		else await Template.update(panel.id, changes)
	}

	private refuse(key: string) {
		return new UserError(this.ctx.t(key))
	}

	/** Explains to the user the refusals of Discord that they can solve. */
	private async request<Result>(send: () => Promise<Result>) {
		try {
			return await send()
		} catch (error) {
			const key = error instanceof DiscordAPIError ? failures[error.code] : undefined
			throw key ? this.refuse(key) : error
		}
	}
}
