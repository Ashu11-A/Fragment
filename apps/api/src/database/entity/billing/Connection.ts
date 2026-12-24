import { BaseEntity, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm'
import { User } from '../User'

/** A Mercado Pago account of a creator. The last connected one receives the sales, and the others stay for the older sales. */
@Entity('connections')
@Unique(['externalId', 'userId'])
export class Connection extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	userId!: number

	@ManyToOne(() => User, { nullable: false })
	@JoinColumn({ name: 'userId' })
	user!: User

	/** The account in Mercado Pago. */
	@Column({ type: 'varchar', length: 64 })
	externalId!: string

	/** Encrypted by the `Vault`. */
	@Column({ type: 'text' })
	accessToken!: string

	/** Encrypted by the `Vault`. Each renewal replaces it too. */
	@Column({ type: 'text' })
	refreshToken!: string

	@Column({ type: 'datetime' })
	expiresAt!: Date

	/** Mercado Pago refused the renewal. The creator has to connect again. */
	@Column({ type: 'boolean', default: false })
	lost!: boolean

	/** Microseconds, because the order decides which account receives the sales. */
	@Column({ type: 'datetime', precision: 6 })
	connectedAt!: Date

	/** The creator stopped the sales through Mercado Pago. The tokens still serve the older sales. */
	@Column({ type: 'datetime', nullable: true })
	disconnectedAt!: Date | null
}
