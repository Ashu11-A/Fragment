const decimal = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 })

export const formatMemory = (memoryMb: number) => memoryMb < 1024 ? `${memoryMb} MB` : `${decimal.format(memoryMb / 1024)} GB`
