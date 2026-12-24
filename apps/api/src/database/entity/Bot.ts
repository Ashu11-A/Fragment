import { BaseEntity, Column, CreateDateColumn, DeleteDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import type { BotStatus } from '../../types/bot'
import { Node } from './Node'
import { Runtime } from './Runtime'
import { User } from './User'

@Entity('bots')
export class Bot extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'varchar', length: 64 })
	name!: string

	/** Discord token, encrypted by the `Vault`. */
	@Column({ type: 'text' })
	token!: string

	@Column({ type: 'varchar', length: 16, default: 'pt-BR' })
	language!: string

	/** What the owner asked for. `status` is what the node reported. */
	@Column({ type: 'boolean', default: true })
	enabled!: boolean

	/** Goes up in each change that reaches the daemon. */
	@Column({ type: 'int', default: 1 })
	generation!: number

	/** Of the container. */
	@Column({ type: 'int', default: 512 })
	memoryMb!: number

	/** Part of the credential of the bot. Raising it revokes the previous one. */
	@Column({ type: 'int', default: 1 })
	credentialVersion!: number

	/** Null until the node reports the first one. */
	@Column({ type: 'varchar', length: 16, nullable: true })
	status!: BotStatus | null

	@Column({ type: 'text', nullable: true })
	statusReason!: string | null

	@Column({ type: 'int' })
	userId!: number

	/** The owner. */
	@ManyToOne(() => User, { nullable: false })
	@JoinColumn({ name: 'userId' })
	user!: User

	@Column({ type: 'int' })
	nodeId!: number

	@ManyToOne(() => Node, { nullable: false })
	@JoinColumn({ name: 'nodeId' })
	node!: Node

	/** Set by a rollout. Null while the bot uses the promoted version. */
	@Column({ type: 'int', nullable: true })
	runtimeId!: number | null

	@ManyToOne(() => Runtime)
	@JoinColumn({ name: 'runtimeId' })
	runtime!: Runtime | null

	/** Where the bot returns if it fails. It outlives the confirmed start, until the rollout finishes or another version replaces it. */
	@Column({ type: 'int', nullable: true })
	previousRuntimeId!: number | null

	/** Received `runtimeId` and did not confirm a start with it yet. */
	@Column({ type: 'boolean', default: false })
	runtimePending!: boolean

	@CreateDateColumn()
	createdAt!: Date

	/** Hidden from every query until the node confirms the removal, when the row is deleted. */
	@DeleteDateColumn()
	deletedAt!: Date | null
}
