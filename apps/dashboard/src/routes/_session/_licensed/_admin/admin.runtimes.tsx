import { createFileRoute } from '@tanstack/react-router'
import { RuntimeScreen } from '../../../../features/admin/RuntimeScreen'

export const Route = createFileRoute('/_session/_licensed/_admin/admin/runtimes')({
	component: RuntimeScreen,
})
