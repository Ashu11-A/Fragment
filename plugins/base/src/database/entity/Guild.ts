import { BaseEntity, Entity, PrimaryColumn } from 'typeorm'

/** A server the bot is in. */
@Entity('guilds')
export class Guild extends BaseEntity {
	@PrimaryColumn({ type: 'text' })
	guildId!: string
}
