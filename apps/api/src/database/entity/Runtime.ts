import { BaseEntity, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm'

/** A version of the bot. The first one comes from `seeder.ts`. */
@Entity('runtimes')
export class Runtime extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	/** Always with the digest. */
	@Column({ type: 'varchar', length: 512 })
	image!: string

	/** Version of the SDK inside the image. */
	@Column({ type: 'varchar', length: 64 })
	sdk!: string

	/** The one of every bot without a version of its own. Only one row has it. */
	@Column({ type: 'boolean', default: false })
	promoted!: boolean

	@CreateDateColumn()
	createdAt!: Date
}
