import { BaseEntity, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm'
import { Bot } from './Bot'
import { Plugin } from './Plugin'
import { PluginRelease } from './PluginRelease'

/** A plugin installed in a bot, always in an exact version. */
@Entity('bot_plugins')
@Unique(['botId', 'pluginId'])
export class BotPlugin extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	botId!: number

	@ManyToOne(() => Bot, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'botId' })
	bot!: Bot

	@Column({ type: 'int' })
	pluginId!: number

	@ManyToOne(() => Plugin, { nullable: false })
	@JoinColumn({ name: 'pluginId' })
	plugin!: Plugin

	@Column({ type: 'int' })
	releaseId!: number

	/** The version that goes to the daemon. */
	@ManyToOne(() => PluginRelease, { nullable: false })
	@JoinColumn({ name: 'releaseId' })
	release!: PluginRelease

	/** Null until the bot starts with the plugin for the first time. */
	@Column({ type: 'int', nullable: true })
	confirmedReleaseId!: number | null

	/** The last version that started. A failed update returns to it. */
	@ManyToOne(() => PluginRelease)
	@JoinColumn({ name: 'confirmedReleaseId' })
	confirmedRelease!: PluginRelease | null

	/** Why the last change failed. Null when it worked. */
	@Column({ type: 'text', nullable: true })
	failure!: string | null
}
