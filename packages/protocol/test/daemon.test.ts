import { expect, test } from 'bun:test'
import api from '../fixtures/daemon/api.json'
import daemon from '../fixtures/daemon/daemon.json'
import { apiToDaemon, daemonToApi } from '../src/daemon'

test('reads the fixtures shared with the daemon', () => {
	expect<unknown>(api.map(message => apiToDaemon.parse(message))).toEqual(api)
	expect<unknown>(daemon.map(message => daemonToApi.parse(message))).toEqual(daemon)
})
