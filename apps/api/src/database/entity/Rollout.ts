import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, type EntityManager } from 'typeorm'
import { Bot } from './Bot'
import { Runtime } from './Runtime'

/** Release of a bot version in batches. A new one takes the place of the previous row. */
@Entity('rollouts')
export class Rollout extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	runtimeId!: number

	@ManyToOne(() => Runtime, { nullable: false })
	@JoinColumn({ name: 'runtimeId' })
	runtime!: Runtime

	@Column({ type: 'varchar', length: 16, default: 'running' })
	state!: 'running' | 'stopped' | 'finished'

	/** Bots that received the version from this rollout. */
	@Column({ type: 'int', default: 0 })
	moved!: number

	/** `moved` and the bots still to receive it, counted again in each batch. */
	@Column({ type: 'int' })
	total!: number

	@Column({ type: 'int', nullable: true })
	failedBotId!: number | null

	/** The bot that stopped the rollout. */
	@ManyToOne(() => Bot, { onDelete: 'SET NULL' })
	@JoinColumn({ name: 'failedBotId' })
	failedBot!: Bot | null

	@Column({ type: 'text', nullable: true })
	reason!: string | null

	@CreateDateColumn()
	createdAt!: Date

	/** The current rollout, which nobody else changes until the end of the transaction. */
	static lockCurrent(manager: EntityManager) {
		return manager.findOne(Rollout, { where: {}, order: { id: 'DESC' }, lock: { mode: 'pessimistic_write' } })
	}
}
