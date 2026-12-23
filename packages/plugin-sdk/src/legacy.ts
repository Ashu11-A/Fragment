import { EmbedBuilder, Message, MessageFlags } from 'discord.js'
import type { PluginContext } from './context'
import { askConfirmation } from './dialog'
import { PluginDefinition, type PluginOptions } from './plugin'
import type { AnyInteraction, DiscordErrorOptions, NotFoundType } from './types/interaction'
import type { DatabaseRegistry } from './types/plugin'

/** @deprecated Use `definePlugin`. Leaves in version 3. */
export class Plugin extends PluginDefinition {
	/** Kept for `useDatabase`, which 1.x plugins call without a `ctx`. */
	static context?: PluginContext

	constructor(options: PluginOptions) {
		super({
			...options,
			setup: ctx => {
				new.target.context = ctx
				return options.setup(ctx)
			},
		})
	}
}

export function readDatabase<Key extends keyof DatabaseRegistry>(plugin: typeof Plugin, key: Key): DatabaseRegistry[Key] {
	if (!plugin.context) throw new Error('useDatabase só funciona depois do início do setup do plugin.')
	return plugin.context.use(key)
}

/** @deprecated Use `confirm`. Leaves in version 3. */
export class YouSure {
	/** Set by `bind()` in a subclass for each plugin. */
	static key?: string
	private readonly key?: string

	constructor(private readonly options: { interaction: AnyInteraction, title?: string }) {
		this.key = new.target.key
	}

	question() {
		return askConfirmation(this.key, this.options.interaction, this.options.title)
	}
}

/** @deprecated Throw a `UserError`. Leaves in version 3. */
export class DiscordError {
	private embed?: EmbedBuilder

	constructor(private readonly options: DiscordErrorOptions) {}

	notFound({ type }: { type: NotFoundType }) {
		const { element } = this.options
		const titles = {
			Database: `Não encontrei \`${element}\` no database!`,
			Channel: `Não encontrei o channel \`${element}\` no servidor!`,
			Message: `Não encontrei a message ${element} no servidor!`,
		}
		return this.describe(titles[type])
	}

	invalidProperty() {
		return this.describe(`Propriedade \`${this.options.element}\` é invalida!`)
	}

	notPossible() {
		return this.describe(`Não foi possivel \`${this.options.element}\``)
	}

	forbidden() {
		return this.describe(`Não é fazer isso, pois \`${this.options.element}\` não tem permisão!`)
	}

	async reply() {
		if (!this.embed) return
		const { interaction, ephemeral = true } = this.options
		const embeds = [this.embed]
		if (interaction instanceof Message) {
			await interaction.reply({ embeds })
			return
		}
		if (interaction.deferred && !interaction.replied) {
			await interaction.editReply({ embeds })
			return
		}
		const answer = { embeds, flags: ephemeral ? MessageFlags.Ephemeral : undefined } as const
		if (interaction.replied) await interaction.followUp(answer)
		else await interaction.reply(answer)
	}

	private describe(title: string) {
		this.embed = new EmbedBuilder({ title }).setColor(this.options.color ?? 'Red')
		return this
	}
}

export function checkHexCor(color: string | null): [boolean, string] | [boolean] {
	if (color === null) return [false, '😒 | Você não pode definir a Cor como VAZIO, oque você esperava que ocorresse?']
	if (!/^#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/.test(color)) return [false, 'A Cor expecificada não é valida!']
	return [true]
}

export function checkURL(url: string | null): [boolean, string] {
	const parsed = url === null ? null : URL.parse(url)
	return parsed ? [true, `${parsed.protocol}//${parsed.host}`] : [false, 'O link é invalido!']
}
