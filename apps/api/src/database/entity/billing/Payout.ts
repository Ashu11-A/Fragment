import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm'
import { User } from '../User'

/** What an administrator paid to a creator, outside the system, for the Stripe sales. */
@Entity('payouts')
export class Payout extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	userId!: number

	/** The creator. */
	@ManyToOne(() => User, { nullable: false })
	@JoinColumn({ name: 'userId' })
	user!: User

	/** In cents, with the deductions applied. */
	@Column({ type: 'int' })
	amount!: number

	@Column({ type: 'int' })
	adminId!: number

	/** Who registered it. */
	@ManyToOne(() => User, { nullable: false })
	@JoinColumn({ name: 'adminId' })
	admin!: User

	@CreateDateColumn()
	createdAt!: Date
}
