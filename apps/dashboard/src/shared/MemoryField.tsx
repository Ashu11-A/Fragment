import type { Outputs } from './api'
import { formatMemory } from './memory'
import { Select } from './ui/Select'

interface MemoryFieldProps {
	memory: NonNullable<Outputs['billing']['memory']>
	/** In MB. Without it, the smallest option, which is the one a new bot receives. */
	defaultValue?: number
}

/** Goes in a form as `memoryMb`. */
export function MemoryField({ memory: { options, usedMb, totalMb }, defaultValue }: MemoryFieldProps) {
	return (
		<Select
			label="Memória"
			name="memoryMb"
			defaultValue={defaultValue}
			hint={`Os bots ligados usam ${formatMemory(usedMb)} de ${formatMemory(totalMb)}.`}
		>
			{options.map(option => <option key={option} value={option}>{formatMemory(option)}</option>)}
		</Select>
	)
}
