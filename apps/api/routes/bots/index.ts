import { createRouter } from '../../src/trpc'
import { activity } from './activity'
import { output } from './console'
import { create } from './create'
import { remove } from './delete'
import { get } from './get'
import { list } from './list'
import { installPlugin } from './plugins/install'
import { removePlugin } from './plugins/remove'
import { updatePlugin } from './plugins/update'
import { restart } from './restart'
import { setLanguage } from './setLanguage'
import { setMemory } from './setMemory'
import { setVariable } from './setVariable'
import { start } from './start'
import { stop } from './stop'
import { watch } from './watch'

export const bots = createRouter({
	activity,
	console: output,
	create,
	delete: remove,
	get,
	installPlugin,
	list,
	removePlugin,
	restart,
	setLanguage,
	setMemory,
	setVariable,
	start,
	stop,
	updatePlugin,
	watch,
})
