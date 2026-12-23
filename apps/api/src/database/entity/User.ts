import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { Plan } from './Plan'

/** An account. Its logins are in `Identity`. */
@Entity('users')
export class User extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'varchar', length: 128 })
	name!: string

	@Column({ type: 'varchar', length: 512, nullable: true })
	avatarUrl!: string | null

	@Column({ type: 'boolean', default: false })
	admin!: boolean

	@Column({ type: 'varchar', length: 32, nullable: true })
	licenseVersion!: string | null

	@Column({ type: 'datetime', nullable: true })
	licenseAcceptedAt!: Date | null

	@Column({ type: 'varchar', length: 32, default: 'free' })
	planId!: string

	@ManyToOne(() => Plan, { nullable: false })
	@JoinColumn({ name: 'planId' })
	plan!: Plan

	@CreateDateColumn()
	createdAt!: Date
}
