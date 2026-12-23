import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { User } from './User'

@Entity('sessions')
export class Session extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	/** SHA-256 of the token, which only the cookie has. */
	@Column({ type: 'char', length: 64, unique: true })
	tokenHash!: string

	/** Tells the sessions apart in the list of the account. */
	@Column({ type: 'varchar', length: 512, nullable: true })
	userAgent!: string | null

	@Column({ type: 'datetime' })
	expiresAt!: Date

	@Column({ type: 'int' })
	userId!: number

	@ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	user!: User

	@CreateDateColumn()
	createdAt!: Date
}
