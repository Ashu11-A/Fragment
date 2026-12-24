import { UserError, type PluginContext } from '@fragment/plugin-sdk'
import { Colors, PermissionFlagsBits, type Guild as DiscordGuild, type GuildMember, type OverwriteData, type PermissionsBitField, type Role as DiscordRole } from 'discord.js'
import { Claim } from '../database/entity/Claim'
import { Config } from '../database/entity/Config'
import { Guild } from '../database/entity/Guild'
import { Ticket } from '../database/entity/Ticket'
import type { Role, TicketEvent, User } from '../types/ticket'
import { renderClaim } from '../views/claim'
import { renderNotice } from '../views/ticket'
import { findChannel, publishMessage, type TeamChannels } from './Channel'
import type { TicketService } from './Ticket'

/** Rules of the claim channel, where the team chooses the tickets to answer. */
export class ClaimService {
	constructor(private readonly ctx: PluginContext, private readonly channels: TeamChannels, private readonly tickets: TicketService) {}

	/** Shows the current state of the ticket in the claim channel. */
	async publish(ticket: Ticket, guild: DiscordGuild) {
		const channel = await this.channels.open(guild, 'claimId')
		const { claim } = ticket
		// After the channel is created again, the message of the claim is in the deleted one.
		const current = claim?.channelId === channel.id ? claim.messageId : undefined
		if (!current) await channel.permissionOverwrites.set(this.listOverwrites(guild, await this.findRoles(guild.id)))
		const messageId = await publishMessage(channel, current, renderClaim(ticket, guild, this.ctx.t))
		if (messageId === current) return
		const location = { channelId: channel.id, messageId }
		if (claim) {
			await Claim.update(claim.id, location)
			return
		}
		const { identifiers: [created] } = await Claim.insert(location)
		await Ticket.update(ticket.id, { claim: created })
	}

	/** Posts the message of a ticket in the claim channel again after someone deletes it. */
	async restoreMessage(messageId: string, guild: DiscordGuild) {
		const ticket = await Ticket.findOne({ where: { claim: { messageId } }, relations: { claim: true } })
		if (ticket) await this.publish(ticket, guild)
	}

	/** Staff are the administrators and who has a support role. */
	async isStaff({ guild, roles }: GuildMember, permissions: PermissionsBitField) {
		return permissions.has(PermissionFlagsBits.Administrator) || (await this.findRoles(guild.id)).some(({ id }) => roles.cache.has(id))
	}

	async requireStaff(member: GuildMember, permissions: PermissionsBitField) {
		if (!await this.isStaff(member, permissions)) throw new UserError(this.ctx.t('error.permission'))
	}

	async claim(ticket: Ticket, member: GuildMember, permissions: PermissionsBitField) {
		await this.requireStaff(member, permissions)
		const { t } = this.ctx
		const { guild, user } = member
		const claimant = { id: user.id, name: user.username, displayName: user.displayName }
		const event = { user: { id: user.id, name: user.username }, message: t('ticket.claimed'), date: new Date().toISOString() }
		if (!await this.saveClaimant(ticket, claimant, event)) throw new UserError(t('error.claimed'))
		await ticket.reload()
		await this.tickets.updateAccess(ticket, guild)
		await findChannel(guild, ticket.channelId)?.send(renderNotice(event.message, user, Colors.Green))
		await this.publish(ticket, guild)
	}

	/** The name is stored again when the role is already there. */
	async addRole(guild: DiscordGuild, { id, name }: DiscordRole) {
		// Everyone has this role, so everyone would be staff.
		if (id === guild.id) throw new UserError(this.ctx.t('error.everyone'))
		await this.changeRoles(guild, roles => [...roles.filter(role => role.id !== id), { id, name }])
	}

	async removeRole(guild: DiscordGuild, { id }: DiscordRole) {
		await this.changeRoles(guild, roles => {
			if (!roles.some(role => role.id === id)) throw new UserError(this.ctx.t('error.role'))
			return roles.filter(role => role.id !== id)
		})
	}

	/** The channel comes first, so that a refusal of Discord leaves the row as it was. */
	private async changeRoles(guild: DiscordGuild, change: (roles: Role[]) => Role[]) {
		const channel = await this.channels.open(guild, 'claimId')
		const { configs } = await this.findGuild(guild.id)
		const roles = change(configs.roles)
		await channel.permissionOverwrites.set(this.listOverwrites(guild, roles))
		await Config.update(configs.id, { roles })
	}

	/** One statement checks and writes, so that only the first of two simultaneous claims stays. */
	private async saveClaimant({ id, events }: Ticket, claimant: User, event: TicketEvent) {
		const { affected } = await Ticket.createQueryBuilder()
			.update()
			.set({ team: [claimant], events: [...events, event] })
			.where('id = :id AND team = :nobody', { id, nobody: '[]' })
			.execute()
		return affected === 1
	}

	private async findRoles(guildId: string) {
		return (await this.findGuild(guildId)).configs.roles
	}

	private findGuild(guildId: string) {
		return Guild.findOneOrFail({ where: { guildId }, relations: { configs: true } })
	}

	/** Discord refuses the whole list when it has a deleted role. */
	private listOverwrites(guild: DiscordGuild, roles: Role[]): OverwriteData[] {
		return [
			{ id: guild.id, deny: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] },
			...roles.filter(({ id }) => guild.roles.cache.has(id)).map(({ id }) => ({
				id,
				allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.AddReactions, PermissionFlagsBits.ReadMessageHistory],
			})),
		]
	}
}
