import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm'
import type { PaymentService, SubscriptionStatus } from '../../../types/billing'
import { Plan } from '../Plan'
import { User } from '../User'

/** A monthly charge of an account. */
@Entity('subscriptions')
@Unique(['service', 'externalId'])
export class Subscription extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	userId!: number

	@ManyToOne(() => User, { nullable: false })
	@JoinColumn({ name: 'userId' })
	user!: User

	/** The same as `userId` while the status is `active` or `late`, and null otherwise. The unique key refuses a second active one. */
	@Column({ type: 'int', nullable: true, unique: true })
	activeUserId!: number | null

	@Column({ type: 'varchar', length: 32 })
	planId!: string

	@ManyToOne(() => Plan, { nullable: false })
	@JoinColumn({ name: 'planId' })
	plan!: Plan

	@Column({ type: 'varchar', length: 16 })
	service!: PaymentService

	/** Null until the service creates it. Binary collation: the identifiers of a service may differ only in case. */
	@Column({ type: 'varchar', length: 255, collation: 'utf8mb4_bin', nullable: true })
	externalId!: string | null

	/** The last confirmed charge, in the service. Its refund or chargeback ends the subscription. */
	@Column({ type: 'varchar', length: 255, collation: 'utf8mb4_bin', nullable: true })
	paymentId!: string | null

	/** Monthly, in cents. Keeps the price of the moment of the checkout. */
	@Column({ type: 'int' })
	price!: number

	@Column({ type: 'varchar', length: 16, default: 'pending' })
	status!: SubscriptionStatus

	/** End of the paid period, given by the service. Null while nothing was paid. */
	@Column({ type: 'datetime', nullable: true })
	paidUntil!: Date | null

	/** When the renewal was cancelled. The plan stays until `paidUntil`. */
	@Column({ type: 'datetime', nullable: true })
	cancelledAt!: Date | null

	@CreateDateColumn()
	createdAt!: Date
}
