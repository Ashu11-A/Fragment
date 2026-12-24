import { BaseEntity, Column, Entity, JoinColumn, OneToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm'
import { Config } from './Config'

/** A server the bot is in. */
@Entity('guilds')
export class Guild extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	/** Id of the server in Discord. */
	@Column({ type: 'text', unique: true })
	guildId!: string

	@OneToOne(() => Config, { nullable: false })
	@JoinColumn()
	configs!: Relation<Config>
}
