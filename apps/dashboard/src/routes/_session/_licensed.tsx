import { createFileRoute } from '@tanstack/react-router'
import { LicenseScreen } from '../../features/auth/LicenseScreen'
import { Layout } from '../../features/layout/Layout'

/** Until the current license is accepted, its text takes the place of every screen below, which do not load. */
export const Route = createFileRoute('/_session/_licensed')({
	beforeLoad: ({ context: { account: { license } } }) => {
		if (license.accepted !== license.current) throw new Error('License not accepted')
	},
	errorComponent: LicenseScreen,
	component: Layout,
})
