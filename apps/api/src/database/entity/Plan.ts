import { BaseEntity, Column, Entity, PrimaryColumn } from 'typeorm'

/** The rows come from `seeder.ts`. */
@Entity('plans')
export class Plan extends BaseEntity {
	/** `free`, `pro` or `enterprise`. */
	@PrimaryColumn({ type: 'varchar', length: 32 })
	id!: string

	@Column({ type: 'varchar', length: 64 })
	name!: string

	/** Monthly, in cents of real. Null while the price is not decided. */
	@Column({ type: 'int', nullable: true })
	price!: number | null

	/** Null is unlimited. */
	@Column({ type: 'int', nullable: true })
	maxBots!: number | null

	/** Free plugins in each bot. Null is unlimited. */
	@Column({ type: 'int', nullable: true })
	maxPlugins!: number | null

	/** Of each bot. */
	@Column({ type: 'int' })
	memoryMb!: number

	/** Of each bot. */
	@Column({ type: 'int' })
	cpu!: number
}
