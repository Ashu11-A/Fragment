import { BaseEntity, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm'
import { Bot } from './Bot'

/** Value of a plugin variable in one bot. */
@Entity('settings')
@Unique(['botId', 'plugin', 'name'])
export class Setting extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	botId!: number

	@ManyToOne(() => Bot, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'botId' })
	bot!: Bot

	/** Key of the plugin. */
	@Column({ type: 'varchar', length: 64 })
	plugin!: string

	/** Binary collation: variables that differ only in case are not the same. */
	@Column({ type: 'varchar', length: 128, collation: 'utf8mb4_bin' })
	name!: string

	/** Encrypted by the `Vault` when `secret`. */
	@Column({ type: 'text' })
	value!: string

	@Column({ type: 'boolean', default: false })
	secret!: boolean
}
