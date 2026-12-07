import { DslError, executeDsl, quantity, type RuntimeValue } from '../src/dsl.ts'

type Call = { name: string; args: RuntimeValue[] }

const results: { name: string; ok: boolean; detail: string }[] = []
let failures = 0

function check(name: string, condition: boolean, detail = ''): void {
    results.push({ name, ok: condition, detail: condition ? '' : detail })
    if (!condition) failures += 1
}

function createHost(overrides: Record<string, (args: RuntimeValue[]) => RuntimeValue | void> = {}) {
    const calls: Call[] = []
    let ticks = 0
    const host = {
        calls,
        get ticks() { return ticks },
        async call(name: string, args: RuntimeValue[]) {
            calls.push({ name, args })
            if (overrides[name]) return overrides[name](args)
            switch (name) {
                case 'leer_bateria': return quantity(50, '%')
                case 'leer_altitud': return quantity(8, 'm')
                case 'leer_voltaje': return quantity(12.4, 'V')
                case 'leer_temperatura': return quantity(31, 'C')
                case 'leer_yaw': return quantity(0, 'deg')
                case 'leer_pitch': return quantity(1, 'deg')
                case 'leer_roll': return quantity(-1, 'deg')
                case 'leer_velocidad': return quantity(0, 'm_s')
                case 'calidad_gnss': return quantity(100, '%')
                case 'viento_velocidad': return quantity(1.5, 'm_s')
                case 'viento_direccion': return quantity(45, 'deg')
                case 'confianza_sensor': return quantity(100, '%')
                case 'distancia_obstaculo': return quantity(10, 'm')
                case 'tipo_obstaculo': return 'dron'
                case 'riesgo_obstaculo': return quantity(12, '%')
                case 'motores_armados': return true
                case 'en_suelo': return false
                case 'enlace_activo': return true
                case 'nivel_autonomia': return 'SUPERVISADO'
                case 'solicitar_confirmacion': {
                    const deadline = args[1]
                    if (typeof deadline !== 'object' || deadline.unit !== 's') throw new Error('El plazo de solicitar_confirmacion requiere segundos (s)')
                    return true
                }
                default: return undefined
            }
        },
        async tick() { ticks += 1 },
    }
    return host
}

async function expectSuccess(name: string, source: string, host = createHost(), maximumSteps = 30000, expectedCalls: string[] = []): Promise<void> {
    try {
        await executeDsl(source, host, {}, maximumSteps)
        const names = host.calls.map((call) => call.name)
        const missing = expectedCalls.filter((expected) => !names.includes(expected))
        check(name, missing.length === 0, `faltan llamadas: ${missing.join(', ')}`)
    } catch (error) {
        check(name, false, error instanceof Error ? error.message : String(error))
    }
}

async function expectError(name: string, source: string, fragment: string, host = createHost(), maximumSteps = 30000): Promise<void> {
    try {
        await executeDsl(source, host, {}, maximumSteps)
        check(name, false, 'no lanzo error')
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        check(name, message.includes(fragment) && error instanceof DslError, message)
    }
}

async function expectHostError(name: string, source: string, fragment: string): Promise<void> {
    try {
        await executeDsl(source, createHost(), {}, 30000)
        check(name, false, 'no lanzo error')
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        check(name, message.includes(fragment), message)
    }
}

async function expectWarning(name: string, source: string): Promise<void> {
    const diagnostics: string[] = []
    try {
        await executeDsl(source, createHost(), {}, 30000, (diagnostic) => diagnostics.push(diagnostic.message))
        const found = diagnostics.some((message) => message.includes('sin ruta de cierre'))
        check(name, found, `diagnosticos: ${diagnostics.join(' | ')}`)
    } catch (error) {
        check(name, false, error instanceof Error ? error.message : String(error))
    }
}

async function run(): Promise<void> {
    // Lexer y parser
    await expectSuccess('lexer: comentarios, decimales, unidades separadas y cadenas escapadas',
        '# comentario\nlado = 2.5 m\nsi lado >= 2 m entonces registrar_evento("cita: \\"ok\\"") fin_si',
        createHost(), 30000, ['registrar_evento'])
    await expectSuccess('parser: si/sino_si/sino, mientras, repetir y procedimientos',
        'procedimiento aviso\n    registrar_evento("aviso")\nfin_procedimiento\ni = 0\nmientras i < 2 hacer\n    i = i + 1\nfin_mientras\nrepetir\n    i = i - 1\nrepetir_hasta i <= 0\nejecutar aviso',
        createHost(), 30000, ['registrar_evento'])
    await expectError('parser: fin_si ausente', 'si verdadero entonces\n    registrar_evento("x")', "Se esperaba 'fin_si'")
    await expectError('lexer: cadena sin cierre', 'registrar_evento("sin cierre)', 'Cadena sin comilla de cierre')
    await expectError('lexer: caracter no permitido', 'x = 1 $\nregistrar_evento("x")', 'Caracter no permitido')
    await expectError('parser: instrucciones sin separador', 'registrar_evento("a") registrar_evento("b")', 'salto de linea')

    // Aridad y llamadas sin parentesis
    await expectSuccess('primitivas: armar_motores sin parentesis', 'armar_motores\naterrizar_seguro\ndesarmar_motores', createHost(), 30000, ['armar_motores'])
    await expectSuccess('primitivas: armar_motores con parentesis', 'armar_motores()\naterrizar_seguro()', createHost(), 30000, ['armar_motores'])
    await expectError('aridad: primitiva de un argumento sin parentesis', 'despegar', 'espera 1 argumento')
    await expectError('aridad: mover_a con dos argumentos', 'mover_a(1 m, 2 m)', 'espera 3 argumento')
    await expectError('aridad: primitiva desconocida', 'despeguar(2 m)', 'Primitiva desconocida')
    await expectError('primitiva: despegar sin argumentos en expresion', 'si despegar entonces registrar_evento("x") fin_si', 'espera 1 argumento')

    // Unidades
    await expectSuccess('unidades: m_s por s produce m',
        'd = 2 m_s * 3 s\nsi d == 6 m entonces registrar_evento("ok") fin_si',
        createHost(), 30000, ['registrar_evento'])
    await expectSuccess('unidades: m entre m_s produce s',
        't = 12 m / 3 m_s\nsi t == 4 s entonces registrar_evento("ok") fin_si')
    await expectError('unidades: resta incompatible en literales', 'si 1 m < 2 s entonces\n    registrar_evento("x")\nfin_si', 'Unidades incompatibles')
    await expectError('unidades: variable incompatible en runtime',
        'a = 1 m\nb = 2 s\nsi a < b entonces\n    registrar_evento("x")\nfin_si',
        'Unidades incompatibles')
    await expectError('unidades: multiplicacion invalida', 'x = 1 m * 2 m', 'No se puede multiplicar')
    await expectError('unidades: division por cero', 'x = 4 m / 0', 'Division por cero')

    // Analisis estatico
    await expectError('estatico: variable no definida', 'si desconocida > 1 entonces\n    registrar_evento("x")\nfin_si', 'Variable no definida')
    await expectError('estatico: continuar fuera de bucle', 'continuar', "'continuar' fuera de un bucle")
    await expectError('estatico: procedimiento no definido', 'ejecutar volar', 'Procedimiento no definido')
    await expectError('estatico: uso antes de definir', 'ejecutar volar\nprocedimiento volar\n    registrar_evento("x")\nfin_procedimiento', 'usado antes de su definicion')
    await expectError('estatico: recursion', 'procedimiento a\n    ejecutar a\nfin_procedimiento\nejecutar a', 'Recursion detectada')
    await expectWarning('estatico: armar_motores sin ruta de cierre', 'armar_motores')

    // Cooperacion, bucles y limite de pasos
    const loopHost = createHost()
    await expectSuccess('bucle: cede control al menos una vez por iteracion',
        'i = 0\nmientras i < 3 hacer\n    i = i + 1\nfin_mientras', loopHost)
    check('bucle: host.tick se invoco', loopHost.ticks >= 3, `ticks=${loopHost.ticks}`)
    await expectError('limite de pasos: bucle infinito se detiene', 'mientras verdadero hacer\n    registrar_evento("x")\nfin_mientras', 'limite de pasos', createHost(), 12)

    // Lecturas y actuadores
    await expectSuccess('lecturas: unidades y comparaciones',
        'v = leer_voltaje()\nt = leer_temperatura()\ng = calidad_gnss()\nw = viento_velocidad()\nrumbo = leer_yaw()\ninclinacion = leer_pitch()\nalabeo = leer_roll()\nvel = leer_velocidad()\nc = confianza_sensor()\nsi v > 3 V y t < 50 C y g == 100 % y w >= 0 m_s y rumbo == 0 deg y inclinacion == 1 deg y alabeo == -1 deg y vel == 0 m_s y c == 100 % entonces\n    registrar_evento("telemetria ok")\nfin_si',
        createHost(), 30000, ['registrar_evento'])
    await expectSuccess('lecturas: tipo y riesgo de obstaculo',
        'si tipo_obstaculo() == "dron" y riesgo_obstaculo() > 0 % entonces registrar_evento("obstaculo") fin_si',
        createHost(), 30000, ['registrar_evento'])
    await expectSuccess('estado: motores_armados, en_suelo, nivel_autonomia y enlace',
        'si motores_armados() y no en_suelo() y enlace_activo() y nivel_autonomia() == "SUPERVISADO" entonces registrar_evento("estado") fin_si',
        createHost(), 30000, ['registrar_evento'])
    await expectSuccess('actuadores: baliza y captura termica',
        'activar_baliza()\ncapturar_termico()', createHost(), 30000, ['activar_baliza', 'capturar_termico'])
    await expectSuccess('confirmacion: retorna booleano y esperar acepta segundos',
        'si solicitar_confirmacion("continuar", 2 s) entonces\n    esperar(1 s)\n    registrar_evento("confirmado")\nfin_si',
        createHost(), 30000, ['solicitar_confirmacion', 'esperar', 'registrar_evento'])
    await expectHostError('confirmacion: plazo debe ser cantidad en segundos', 'solicitar_confirmacion("x", 2 m)', 'segundos')
    await expectError('expresion: primitiva sin valor de retorno', 'x = registrar_evento("x")', 'no devuelve valor')

    // Reporte
    const passed = results.length - failures
    for (const result of results) {
        console.log(`${result.ok ? 'PASS' : 'FAIL'}  ${result.name}${result.detail ? ` -> ${result.detail}` : ''}`)
    }
    console.log(`\n${passed}/${results.length} verificaciones aprobadas`)
    if (failures > 0) process.exitCode = 1
}

await run()
