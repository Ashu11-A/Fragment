import { BaseEntity, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm'

/** A machine that runs bots through the daemon. */
@Entity('nodes')
export class Node extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'varchar', length: 64 })
	name!: string

	/** SHA-256 of the token, which is shown only once. */
	@Column({ type: 'char', length: 64, unique: true })
	tokenHash!: string

	/** Informed in `hello`. Null until the first connection. */
	@Column({ type: 'int', nullable: true })
	memoryMb!: number | null

	/** Informed in `hello`. Null until the first connection. */
	@Column({ type: 'double', nullable: true })
	cpu!: number | null

	/** Receives no new bot. The current ones keep running. */
	@Column({ type: 'boolean', default: false })
	maintenance!: boolean

	@CreateDateColumn()
	createdAt!: Date
}
