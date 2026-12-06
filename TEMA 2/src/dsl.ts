export type Quantity = { value: number; unit: string }
export type RuntimeValue = Quantity | string | boolean

type TokenKind = 'word' | 'number' | 'string' | 'symbol' | 'separator' | 'eof'
type Token = { kind: TokenKind; value: string; unit?: string; line: number; column: number }
type Expression =
  | { kind: 'literal'; value: RuntimeValue; token: Token }
  | { kind: 'variable'; name: string; token: Token }
  | { kind: 'unary'; operator: string; operand: Expression; token: Token }
  | { kind: 'binary'; operator: string; left: Expression; right: Expression; token: Token }
  | { kind: 'call'; name: string; args: Expression[]; token: Token }
type Statement =
  | { kind: 'assign'; name: string; value: Expression; token: Token }
  | { kind: 'call'; expression: Extract<Expression, { kind: 'call' }> }
  | { kind: 'if'; branches: { condition: Expression; body: Statement[] }[]; otherwise: Statement[]; token: Token }
  | { kind: 'while'; condition: Expression; body: Statement[]; token: Token }
  | { kind: 'repeat'; body: Statement[]; condition: Expression; token: Token }
  | { kind: 'continue'; token: Token }
  | { kind: 'break'; token: Token }
  | { kind: 'procedure'; name: string; body: Statement[]; token: Token }
  | { kind: 'execute'; name: string; token: Token }

export type DslDiagnostic = {
  severity: 'error' | 'warning'
  message: string
  line: number
  column: number
}

const units = new Set(['m', 'm_s', 'deg', '%', 'V', 'C', 's'])
const keywords = new Set([
  'si', 'entonces', 'sino_si', 'sino', 'fin_si', 'mientras', 'hacer',
  'fin_mientras', 'repetir', 'repetir_hasta', 'y', 'o', 'no', 'verdadero', 'falso',
  'continuar', 'romper', 'procedimiento', 'fin_procedimiento', 'ejecutar',
])
const primitiveArities = new Map<string, number>([
  ['armar_motores', 0], ['despegar', 1], ['aterrizar_seguro', 0], ['mover_a', 3],
  ['leer_altitud', 0], ['leer_bateria', 0], ['distancia_obstaculo', 0],
  ['activar_retorno_base', 0], ['retornar_base', 0], ['iniciar_nuevo_ciclo', 0],
  ['liberar_carga', 0], ['desarmar_motores', 0],
  ['registrar_evento', 1], ['bateria_alcanza', 1], ['existe_punto_clave_alcanzable', 0],
  ['seleccionar_punto_clave', 0], ['punto_clave_x', 0], ['punto_clave_y', 0],
  ['punto_clave_z', 0], ['existe_zona_emergencia_alcanzable', 0],
  ['seleccionar_zona_emergencia', 0], ['zona_emergencia_x', 0], ['zona_emergencia_y', 0],
  ['zona_emergencia_z', 0], ['sensores_validos', 0], ['enlace_activo', 0], ['ruta_bloqueada', 0],
  ['condicion_adversa_persistente', 0], ['objetivo_alcanzable', 0],
  ['evasion_completada', 0],
  ['avanzar_al_siguiente_punto', 0], ['ruta_completada', 0],
  ['ir_a_punto_espera_seguro', 0], ['ir_a_zona_segura', 0], ['ascenso_compensatorio', 0],
  ['mantener_posicion_segura', 0], ['nivel_autonomia', 0], ['solicitar_confirmacion', 2],
  ['esperar', 1], ['leer_voltaje', 0], ['leer_temperatura', 0], ['leer_yaw', 0],
  ['leer_pitch', 0], ['leer_roll', 0], ['leer_velocidad', 0], ['calidad_gnss', 0],
  ['viento_velocidad', 0], ['viento_direccion', 0], ['confianza_sensor', 0],
  ['tipo_obstaculo', 0], ['riesgo_obstaculo', 0], ['motores_armados', 0], ['en_suelo', 0],
  ['activar_baliza', 0], ['capturar_termico', 0],
])
const reservedNames = new Set([...keywords, ...primitiveArities.keys()])

export class DslError extends Error {
  readonly line: number
  readonly column: number

  constructor(message: string, line: number, column: number) {
    super(`${message} (linea ${line}, columna ${column})`)
    this.name = 'DslError'
    this.line = line
    this.column = column
  }
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let index = 0
  let line = 1
  let column = 1

  const add = (kind: TokenKind, value: string, startLine: number, startColumn: number, unit?: string) => {
    tokens.push({ kind, value, line: startLine, column: startColumn, ...(unit ? { unit } : {}) })
  }

  while (index < source.length) {
    const char = source[index]
    if (char === ' ' || char === '\t' || char === '\r') {
      index += 1
      column += 1
      continue
    }
    if (char === '\n' || char === ';') {
      const startLine = line
      const startColumn = column
      if (char === '\n') {
        line += 1
        column = 1
      } else {
        column += 1
      }
      if (tokens.at(-1)?.kind !== 'separator') add('separator', 'SEP', startLine, startColumn)
      index += 1
      continue
    }
    if (char === '#') {
      while (index < source.length && source[index] !== '\n') {
        index += 1
        column += 1
      }
      continue
    }

    const startLine = line
    const startColumn = column
    if (char === '"') {
      index += 1
      column += 1
      let value = ''
      let closed = false
      while (index < source.length && source[index] !== '\n') {
        const current = source[index]
        if (current === '"') {
          index += 1
          column += 1
          closed = true
          break
        }
        if (current === '\\') {
          const next = source[index + 1]
          if (next !== '"' && next !== '\\') throw new DslError('Escape de cadena no valido', line, column)
          value += next
          index += 2
          column += 2
        } else {
          value += current
          index += 1
          column += 1
        }
      }
      if (!closed) throw new DslError('Cadena sin comilla de cierre', startLine, startColumn)
      add('string', value, startLine, startColumn)
      continue
    }

    if (/[0-9]/.test(char)) {
      const match = source.slice(index).match(/^(?:0|[1-9]\d*)(?:\.\d+)?/)
      if (!match) throw new DslError('Literal numerico no valido', line, column)
      const value = match[0]
      index += value.length
      column += value.length
      const afterNumber = index
      const afterColumn = column
      while (source[index] === ' ' || source[index] === '\t') {
        index += 1
        column += 1
      }
      const unitMatch = source.slice(index).match(/^(m_s|m|deg|%|V|C|s)(?![A-Za-z0-9_])/)
      const unit = unitMatch?.[0]
      if (unit && units.has(unit)) {
        index += unit.length
        column += unit.length
      } else {
        index = afterNumber
        column = afterColumn
      }
      add('number', value, startLine, startColumn, unit)
      continue
    }

    if (/[A-Za-z_]/.test(char)) {
      const match = source.slice(index).match(/^[A-Za-z_][A-Za-z0-9_]*/)
      if (!match) throw new DslError('Identificador no valido', line, column)
      add('word', match[0], startLine, startColumn)
      index += match[0].length
      column += match[0].length
      continue
    }

    const pair = source.slice(index, index + 2)
    if (['==', '!=', '<=', '>='].includes(pair)) {
      add('symbol', pair, startLine, startColumn)
      index += 2
      column += 2
      continue
    }
    if ('(),+-*/=<>'.includes(char)) {
      add('symbol', char, startLine, startColumn)
      index += 1
      column += 1
      continue
    }
    throw new DslError(`Caracter no permitido: ${char}`, line, column)
  }

  tokens.push({ kind: 'eof', value: 'EOF', line, column })
  return tokens
}

class Parser {
  private index = 0
  private readonly tokens: Token[]

  constructor(tokens: Token[]) {
    this.tokens = tokens
  }

  parse(): Statement[] {
    const result = this.parseStatements(new Set(['EOF']))
    this.expectKind('eof')
    return result
  }

  private current(): Token {
    return this.tokens[this.index]
  }

  private peek(offset = 1): Token {
    return this.tokens[this.index + offset] ?? this.tokens.at(-1)!
  }

  private advance(): Token {
    const token = this.current()
    if (token.kind !== 'eof') this.index += 1
    return token
  }

  private word(value: string): boolean {
    return this.current().kind === 'word' && this.current().value === value
  }

  private matchWord(value: string): boolean {
    if (!this.word(value)) return false
    this.advance()
    return true
  }

  private expectWord(value: string): Token {
    if (!this.word(value)) this.fail(`Se esperaba '${value}'`)
    return this.advance()
  }

  private matchSymbol(value: string): boolean {
    if (this.current().kind !== 'symbol' || this.current().value !== value) return false
    this.advance()
    return true
  }

  private expectSymbol(value: string): Token {
    if (!this.matchSymbol(value)) this.fail(`Se esperaba '${value}'`)
    return this.tokens[this.index - 1]
  }

  private expectKind(kind: TokenKind): Token {
    if (this.current().kind !== kind) this.fail(`Token inesperado '${this.current().value}'`)
    return this.advance()
  }

  private fail(message: string): never {
    const token = this.current()
    throw new DslError(message, token.line, token.column)
  }

  private skipSeparators(): void {
    while (this.current().kind === 'separator') this.advance()
  }

  private parseStatements(stops: Set<string>): Statement[] {
    const statements: Statement[] = []
    this.skipSeparators()
    while (!stops.has(this.current().value) && this.current().kind !== 'eof') {
      statements.push(this.parseStatement())
      if (this.current().kind !== 'separator' && !stops.has(this.current().value) && this.current().kind !== 'eof') {
        this.fail('Se esperaba un salto de linea o punto y coma entre instrucciones')
      }
      this.skipSeparators()
    }
    return statements
  }

  private parseStatement(): Statement {
    if (this.word('si')) return this.parseIf()
    if (this.word('mientras')) return this.parseWhile()
    if (this.word('repetir')) return this.parseRepeat()
    if (this.word('procedimiento')) return this.parseProcedure()
    if (this.word('continuar')) return { kind: 'continue', token: this.advance() }
    if (this.word('romper')) return { kind: 'break', token: this.advance() }
    if (this.word('ejecutar')) {
      const token = this.advance()
      if (this.current().kind !== 'word' || reservedNames.has(this.current().value)) this.fail('Se esperaba el nombre de un procedimiento')
      return { kind: 'execute', name: this.advance().value, token }
    }

    const token = this.current()
    if (token.kind === 'word' && this.peek().kind === 'symbol' && this.peek().value === '=') {
      if (reservedNames.has(token.value)) this.fail(`'${token.value}' es una palabra reservada`)
      this.advance()
      this.advance()
      return { kind: 'assign', name: token.value, value: this.parseExpression(), token }
    }

    const expression = this.parseExpression()
    if (expression.kind !== 'call') this.fail('Una instruccion debe ser una asignacion o una llamada')
    return { kind: 'call', expression }
  }

  private parseProcedure(): Statement {
    const token = this.expectWord('procedimiento')
    if (this.current().kind !== 'word' || reservedNames.has(this.current().value)) this.fail('Se esperaba el nombre de un procedimiento')
    const name = this.advance().value
    const body = this.parseStatements(new Set(['fin_procedimiento']))
    this.expectWord('fin_procedimiento')
    return { kind: 'procedure', name, body, token }
  }

  private parseIf(): Statement {
    const token = this.expectWord('si')
    const branches = [{ condition: this.parseExpression(), body: [] as Statement[] }]
    this.expectWord('entonces')
    branches[0].body = this.parseStatements(new Set(['sino_si', 'sino', 'fin_si']))
    while (this.matchWord('sino_si')) {
      const condition = this.parseExpression()
      this.expectWord('entonces')
      branches.push({ condition, body: this.parseStatements(new Set(['sino_si', 'sino', 'fin_si'])) })
    }
    const otherwise = this.matchWord('sino')
      ? this.parseStatements(new Set(['fin_si']))
      : []
    this.expectWord('fin_si')
    return { kind: 'if', branches, otherwise, token }
  }

  private parseWhile(): Statement {
    const token = this.expectWord('mientras')
    const condition = this.parseExpression()
    this.expectWord('hacer')
    const body = this.parseStatements(new Set(['fin_mientras']))
    this.expectWord('fin_mientras')
    return { kind: 'while', condition, body, token }
  }

  private parseRepeat(): Statement {
    const token = this.expectWord('repetir')
    const body = this.parseStatements(new Set(['repetir_hasta']))
    this.expectWord('repetir_hasta')
    return { kind: 'repeat', body, condition: this.parseExpression(), token }
  }

  private parseExpression(): Expression {
    return this.parseOr()
  }

  private parseOr(): Expression {
    let expression = this.parseAnd()
    while (this.matchWord('o')) expression = { kind: 'binary', operator: 'o', left: expression, right: this.parseAnd(), token: this.tokens[this.index - 1] }
    return expression
  }

  private parseAnd(): Expression {
    let expression = this.parseComparison()
    while (this.matchWord('y')) expression = { kind: 'binary', operator: 'y', left: expression, right: this.parseComparison(), token: this.tokens[this.index - 1] }
    return expression
  }

  private parseComparison(): Expression {
    let expression = this.parseAdditive()
    if (['==', '!=', '<', '<=', '>', '>='].includes(this.current().value)) {
      const operator = this.advance()
      expression = { kind: 'binary', operator: operator.value, left: expression, right: this.parseAdditive(), token: operator }
    }
    return expression
  }

  private parseAdditive(): Expression {
    let expression = this.parseMultiplicative()
    while (this.current().value === '+' || this.current().value === '-') {
      const operator = this.advance()
      expression = { kind: 'binary', operator: operator.value, left: expression, right: this.parseMultiplicative(), token: operator }
    }
    return expression
  }

  private parseMultiplicative(): Expression {
    let expression = this.parseUnary()
    while (this.current().value === '*' || this.current().value === '/') {
      const operator = this.advance()
      expression = { kind: 'binary', operator: operator.value, left: expression, right: this.parseUnary(), token: operator }
    }
    return expression
  }

  private parseUnary(): Expression {
    if (this.current().value === '+' || this.current().value === '-' || this.word('no')) {
      const token = this.advance()
      return { kind: 'unary', operator: token.value, operand: this.parseUnary(), token }
    }
    return this.parsePrimary()
  }

  private parsePrimary(): Expression {
    const token = this.current()
    if (token.kind === 'number') {
      this.advance()
      return { kind: 'literal', value: { value: Number(token.value), unit: token.unit ?? '' }, token }
    }
    if (token.kind === 'string') {
      this.advance()
      return { kind: 'literal', value: token.value, token }
    }
    if (this.word('verdadero') || this.word('falso')) {
      this.advance()
      return { kind: 'literal', value: token.value === 'verdadero', token }
    }
    if (this.matchSymbol('(')) {
      const expression = this.parseExpression()
      this.expectSymbol(')')
      return expression
    }
    if (token.kind === 'word') {
      this.advance()
      if (this.matchSymbol('(')) {
        const args: Expression[] = []
        if (!this.matchSymbol(')')) {
          do args.push(this.parseExpression())
          while (this.matchSymbol(','))
          this.expectSymbol(')')
        }
        const arity = primitiveArities.get(token.value)
        if (arity === undefined) throw new DslError(`Primitiva desconocida '${token.value}'`, token.line, token.column)
        if (args.length !== arity) throw new DslError(`'${token.value}' espera ${arity} argumento(s)`, token.line, token.column)
        return { kind: 'call', name: token.value, args, token }
      }
      const arity = primitiveArities.get(token.value)
      if (arity !== undefined) {
        if (arity !== 0) throw new DslError(`'${token.value}' espera ${arity} argumento(s)`, token.line, token.column)
        return { kind: 'call', name: token.value, args: [], token }
      }
      if (reservedNames.has(token.value)) throw new DslError(`Se esperaba una llamada para '${token.value}'`, token.line, token.column)
      return { kind: 'variable', name: token.value, token }
    }
    this.fail(`Se esperaba una expresion y se encontro '${token.value}'`)
  }
}

export interface RuntimeHost {
  call(name: string, args: RuntimeValue[]): RuntimeValue | void | Promise<RuntimeValue | void>
  tick(): Promise<void>
}

function expectBoolean(value: RuntimeValue, line: number, column: number): boolean {
  if (typeof value !== 'boolean') throw new DslError('La condicion debe ser booleana', line, column)
  return value
}

function expectQuantity(value: RuntimeValue, line: number, column: number): Quantity {
  if (typeof value === 'object') return value
  throw new DslError('La operacion requiere un valor numerico', line, column)
}

function sameUnit(left: Quantity, right: Quantity, token: Token): void {
  if (left.unit !== right.unit) throw new DslError(`Unidades incompatibles: '${left.unit || 'pura'}' y '${right.unit || 'pura'}'`, token.line, token.column)
}

function multiplyUnit(leftUnit: string, rightUnit: string): string | null {
  if (!leftUnit) return rightUnit
  if (!rightUnit) return leftUnit
  if ((leftUnit === 'm_s' && rightUnit === 's') || (leftUnit === 's' && rightUnit === 'm_s')) return 'm'
  return null
}

function divideUnit(leftUnit: string, rightUnit: string): string | null {
  if (!rightUnit) return leftUnit
  if (!leftUnit) return rightUnit
  if (leftUnit === rightUnit) return ''
  if (leftUnit === 'm' && rightUnit === 'm_s') return 's'
  return null
}

async function evaluate(expression: Expression, env: Map<string, RuntimeValue>, host: RuntimeHost): Promise<RuntimeValue> {
  if (expression.kind === 'literal') return expression.value
  if (expression.kind === 'variable') {
    const value = env.get(expression.name)
    if (value === undefined) throw new DslError(`Variable no definida '${expression.name}'`, expression.token.line, expression.token.column)
    return value
  }
  if (expression.kind === 'call') {
    const args: RuntimeValue[] = []
    for (const arg of expression.args) args.push(await evaluate(arg, env, host))
    const result = await host.call(expression.name, args)
    if (result === undefined || result === null) {
      throw new DslError(`La primitiva '${expression.name}' no devuelve valor`, expression.token.line, expression.token.column)
    }
    return result
  }
  if (expression.kind === 'unary') {
    const value = await evaluate(expression.operand, env, host)
    if (expression.operator === 'no') return !expectBoolean(value, expression.token.line, expression.token.column)
    const quantity = expectQuantity(value, expression.token.line, expression.token.column)
    return { ...quantity, value: expression.operator === '-' ? -quantity.value : quantity.value }
  }

  const left = await evaluate(expression.left, env, host)
  if (expression.operator === 'y') return expectBoolean(left, expression.token.line, expression.token.column)
    ? expectBoolean(await evaluate(expression.right, env, host), expression.token.line, expression.token.column)
    : false
  if (expression.operator === 'o') return expectBoolean(left, expression.token.line, expression.token.column)
    ? true
    : expectBoolean(await evaluate(expression.right, env, host), expression.token.line, expression.token.column)
  const right = await evaluate(expression.right, env, host)

  if (expression.operator === '==' || expression.operator === '!=') {
    if (typeof left === 'object' && typeof right === 'object') sameUnit(left, right, expression.token)
    const equal = typeof left === 'object' && typeof right === 'object'
      ? left.value === right.value
      : left === right
    return expression.operator === '==' ? equal : !equal
  }
  const leftQuantity = expectQuantity(left, expression.token.line, expression.token.column)
  const rightQuantity = expectQuantity(right, expression.token.line, expression.token.column)
  if (expression.operator === '+' || expression.operator === '-') {
    sameUnit(leftQuantity, rightQuantity, expression.token)
    return { value: expression.operator === '+' ? leftQuantity.value + rightQuantity.value : leftQuantity.value - rightQuantity.value, unit: leftQuantity.unit }
  }
  if (expression.operator === '*' || expression.operator === '/') {
    if (expression.operator === '/' && rightQuantity.value === 0) throw new DslError('Division por cero', expression.token.line, expression.token.column)
    const unit = expression.operator === '*'
      ? multiplyUnit(leftQuantity.unit, rightQuantity.unit)
      : divideUnit(leftQuantity.unit, rightQuantity.unit)
    if (unit === null) {
      throw new DslError(
        expression.operator === '*'
          ? `No se puede multiplicar '${leftQuantity.unit}' por '${rightQuantity.unit}'`
          : `No se puede dividir '${leftQuantity.unit}' entre '${rightQuantity.unit}'`,
        expression.token.line,
        expression.token.column,
      )
    }
    return { value: expression.operator === '*' ? leftQuantity.value * rightQuantity.value : leftQuantity.value / rightQuantity.value, unit }
  }
  sameUnit(leftQuantity, rightQuantity, expression.token)
  if (expression.operator === '<') return leftQuantity.value < rightQuantity.value
  if (expression.operator === '<=') return leftQuantity.value <= rightQuantity.value
  if (expression.operator === '>') return leftQuantity.value > rightQuantity.value
  return leftQuantity.value >= rightQuantity.value
}

const CLOSING_PRIMITIVES = new Set(['aterrizar_seguro', 'retornar_base', 'activar_retorno_base', 'desarmar_motores'])

function analyzeProgram(statements: Statement[], initialNames: Set<string>): DslDiagnostic[] {
  const diagnostics: DslDiagnostic[] = []
  const add = (severity: DslDiagnostic['severity'], message: string, token: Token): void => {
    diagnostics.push({ severity, message, line: token.line, column: token.column })
  }
  const procedures = new Map<string, { body: Statement[]; token: Token }>()
  for (const statement of statements) {
    if (statement.kind !== 'procedure') continue
    if (procedures.has(statement.name)) add('error', `Procedimiento duplicado '${statement.name}'`, statement.token)
    else procedures.set(statement.name, { body: statement.body, token: statement.token })
  }

  const assigned = new Set(initialNames)
  const used: { name: string; token: Token }[] = []
  const calls: { name: string; token: Token }[] = []
  const executes: { name: string; token: Token }[] = []

  const checkExpression = (expression: Expression): void => {
    if (expression.kind === 'variable') used.push({ name: expression.name, token: expression.token })
    if (expression.kind === 'call') {
      calls.push({ name: expression.name, token: expression.token })
      expression.args.forEach(checkExpression)
      return
    }
    if (expression.kind === 'unary') {
      checkExpression(expression.operand)
      return
    }
    if (expression.kind !== 'binary') return
    checkExpression(expression.left)
    checkExpression(expression.right)
    if (expression.left.kind !== 'literal' || expression.right.kind !== 'literal') return
    const left = expression.left.value
    const right = expression.right.value
    if (typeof left !== 'object' || typeof right !== 'object' || !left.unit || !right.unit) return
    const operator = expression.operator
    if (['+', '-', '==', '!=', '<', '<=', '>', '>='].includes(operator) && left.unit !== right.unit) {
      add('error', `Unidades incompatibles en '${operator}': '${left.unit}' y '${right.unit}'`, expression.token)
    } else if (operator === '*' && multiplyUnit(left.unit, right.unit) === null) {
      add('error', `No se puede multiplicar '${left.unit}' por '${right.unit}'`, expression.token)
    } else if (operator === '/' && divideUnit(left.unit, right.unit) === null) {
      add('error', `No se puede dividir '${left.unit}' entre '${right.unit}'`, expression.token)
    }
  }

  const visit = (body: Statement[], loopDepth: number, procedureDepth: number): void => {
    for (const statement of body) {
      switch (statement.kind) {
        case 'assign':
          assigned.add(statement.name)
          checkExpression(statement.value)
          break
        case 'call':
          checkExpression(statement.expression)
          break
        case 'if':
          for (const branch of statement.branches) {
            checkExpression(branch.condition)
            visit(branch.body, loopDepth, procedureDepth)
          }
          visit(statement.otherwise, loopDepth, procedureDepth)
          break
        case 'while':
          checkExpression(statement.condition)
          visit(statement.body, loopDepth + 1, procedureDepth)
          break
        case 'repeat':
          visit(statement.body, loopDepth + 1, procedureDepth)
          checkExpression(statement.condition)
          break
        case 'continue':
        case 'break':
          if (loopDepth === 0) add('error', `'${statement.kind === 'continue' ? 'continuar' : 'romper'}' fuera de un bucle`, statement.token)
          break
        case 'procedure':
          if (procedureDepth > 0) add('error', 'No se permite anidar procedimientos', statement.token)
          visit(statement.body, 0, procedureDepth + 1)
          break
        case 'execute':
          executes.push({ name: statement.name, token: statement.token })
          break
      }
    }
  }
  visit(statements, 0, 0)

  for (const usage of used) {
    if (!assigned.has(usage.name)) add('error', `Variable no definida '${usage.name}'`, usage.token)
  }

  const isBefore = (first: Token, second: Token): boolean =>
    first.line < second.line || (first.line === second.line && first.column < second.column)
  for (const execution of executes) {
    const definition = procedures.get(execution.name)
    if (!definition) add('error', `Procedimiento no definido '${execution.name}'`, execution.token)
    else if (!isBefore(definition.token, execution.token)) add('error', `Procedimiento '${execution.name}' usado antes de su definicion`, execution.token)
  }

  const graph = new Map<string, string[]>()
  const collectExecuted = (body: Statement[]): string[] => {
    const names: string[] = []
    for (const statement of body) {
      if (statement.kind === 'execute') names.push(statement.name)
      else if (statement.kind === 'if') {
        for (const branch of statement.branches) names.push(...collectExecuted(branch.body))
        names.push(...collectExecuted(statement.otherwise))
      } else if (statement.kind === 'while' || statement.kind === 'repeat') names.push(...collectExecuted(statement.body))
    }
    return names
  }
  for (const [name, definition] of procedures) graph.set(name, collectExecuted(definition.body))
  const marks = new Map<string, 0 | 1 | 2>()
  const reported = new Set<string>()
  const visitProcedure = (name: string): void => {
    marks.set(name, 1)
    for (const target of graph.get(name) ?? []) {
      if (!procedures.has(target)) continue
      const mark = marks.get(target) ?? 0
      if (mark === 1) {
        if (!reported.has(target)) {
          reported.add(target)
          add('error', `Recursion detectada en el procedimiento '${target}'`, procedures.get(target)!.token)
        }
      } else if (mark === 0) {
        visitProcedure(target)
      }
    }
    marks.set(name, 2)
  }
  for (const name of procedures.keys()) if ((marks.get(name) ?? 0) === 0) visitProcedure(name)

  const callNames = new Set(calls.map((call) => call.name))
  const armCall = calls.find((call) => call.name === 'armar_motores')
  if (armCall && ![...CLOSING_PRIMITIVES].some((name) => callNames.has(name))) {
    add('warning', 'armar_motores sin ruta de cierre (aterrizar/retornar/desarmar)', armCall.token)
  }

  diagnostics.sort((left, right) => left.line - right.line || left.column - right.column)
  return diagnostics
}

export async function executeDsl(
  source: string,
  host: RuntimeHost,
  initialValues: Record<string, RuntimeValue> = {},
  maximumSteps = 30000,
  report?: (diagnostic: DslDiagnostic) => void,
): Promise<void> {
  const statements = new Parser(tokenize(source)).parse()
  const diagnostics = analyzeProgram(statements, new Set(Object.keys(initialValues)))
  for (const diagnostic of diagnostics) report?.(diagnostic)
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === 'error')
  if (errors.length > 0) {
    throw new DslError(`Analisis estatico: ${errors[0].message}`, errors[0].line, errors[0].column)
  }

  const env = new Map(Object.entries(initialValues))
  const procedures = new Map<string, Statement[]>()
  for (const statement of statements) {
    if (statement.kind === 'procedure') procedures.set(statement.name, statement.body)
  }
  const executable = statements.filter((statement) => statement.kind !== 'procedure')
  const procedureStack: string[] = []
  let steps = 0

  const tick = async (token: Token) => {
    steps += 1
    if (steps > maximumSteps) throw new DslError('Se alcanzo el limite de pasos de seguridad', token.line, token.column)
    await host.tick()
  }

  class LoopControl {
    readonly type: 'continue' | 'break'
    constructor(type: 'continue' | 'break') {
      this.type = type
    }
  }

  const runLoopBody = async (body: Statement[], token: Token): Promise<'normal' | 'continue' | 'break'> => {
    let signal: 'normal' | 'continue' | 'break' = 'normal'
    try {
      await runBlock(body)
    } catch (error) {
      if (!(error instanceof LoopControl)) throw error
      signal = error.type
    }
    if (signal !== 'break') await tick(token)
    return signal
  }

  const runBlock = async (body: Statement[]): Promise<void> => {
    for (const statement of body) {
      if (statement.kind === 'assign') {
        env.set(statement.name, await evaluate(statement.value, env, host))
        await tick(statement.token)
      } else if (statement.kind === 'call') {
        const args: RuntimeValue[] = []
        for (const arg of statement.expression.args) args.push(await evaluate(arg, env, host))
        await host.call(statement.expression.name, args)
        await tick(statement.expression.token)
      } else if (statement.kind === 'if') {
        let matched = false
        for (const branch of statement.branches) {
          if (expectBoolean(await evaluate(branch.condition, env, host), statement.token.line, statement.token.column)) {
            await runBlock(branch.body)
            matched = true
            break
          }
        }
        if (!matched) await runBlock(statement.otherwise)
      } else if (statement.kind === 'while') {
        while (expectBoolean(await evaluate(statement.condition, env, host), statement.token.line, statement.token.column)) {
          if (await runLoopBody(statement.body, statement.token) === 'break') break
        }
      } else if (statement.kind === 'repeat') {
        do {
          if (await runLoopBody(statement.body, statement.token) === 'break') break
        } while (!expectBoolean(await evaluate(statement.condition, env, host), statement.token.line, statement.token.column))
      } else if (statement.kind === 'continue' || statement.kind === 'break') {
        throw new LoopControl(statement.kind)
      } else if (statement.kind === 'execute') {
        const procedure = procedures.get(statement.name)
        if (!procedure) throw new DslError(`Procedimiento no definido '${statement.name}'`, statement.token.line, statement.token.column)
        if (procedureStack.includes(statement.name)) throw new DslError(`Recursion en el procedimiento '${statement.name}'`, statement.token.line, statement.token.column)
        await tick(statement.token)
        procedureStack.push(statement.name)
        try {
          await runBlock(procedure)
        } finally {
          procedureStack.pop()
        }
      }
    }
  }

  await runBlock(executable)
}

export function quantity(value: number, unit = ''): Quantity {
  return { value, unit }
}