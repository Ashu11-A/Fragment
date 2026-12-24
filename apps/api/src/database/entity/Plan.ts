import { BaseEntity, Column, Entity, PrimaryColumn } from 'typeorm'

/** The rows come from `seeder.ts`. */
@Entity('plans')
export class Plan extends BaseEntity {
	/** `free`, `pro` or `enterprise`. */
	@PrimaryColumn({ type: 'varchar', length: 32 })
	id!: string

	@Column({ type: 'varchar', length: 64 })
	name!: string

	/** Monthly, in cents of real. Null only in a database from before the prices, until the next start. */
	@Column({ type: 'int', nullable: true })
	price!: number | null

	/** Null is unlimited. */
	@Column({ type: 'int', nullable: true })
	maxBots!: number | null

	/** Free plugins in each bot. Null is unlimited. */
	@Column({ type: 'int', nullable: true })
	maxPlugins!: number | null

	/** Of each new bot, and the smallest choice. */
	@Column({ type: 'int' })
	memoryMb!: number

	/** Largest choice for a bot. Null when the memory is fixed. */
	@Column({ type: 'int', nullable: true })
	maxMemoryMb!: number | null

	/** Over the bots switched on. Null without a total. */
	@Column({ type: 'int', nullable: true })
	totalMemoryMb!: number | null

	/** Of each bot. */
	@Column({ type: 'int' })
	cpu!: number
}
