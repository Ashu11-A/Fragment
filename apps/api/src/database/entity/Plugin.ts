import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { User } from './User'

@Entity('plugins')
export class Plugin extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	/** Comes from the file and never changes. */
	@Column({ type: 'varchar', length: 64, unique: true })
	key!: string

	@Column({ type: 'int' })
	userId!: number

	/** The creator, who sent the first version. */
	@ManyToOne(() => User, { nullable: false })
	@JoinColumn({ name: 'userId' })
	user!: User

	/** In cents of real. Zero is free. */
	@Column({ type: 'int', default: 0 })
	price!: number

	@CreateDateColumn()
	createdAt!: Date
}
