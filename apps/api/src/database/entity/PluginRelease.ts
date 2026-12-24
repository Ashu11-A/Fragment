import type { Manifest } from '@fragment/protocol/manifest'
import { BaseEntity, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm'
import type { ReleaseStatus } from '../../types/plugin'
import { File } from './File'
import { Plugin } from './Plugin'

/** A version of a plugin. It is a submission while `pending`, and its content cannot change once approved. */
@Entity('plugin_releases')
@Unique(['pluginId', 'version'])
export class PluginRelease extends BaseEntity {
	@PrimaryGeneratedColumn()
	id!: number

	@Column({ type: 'int' })
	pluginId!: number

	@ManyToOne(() => Plugin, { nullable: false })
	@JoinColumn({ name: 'pluginId' })
	plugin!: Plugin

	/** Binary collation: versions that differ only in case are not the same. */
	@Column({ type: 'varchar', length: 64, collation: 'utf8mb4_bin' })
	version!: string

	/** Extracted from the file by a node, never declared by the author. */
	@Column({ type: 'json' })
	manifest!: Manifest

	@Column({ type: 'char', length: 64 })
	sha256!: string

	@ManyToOne(() => File, { nullable: false })
	@JoinColumn({ name: 'sha256' })
	file!: File

	@Column({ type: 'varchar', length: 16, default: 'pending' })
	status!: ReleaseStatus

	/** Ed25519, in base64. Null until the approval. */
	@Column({ type: 'varchar', length: 88, nullable: true })
	signature!: string | null

	/** Why it was refused. */
	@Column({ type: 'text', nullable: true })
	reason!: string | null

	@CreateDateColumn()
	createdAt!: Date
}
