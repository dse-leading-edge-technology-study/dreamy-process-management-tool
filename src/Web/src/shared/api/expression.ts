export function evaluateArithmetic(
  expression: string,
  values: Record<string, number>,
): number {
  const tokens =
    expression.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|[()+*/-]|\S/g) ?? []
  let position = 0
  const fail = (): never => {
    throw new Error('invalid-expression')
  }
  const atom = (): number => {
    const token = tokens[position++]
    if (token === '-') return -atom()
    if (token === '+') return atom()
    if (token === '(') {
      const result = sum()
      if (tokens[position++] !== ')') fail()
      return result
    }
    if (/^\d+(?:\.\d+)?$/.test(token ?? '')) return Number(token)
    if (token && Object.hasOwn(values, token) && Number.isFinite(values[token]))
      return values[token]
    return fail()
  }
  const product = (): number => {
    let result = atom()
    while (tokens[position] === '*' || tokens[position] === '/') {
      const operator = tokens[position++],
        right = atom()
      result = operator === '*' ? result * right : result / right
    }
    return result
  }
  const sum = (): number => {
    let result = product()
    while (tokens[position] === '+' || tokens[position] === '-') {
      const operator = tokens[position++],
        right = product()
      result = operator === '+' ? result + right : result - right
    }
    return result
  }
  const result = sum()
  if (position !== tokens.length || !Number.isFinite(result)) fail()
  return result
}
