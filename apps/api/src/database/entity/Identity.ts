import { BaseEntity, Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm'
import type { OAuthService } from '../../types/account'
import { User } from './User'

/** A login of an account in another service. Only `service` + `externalId` finds the account. */
@Entity('identities')
@Unique(['service', 'externalId'])
@Unique(['userId', 'service'])
export class Identity extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'varchar', length: 16 })
	service!: OAuthService

	@Column({ type: 'varchar', length: 255 })
	externalId!: string

	/** Only when the service says it is verified. It warns about a repeated e-mail and never opens a session. */
	@Index()
	@Column({ type: 'varchar', length: 320, nullable: true })
	email!: string | null

	@Column({ type: 'int' })
	userId!: number

	@ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
	@JoinColumn({ name: 'userId' })
	user!: User
}
