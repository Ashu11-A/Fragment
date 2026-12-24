import { createFileRoute } from '@tanstack/react-router'
import { CreationScreen } from '../../../features/bots/CreationScreen'

export const Route = createFileRoute('/_session/_licensed/bots/new')({ component: CreationScreen })
