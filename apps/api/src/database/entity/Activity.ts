import { BaseEntity, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import type { ActivityLevel } from '../../types/bot'
import { Bot } from './Bot'

/** What a bot did or what failed in it. */
@Entity('activities')
export class Activity extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	botId!: number

	@ManyToOne(() => Bot, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'botId' })
	bot!: Bot

	@Index()
	@Column({ type: 'datetime', precision: 3 })
	at!: Date

	@Column({ type: 'varchar', length: 8 })
	level!: ActivityLevel

	/** Key of the plugin. Null when it comes from the bot itself. */
	@Column({ type: 'varchar', length: 64, nullable: true })
	plugin!: string | null

	@Column({ type: 'text' })
	message!: string
}
