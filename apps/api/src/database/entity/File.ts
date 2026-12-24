import { BaseEntity, Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm'

/** A compiled plugin. The content stays outside the database, one file for each `sha256`. */
@Entity('files')
export class File extends BaseEntity {
	@PrimaryColumn({ type: 'char', length: 64 })
	sha256!: string

	/** In bytes. */
	@Column({ type: 'int' })
	size!: number

	@CreateDateColumn()
	createdAt!: Date
}
