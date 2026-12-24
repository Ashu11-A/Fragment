import { BaseEntity, Column, Entity, PrimaryGeneratedColumn } from 'typeorm'
import type { Role } from '../../types/ticket'

/** Support settings of a server. */
@Entity('configs')
export class Config extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'decimal', precision: 3, nullable: true })
	claimLimit!: number | null

	@Column({ type: 'decimal', precision: 3, nullable: true })
	limit!: number | null

	/** Channel where the team claims the tickets. */
	@Column({ type: 'text', nullable: true })
	claimId!: string | null

	/** Channel that receives the transcripts. */
	@Column({ type: 'text', nullable: true })
	logsId!: string | null

	@Column({ type: 'simple-json', default: '[]' })
	roles!: Role[]
}
