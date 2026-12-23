import type { BotToApi } from '@fragment/protocol/bot'

export type Activity = Extract<BotToApi, { name: 'activity' }>['data']
