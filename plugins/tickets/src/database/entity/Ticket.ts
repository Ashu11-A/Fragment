import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToOne, PrimaryGeneratedColumn, UpdateDateColumn, type Relation } from 'typeorm'
import type { Category } from '../../types/template'
import type { Answer, TicketEvent, User, Voice } from '../../types/ticket'
import { Claim } from './Claim'
import { Guild } from './Guild'
import { Template } from './Template'

@Entity('tickets')
export class Ticket extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@ManyToOne(() => Guild, { nullable: false })
	guild!: Relation<Guild>

	/** `null` after the panel is deleted. */
	@ManyToOne(() => Template, { nullable: true, onDelete: 'SET NULL' })
	template!: Relation<Template> | null

	@Column({ type: 'text' })
	ownerId!: string

	@Column({ type: 'text', nullable: true })
	title!: string | null

	@Column({ type: 'text', nullable: true })
	description!: string | null

	@Column({ type: 'boolean', default: false })
	closed!: boolean

	/** Set once the logs channel has the transcript. Only then can the ticket be deleted. */
	@Column({ type: 'boolean', default: false })
	transcriptSent!: boolean

	@Column({ type: 'text' })
	channelId!: string

	/** The first message of the ticket, which has its buttons. */
	@Column({ type: 'text' })
	messageId!: string

	/** `null` until the message is posted in the claim channel. */
	@OneToOne(() => Claim, { nullable: true })
	@JoinColumn()
	claim!: Relation<Claim> | null

	@Column({ type: 'simple-json', nullable: true })
	voice!: Voice | null

	/** Guests. */
	@Column({ type: 'simple-json', default: '[]' })
	users!: User[]

	/** Who claimed the ticket. */
	@Column({ type: 'simple-json', default: '[]' })
	team!: User[]

	@Column({ type: 'simple-json' })
	category!: Category

	@Column({ type: 'simple-json', default: '[]' })
	answers!: Answer[]

	@Column({ type: 'simple-json', default: '[]' })
	events!: TicketEvent[]

	@UpdateDateColumn()
	updateAt!: Date

	@CreateDateColumn()
	createAt!: Date
}
