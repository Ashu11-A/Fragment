import { createFileRoute } from '@tanstack/react-router'
import { ListScreen } from '../../../features/bots/ListScreen'

export const Route = createFileRoute('/_session/_licensed/bots/')({ component: ListScreen })
