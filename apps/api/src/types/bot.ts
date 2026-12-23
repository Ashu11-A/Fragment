import type { BotToApi } from '@fragment/protocol/bot'
import type { DaemonToApi } from '@fragment/protocol/daemon'

export type BotStatus = Extract<DaemonToApi, { name: 'instance.status' }>['data']['state']
export type ActivityLevel = Extract<BotToApi, { name: 'activity' }>['data']['level']
