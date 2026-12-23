import { createRouter } from '../../src/trpc'
import { acceptLicense } from './acceptLicense'
import { current } from './current'
import { endSession } from './endSession'
import { sessions } from './sessions'
import { unlink } from './unlink'

export const auth = createRouter({ acceptLicense, current, endSession, sessions, unlink })
