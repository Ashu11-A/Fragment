import { Field } from '../../shared/ui/Field'
import { Select } from '../../shared/ui/Select'
import { isHidden, visibleValue, type SavedVariable, type Variable } from './variables'

const inputTypes = { string: 'text', number: 'number', secret: 'password' }

/** Input with the name of the variable. The manifest chooses its type. */
export function VariableField({ variable, saved }: { variable: Variable, saved?: SavedVariable }) {
	const { name, description, type, required, default: fallback } = variable
	const hasHidden = isHidden(variable, saved)
	const hint = [
		description,
		fallback && `Padrão: ${fallback}`,
		!required && !fallback && 'Opcional',
		hasHidden && 'Já tem um valor, que não aparece. Preencha só para trocar',
	].filter(Boolean).join(' · ')
	const props = { name, label: name, hint, required: required && !fallback && !hasHidden, defaultValue: visibleValue(variable, saved) }
	if (type === 'boolean') {
		return (
			<Select {...props}>
				<option value="">{fallback ? 'Usar o padrão' : 'Sem valor'}</option>
				<option value="true">Sim (true)</option>
				<option value="false">Não (false)</option>
			</Select>
		)
	}
	return <Field {...props} type={inputTypes[type]} step={type === 'number' ? 'any' : undefined} autoComplete={type === 'secret' ? 'new-password' : 'off'} />
}
