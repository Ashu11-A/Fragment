import { Command } from '@fragment/plugin-sdk'

export const ping = new Command({
	name: 'ping',
	description: 'Verifica se o bot está respondendo',
	async run(interaction) {
		await interaction.reply('Pong! O bot está funcionando.')
	},
})
