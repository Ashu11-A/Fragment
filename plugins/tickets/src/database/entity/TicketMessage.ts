import { BaseEntity, Column, CreateDateColumn, Entity, Index, ManyToOne, PrimaryGeneratedColumn, type Relation } from 'typeorm'
import type { AuthorRole } from '../../types/ticket'
import { Ticket } from './Ticket'

/** A message someone sent in a ticket, kept until the ticket is archived. */
@Entity('messages')
export class TicketMessage extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Index()
	@ManyToOne(() => Ticket, { nullable: false, onDelete: 'CASCADE' })
	ticket!: Relation<Ticket>

	@Column({ type: 'text', unique: true })
	messageId!: string

	@Column({ type: 'text' })
	authorId!: string

	@Column({ type: 'text' })
	authorName!: string

	@Column({ type: 'text' })
	role!: AuthorRole

	@Column({ type: 'text' })
	content!: string

	/** The message was deleted in Discord. The transcript still shows its text. */
	@Column({ type: 'boolean', default: false })
	deleted!: boolean

	@CreateDateColumn()
	createAt!: Date
}
