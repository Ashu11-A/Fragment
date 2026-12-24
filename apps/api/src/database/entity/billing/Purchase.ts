import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm'
import type { PaymentService, PurchaseStatus, RefundStatus } from '../../../types/billing'
import { Plugin } from '../Plugin'
import { User } from '../User'
import { Connection } from './Connection'
import { Payout } from './Payout'

/** The sale of a plugin. The values are in cents and do not follow a later change of the price. */
@Entity('purchases')
@Unique(['service', 'externalId'])
export class Purchase extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	userId!: number

	/** The buyer. */
	@ManyToOne(() => User, { nullable: false })
	@JoinColumn({ name: 'userId' })
	user!: User

	@Column({ type: 'int' })
	pluginId!: number

	@ManyToOne(() => Plugin, { nullable: false })
	@JoinColumn({ name: 'pluginId' })
	plugin!: Plugin

	@Column({ type: 'varchar', length: 16 })
	service!: PaymentService

	/** The payment in the service. Null until there is one. Binary collation: the identifiers may differ only in case. */
	@Column({ type: 'varchar', length: 255, collation: 'utf8mb4_bin', nullable: true })
	externalId!: string | null

	@Column({ type: 'int', nullable: true })
	connectionId!: number | null

	/** The Mercado Pago account that receives the sale, also after the creator connects another. Null when the platform receives it. */
	@ManyToOne(() => Connection)
	@JoinColumn({ name: 'connectionId' })
	connection!: Connection | null

	/** What the buyer pays. */
	@Column({ type: 'int' })
	amount!: number

	/** Part of the platform. */
	@Column({ type: 'int' })
	fee!: number

	/** Part of the creator, before any refund. */
	@Column({ type: 'int' })
	share!: number

	/** What went back to the buyer. */
	@Column({ type: 'int', default: 0 })
	refunded!: number

	@Column({ type: 'varchar', length: 16, default: 'pending' })
	status!: PurchaseStatus

	/** Null when no refund is open. */
	@Column({ type: 'varchar', length: 16, nullable: true })
	refundStatus!: RefundStatus | null

	/** Why the service refused the refund. */
	@Column({ type: 'text', nullable: true })
	refundReason!: string | null

	@Column({ type: 'int', nullable: true })
	payoutId!: number | null

	/** The only payout that paid the sale. A later refund does not change it. */
	@ManyToOne(() => Payout)
	@JoinColumn({ name: 'payoutId' })
	payout!: Payout | null

	/** Part of the creator already counted in payouts. The difference to the current part is what the next payout pays or deducts. */
	@Column({ type: 'int', default: 0 })
	settled!: number

	@Column({ type: 'datetime', nullable: true })
	paidAt!: Date | null

	@CreateDateColumn()
	createdAt!: Date
}
