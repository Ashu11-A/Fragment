import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import type { KeyScope } from '../../types/plugin'
import { User } from './User'

/** Credential of the CLI and of the CI. */
@Entity('keys')
export class Key extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'varchar', length: 64 })
	name!: string

	@Column({ type: 'varchar', length: 32 })
	scope!: KeyScope

	/** SHA-256 of the key, which is shown only once. */
	@Column({ type: 'char', length: 64, unique: true })
	tokenHash!: string

	@Column({ type: 'int' })
	userId!: number

	@ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	user!: User

	@CreateDateColumn()
	createdAt!: Date
}
