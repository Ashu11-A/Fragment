import { BaseEntity, Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique } from 'typeorm'
import type { PaymentService } from '../../../types/billing'

/** A notification already applied. It is saved in the transaction of its change, and the unique key refuses the repeated one. */
@Entity('payment_events')
@Unique(['service', 'externalId'])
export class PaymentEvent extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'varchar', length: 16 })
	service!: PaymentService

	/** Binary collation: two notifications may differ only in case. */
	@Column({ type: 'varchar', length: 255, collation: 'utf8mb4_bin' })
	externalId!: string

	@CreateDateColumn()
	createdAt!: Date
}
