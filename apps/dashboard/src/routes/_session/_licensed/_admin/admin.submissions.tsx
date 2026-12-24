import { createFileRoute } from '@tanstack/react-router'
import { SubmissionScreen } from '../../../../features/admin/SubmissionScreen'

export const Route = createFileRoute('/_session/_licensed/_admin/admin/submissions')({
	component: SubmissionScreen,
})
