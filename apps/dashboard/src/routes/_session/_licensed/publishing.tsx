import { createFileRoute } from '@tanstack/react-router'
import { PublishingScreen } from '../../../features/publishing/PublishingScreen'

export const Route = createFileRoute('/_session/_licensed/publishing')({ component: PublishingScreen })
