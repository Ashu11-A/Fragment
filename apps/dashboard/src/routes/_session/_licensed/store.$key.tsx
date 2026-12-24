import { createFileRoute } from '@tanstack/react-router'
import { DetailScreen } from '../../../features/store/DetailScreen'

export const Route = createFileRoute('/_session/_licensed/store/$key')({
	component: () => <DetailScreen pluginKey={Route.useParams().key} />,
})
