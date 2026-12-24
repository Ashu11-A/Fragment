import type { APIEmbed } from 'discord.js'
import { BaseEntity, Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn, type Relation } from 'typeorm'
import type { Category, Question, Select, System, TemplateType } from '../../types/template'
import { Guild } from './Guild'

/** A panel: the message where members open tickets. */
@Entity('templates')
export class Template extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@ManyToOne(() => Guild, { nullable: false })
	guild!: Relation<Guild>

	@Column({ type: 'text' })
	messageId!: string

	@Column({ type: 'text' })
	channelId!: string

	@Column({ type: 'text', default: 'button' })
	type!: TemplateType

	@Column({ type: 'simple-json', default: '[]' })
	selects!: Select[]

	@Column({ type: 'simple-json', default: '[]' })
	categories!: Category[]

	@Column({ type: 'simple-json', default: '[]' })
	questions!: Question[]

	@Column({ type: 'simple-json' })
	embed!: APIEmbed

	/** Edit buttons already used, by id. */
	@Column({ type: 'simple-json', default: '{}' })
	properties!: Record<string, boolean>

	@Column({ type: 'simple-json', default: '[]' })
	systems!: System[]

	@CreateDateColumn()
	createAt!: Date

	@UpdateDateColumn()
	updateAt!: Date
}
