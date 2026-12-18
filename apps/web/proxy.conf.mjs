import { env } from 'node:process'

import { API_PREFIX } from '@expim/contract/constants'

const LOCAL_HOST = '127.0.0.1'
const DEFAULT_API_PORT = 3000
const port = env.EXPIM_API_PORT ?? DEFAULT_API_PORT
const target = env.EXPIM_API_ORIGIN ?? `http://${LOCAL_HOST}:${port}`

export default {
  [`${API_PREFIX}/**`]: {
    target,
  },
}
