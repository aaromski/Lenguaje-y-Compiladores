import { setTimeout as sleep } from 'node:timers/promises'
import { writeFileSync } from 'node:fs'

const cdpPort = Number(process.env.AEROL_CDP ?? 9334)
const url = process.env.AEROL_URL ?? 'http://localhost:5173/'
const only = process.env.AEROL_ONLY ?? ''

const targets = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((response) => response.json())
const page = targets.find((target) => target.type === 'page')
if (!page) throw new Error('No hay una pagina de Chrome con depuracion remota')

const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 0
const pending = new Map()
let consoleErrors = []
ws.addEventListener('message', (event) => {
    const message = JSON.parse(event.data)
    if (message.method === 'Runtime.exceptionThrown') consoleErrors.push(message.params.exceptionDetails.text ?? 'exception')
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error' && !message.params.entry.text.includes('404')) {
        consoleErrors.push(message.params.entry.text)
    }
    if (message.id && pending.has(message.id)) {
        pending.get(message.id)(message)
        pending.delete(message.id)
    }
})
await new Promise((resolve) => ws.addEventListener('open', resolve))

const send = (method, params = {}) => new Promise((resolve) => {
    const requestId = ++id
    pending.set(requestId, resolve)
    ws.send(JSON.stringify({ id: requestId, method, params }))
})

const evaluate = async (expression) => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (response.result?.exceptionDetails) throw new Error(JSON.stringify(response.result.exceptionDetails))
    return response.result?.result?.value
}

const waitFor = async (expression, timeout, interval = 400) => {
    const start = Date.now()
    while (Date.now() - start < timeout) {
        const value = await evaluate(expression)
        if (value) return value
        await sleep(interval)
    }
    return null
}

await send('Runtime.enable')
await send('Log.enable')
await send('Emulation.setFocusEmulationEnabled', { enabled: true })
await send('Page.setWebLifecycleState', { state: 'active' })
await send('Emulation.setDeviceMetricsOverride', { width: 800, height: 600, deviceScaleFactor: 1, mobile: false })
await send('Page.navigate', { url })
if (!await waitFor(`document.getElementById('run-button') ? true : false`, 30000)) throw new Error('La aplicacion no cargo')

const FAULTS = ['intruder', 'dron_movil', 'ave', 'grua_operando', 'battery', 'proximity', 'gnss_degradado', 'enlace_perdido', 'sobrecalentamiento', 'caida_voltaje', 'viento_fuerte']
const COMBOS = [
    ['intruder', 'dron_movil', 'ave'],
    ['grua_operando', 'gnss_degradado', 'viento_fuerte'],
    ['enlace_perdido', 'sobrecalentamiento', 'caida_voltaje'],
]

const runs = []
for (const seed of [1, 7, 42]) runs.push({ id: `A-s${seed}`, scenario: 'a', seed, faults: [], timeout: 300000 })
for (const seed of [1, 7, 42]) runs.push({ id: `B-s${seed}`, scenario: 'b', seed, faults: [], timeout: 180000 })
for (const fault of FAULTS) {
    runs.push({ id: `A-${fault}`, scenario: 'a', seed: 7, faults: [fault], batteryAt: fault === 'battery' ? null : 20, timeout: 180000 })
}
for (const fault of FAULTS) {
    runs.push({ id: `B-${fault}`, scenario: 'b', seed: 7, faults: [fault], batteryAt: fault === 'battery' ? null : 20, timeout: 180000 })
}
COMBOS.forEach((combo, index) => {
    runs.push({ id: `A-combo${index + 1}`, scenario: 'a', seed: 7, faults: combo, batteryAt: 20, timeout: 180000 })
    runs.push({ id: `B-combo${index + 1}`, scenario: 'b', seed: 7, faults: combo, batteryAt: 20, timeout: 180000 })
})

const selectedRuns = only ? runs.filter((run) => run.id === only || run.id.startsWith(`${only}-`)) : runs

const parseState = (fields) => {
    const line = fields.find((field) => field.startsWith('ESTADO FINAL:'))
    if (!line) return null
    const parts = line.split(' · ')
    return {
        modo: parts[0].replace('ESTADO FINAL: ', ''),
        airborne: parts[1] === 'en vuelo',
        armed: parts[2] === 'armado',
        line,
    }
}

const captureUi = async () => evaluate(`(() => {
    const fold = document.getElementById('report-fold')
    fold.open = true
    return {
        summary: document.getElementById('report-summary').textContent,
        fields: [...document.querySelectorAll('#report-fields .report-field')].map((cell) => cell.innerText.replace(/\\n/g, ': ')),
        faults: document.querySelector('.report-faults')?.innerText ?? '',
        log: document.getElementById('event-log').innerText,
        panelCount: document.querySelectorAll('details.panel').length,
        mode: document.getElementById('top-mode').textContent,
        battery: document.getElementById('battery-value').textContent,
    }
})()`)

const results = []
for (const run of selectedRuns) {
    consoleErrors = []
    await evaluate(`(() => { document.getElementById('reset-button').click() })()`)
    await sleep(400)
    await evaluate(`(() => {
        document.querySelector('[data-scenario="${run.scenario}"]').click()
        document.querySelector('[data-speed="10"]').click()
        document.querySelector('[data-fault-mode="guion"]').click()
        document.getElementById('fault-seed').value = '${run.seed}'
        const lines = ${JSON.stringify(run.faults.map((fault) => `t=1s ${fault} duracion=12s`))}
        if (${run.batteryAt ?? 'null'} !== null) lines.push('t=${run.batteryAt}s battery')
        document.getElementById('fault-guion').value = lines.join('\\n')
    })()`)
    const start = Date.now()
    await evaluate(`document.getElementById('run-button').click()`)
    const finished = await waitFor(`document.getElementById('report-fold').hidden === false ? true : false`, run.timeout, 500)
    const elapsed = Math.round((Date.now() - start) / 1000)
    const ui = await captureUi()
    if (!finished) {
        await evaluate(`(() => { document.getElementById('reset-button').click() })()`)
        await sleep(400)
    }
    const state = parseState(ui.fields)
    const log = ui.log
    const faults = ui.faults.split('\n').filter(Boolean)
    const badLogs = ['limite de pasos', 'Primitiva desconocida', 'Analisis estatico', 'ERROR '].filter((marker) => log.includes(marker))
    const cancellation = log.includes('Movimiento cancelado')
    const cancellationExplained = cancellation
        && /ACCION: aterrizaje de emergencia en sitio|ACCION: contingencia automatica|ACCION: contingencia fallida|Sin zona alcanzable/.test(log)
    const issues = []
    if (!finished) issues.push('sin finalizacion en el tiempo limite')
    if (ui.panelCount !== 4) issues.push(`paneles=${ui.panelCount}`)
    if (state && state.armed && !state.airborne) issues.push('armado en suelo')
    if (state && state.armed && state.airborne && state.modo !== 'RETENCION SEGURA') issues.push(`armado en vuelo en modo ${state.modo}`)
    if (badLogs.length > 0) issues.push(`log: ${badLogs.join(', ')}`)
    if (cancellation && !cancellationExplained) issues.push('log: Movimiento cancelado sin causa de seguridad')
    if (consoleErrors.length > 0) issues.push(`consola: ${consoleErrors.join(' | ')}`)
    const outcome = {
        id: run.id,
        faultsInjected: run.faults.length,
        elapsed,
        finished: Boolean(finished),
        summary: ui.summary,
        battery: ui.battery,
        state,
        faults,
        issues,
    }
    if (issues.length > 0) outcome.log = log
    results.push(outcome)
    console.log(`${JSON.stringify(outcome)}`)
}

const randomProbes = []
if (!only) {
    for (let probe = 0; probe < 2; probe += 1) {
        consoleErrors = []
        await evaluate(`(() => { document.getElementById('reset-button').click() })()`)
        await sleep(400)
        await evaluate(`(() => {
            document.querySelector('[data-scenario="a"]').click()
            document.querySelector('[data-speed="10"]').click()
            document.querySelector('[data-fault-mode="aleatorio"]').click()
            document.getElementById('fault-seed').value = '1'
            document.getElementById('fault-mean-interval').value = '20'
        })()`)
        await evaluate(`document.getElementById('run-button').click()`)
        await sleep(20000)
        const log = await evaluate(`document.getElementById('event-log').innerText`)
        const activations = log.split('\n').filter((line) => line.includes('[ALEATORIA] ACTIVA'))
        // Se compara solo hasta un tiempo simulado fijo: el corte a 20 s reales
        // cambia con el jitter de frames del navegador headless.
        const windowActivations = activations.filter((line) => {
            const match = /t=([\d.]+) s/.exec(line)
            return match !== null && Number(match[1]) <= 60
        })
        randomProbes.push({ activations, windowActivations, consoleErrors })
        await evaluate(`(() => { document.getElementById('reset-button').click() })()`)
        await sleep(500)
    }
}

const randomMatch = randomProbes.length === 2
    && randomProbes[0].windowActivations.length > 0
    && JSON.stringify(randomProbes[0].windowActivations) === JSON.stringify(randomProbes[1].windowActivations)

const failures = results.filter((result) => result.issues.length > 0)
const report = { generatedAt: new Date().toISOString(), runs: results, randomProbes, randomMatch, failures }
writeFileSync('.tmp-regression.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify({
    runs: results.length,
    failures: failures.map((failure) => ({ id: failure.id, issues: failure.issues })),
    randomMatch,
    randomActivations: randomProbes.map((probe) => probe.activations.length),
    randomWindowActivations: randomProbes.map((probe) => probe.windowActivations.length),
}, null, 2))
ws.close()
