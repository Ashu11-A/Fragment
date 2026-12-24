import { createFileRoute } from '@tanstack/react-router'
import { NodeScreen } from '../../../../features/nodes/NodeScreen'

export const Route = createFileRoute('/_session/_licensed/_admin/admin/nodes')({
	component: NodeScreen,
})
