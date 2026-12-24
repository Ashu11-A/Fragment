import { BaseEntity, Column, Entity, PrimaryGeneratedColumn } from 'typeorm'

/** The message in the claim channel where the team claims a ticket. */
@Entity('claims')
export class Claim extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'text' })
	channelId!: string

	@Column({ type: 'text' })
	messageId!: string
}
