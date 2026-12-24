import type { PluginContext } from '@fragment/plugin-sdk'
import type { CallService } from '../services/Call'

export function registerVoice(ctx: PluginContext, calls: CallService) {
	ctx.event({
		name: 'emptyCall',
		event: 'voiceStateUpdate',
		async run({ channelId, guild }, current) {
			if (channelId && channelId !== current.channelId) await calls.closeEmpty(guild, channelId)
		},
	})
}
