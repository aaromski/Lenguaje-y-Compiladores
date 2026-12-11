import './style.css'
import { executeDsl, quantity, type DslDiagnostic, type RuntimeValue } from './dsl'
import {
  BATTERY_CRITICAL_PERCENT,
  FlightWorld,
  OBSTACLE_DETECTION_DISTANCE,
  OBSTACLE_PLACEMENT_AHEAD,
  OBSTACLE_SAFETY_DISTANCE,
  type FaultName,
  type FlightSnapshot,
} from './world'

const scenarioA = `# Escenario A - patrulla, intruso, enlace y bateria critica
procedimiento plan_seguro
    si bateria_alcanza(base) entonces
        registrar_evento("Plan seguro: retorno a base")
        activar_retorno_base()
    sino_si existe_punto_clave_alcanzable() entonces
        seleccionar_punto_clave()
        mover_a(punto_clave_x(), punto_clave_y(), punto_clave_z())
        aterrizar_seguro
        registrar_evento("Aterrizaje controlado en punto clave")
    sino_si existe_zona_emergencia_alcanzable() entonces
        seleccionar_zona_emergencia()
        mover_a(zona_emergencia_x(), zona_emergencia_y(), zona_emergencia_z())
        aterrizar_seguro
        registrar_evento("Aterrizaje controlado en zona de emergencia")
    sino
        registrar_evento("Sin destino alcanzable; mantener posicion segura")
        mantener_posicion_segura()
    fin_si
fin_procedimiento

armar_motores
despegar(altitud_crucero)
mision_activa = verdadero
intruso_rebasado = falso
lecturas_invalidas = 0
tipo_obstaculo_actual = "ninguno"

mientras mision_activa hacer
    bateria = leer_bateria()
    distancia = distancia_obstaculo()
    tipo_obstaculo_actual = tipo_obstaculo()

    si distancia > umbral_deteccion entonces
        intruso_rebasado = falso
    fin_si

    si sensores_validos() entonces
        lecturas_invalidas = 0
    sino
        lecturas_invalidas = lecturas_invalidas + 1
    fin_si

    si no enlace_activo() entonces
        registrar_evento("Enlace perdido; plan seguro automatico")
        ejecutar plan_seguro
        si en_suelo() entonces
            desarmar_motores
        fin_si
        mision_activa = falso
    sino_si bateria < bateria_critica entonces
        registrar_evento("Bateria critica")
        ejecutar plan_seguro
        si en_suelo() entonces
            desarmar_motores
        fin_si
        mision_activa = falso
    sino_si lecturas_invalidas >= 3 entonces
        registrar_evento("Sensor degradado persistente; avance suspendido")
        ir_a_punto_espera_seguro()
        aterrizar_seguro
        desarmar_motores
        mision_activa = falso
    sino_si distancia <= umbral_deteccion y no intruso_rebasado entonces
        si tipo_obstaculo_actual == "ave" entonces
            registrar_evento("Ave en trayectoria; iniciar evasion")
        sino_si tipo_obstaculo_actual == "grua" entonces
            registrar_evento("Grua en trayectoria; iniciar evasion")
        sino_si tipo_obstaculo_actual == "dron" entonces
            registrar_evento("Dron en trayectoria; iniciar evasion")
        sino
            registrar_evento("Obstaculo no identificado; iniciar evasion")
        fin_si
        ascenso_compensatorio()
        distancia = distancia_obstaculo()
        si evasion_completada() y distancia >= distancia_segura y sensores_validos() entonces
            intruso_rebasado = verdadero
            registrar_evento("Evasion completada; reanudar ruta")
            avanzar_al_siguiente_punto()
        sino
            registrar_evento("Evasion insuficiente; ejecutar plan seguro")
            ejecutar plan_seguro
            si en_suelo() entonces
                desarmar_motores
            fin_si
            mision_activa = falso
        fin_si
    sino
        avanzar_al_siguiente_punto()
        si ruta_completada() entonces
            registrar_evento("Vuelta completada; continuar patrulla")
        fin_si
    fin_si
fin_mientras
`

const scenarioB = `# Escenario B - entrega y ciclo continuo
procedimiento plan_seguro
    si bateria_alcanza(base) entonces
        registrar_evento("Plan seguro: retorno a base")
        activar_retorno_base()
    sino_si existe_punto_clave_alcanzable() entonces
        seleccionar_punto_clave()
        mover_a(punto_clave_x(), punto_clave_y(), punto_clave_z())
        aterrizar_seguro
        registrar_evento("Aterrizaje controlado en punto clave")
    sino_si existe_zona_emergencia_alcanzable() entonces
        seleccionar_zona_emergencia()
        mover_a(zona_emergencia_x(), zona_emergencia_y(), zona_emergencia_z())
        aterrizar_seguro
        registrar_evento("Aterrizaje controlado en zona de emergencia")
    sino
        registrar_evento("Sin destino alcanzable; mantener posicion segura")
        mantener_posicion_segura()
    fin_si
fin_procedimiento

entrega_continua = verdadero
intruso_rebasado = falso
lecturas_invalidas = 0
tipo_obstaculo_actual = "ninguno"

si leer_bateria() >= bateria_minima_inicio y distancia_obstaculo() >= distancia_segura y sensores_validos() entonces
    armar_motores
    despegar(altitud_objetivo)
    mover_a(destino_x, destino_y, altitud_objetivo)

    mientras entrega_continua hacer
        bateria = leer_bateria()
        distancia = distancia_obstaculo()
        tipo_obstaculo_actual = tipo_obstaculo()

        si sensores_validos() entonces
            lecturas_invalidas = 0
        sino
            lecturas_invalidas = lecturas_invalidas + 1
        fin_si

        si distancia > umbral_deteccion entonces
            intruso_rebasado = falso
        fin_si

        si no enlace_activo() entonces
            registrar_evento("Enlace perdido; retorno seguro automatico")
            si bateria_alcanza(base) entonces
                activar_retorno_base()
            sino
                ejecutar plan_seguro
            fin_si
            si en_suelo() entonces
                desarmar_motores
            fin_si
            entrega_continua = falso
        sino_si bateria < bateria_critica entonces
            registrar_evento("Bateria critica; finalizar ciclos de entrega")
            retornar_base()
            desarmar_motores
            entrega_continua = falso
        sino_si lecturas_invalidas >= 3 entonces
            registrar_evento("Lectura de sensor invalida persistente; cancelar aproximacion")
            ejecutar plan_seguro
            si en_suelo() entonces
                desarmar_motores
            fin_si
            entrega_continua = falso
        sino_si distancia <= umbral_deteccion y no intruso_rebasado entonces
            si tipo_obstaculo_actual == "ave" entonces
                registrar_evento("Ave en ruta de entrega; maniobrar")
            sino_si tipo_obstaculo_actual == "grua" entonces
                registrar_evento("Grua en ruta de entrega; maniobrar")
            sino_si tipo_obstaculo_actual == "dron" entonces
                registrar_evento("Dron en ruta de entrega; maniobrar")
            sino
                registrar_evento("Obstaculo no identificado en ruta de entrega; maniobrar")
            fin_si
            ascenso_compensatorio()
            si evasion_completada() y distancia_obstaculo() >= distancia_segura y sensores_validos() entonces
                intruso_rebasado = verdadero
                registrar_evento("Evasion completada; continuar aproximacion de entrega")
                mover_a(destino_x, destino_y, altitud_objetivo)
            sino
                registrar_evento("Evasion fallida; ejecutar plan seguro")
                ejecutar plan_seguro
                si en_suelo() entonces
                    desarmar_motores
                fin_si
                entrega_continua = falso
            fin_si
        sino_si condicion_adversa_persistente() o distancia < distancia_segura entonces
            registrar_evento("Condicion adversa persistente; plan alternativo")
            ejecutar plan_seguro
            si en_suelo() entonces
                desarmar_motores
            fin_si
            entrega_continua = falso
        sino_si objetivo_alcanzable() y distancia >= distancia_segura entonces
            liberar_carga()
            registrar_evento("Entrega completada; evaluar nuevo ciclo")
            retornar_base()
            bateria = leer_bateria()
            si bateria >= bateria_minima_inicio entonces
                iniciar_nuevo_ciclo()
                mover_a(destino_x, destino_y, altitud_objetivo)
            sino
                registrar_evento("Bateria insuficiente para nuevo ciclo; mision finalizada")
                desarmar_motores
                entrega_continua = falso
            fin_si
        sino
            esperar(1 s)
        fin_si
    fin_mientras
sino
    registrar_evento("Condiciones iniciales insuficientes; vuelo no iniciado")
    desarmar_motores
fin_si
`

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <header class="topbar">
    <a class="brand" href="#" aria-label="DronSense, inicio">
      <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <span><strong>DRONSENSE</strong><small>SINTAXIS / FLIGHT LAB</small></span>
    </a>
    <div class="top-context"><span class="eyebrow">SIMULADOR DE MISION</span><strong id="top-mode">EN ESPERA</strong></div>
    <div class="top-actions">
      <button id="run-button" class="button button-run" type="button">Ejecutar mision</button>
      <button id="pause-button" class="button button-quiet" type="button" disabled>Pausar</button>
      <button id="reset-button" class="button button-quiet" type="button">Restablecer</button>
    </div>
  </header>

  <main class="workbench">
    <section class="flight-column" aria-label="Vista de simulacion">
      <div class="stage" id="viewport">
        <div class="stage-heading">
          <div class="stage-title"><span class="live-dot"></span><span id="scene-title">PATRULLA / ESCENARIO A</span></div>
          <div class="stage-tags"><span>ENTORNO 3D</span><span>ESCALA m</span><span>TECHO 14 m</span><span id="route-name">AVENIDA SUR</span></div>
        </div>
        <div class="stage-compass" aria-hidden="true"><span>N</span><i></i><span>S</span></div>
        <div class="stage-readout"><span>POSICION LOCAL</span><strong id="position-readout">X 0.0 · Y 0.0 · Z 0.0 m</strong></div>
        <div class="stage-alert" id="stage-alert" hidden><span id="stage-alert-text"></span></div>
        <div class="stage-scale"><span>BASE</span><i></i><span>TRAYECTORIA / PUNTOS CLAVE</span></div>
      </div>

      <div class="flight-strip">
        <div class="flight-status"><span class="status-pip" id="status-pip"></span><span id="flight-status">Dron en plataforma</span></div>
        <div class="flight-values"><span>ALT <strong id="alt-value">0.0 m</strong></span><span>VEL <strong id="speed-value">0.0 m/s</strong></span><span>WP <strong id="waypoint-value">00 / 04</strong></span></div>
          <label class="follow-setting"><input id="follow-toggle" type="checkbox"><span>Seguimiento del dron</span></label>
        <select id="follow-mode" aria-label="Modo de seguimiento">
          <option value="smooth">Suave</option>
          <option value="close">Cercano</option>
        </select>
        <button id="operator-button" class="strip-button" type="button" hidden>Tomar control</button>
        <div class="manual-controls" id="manual-controls" role="group" aria-label="Mando manual del operador" hidden>
          <span>MANUAL</span>
          <button id="rtl-button" type="button">Regresar a base</button>
          <button id="land-here-button" type="button">Aterrizar aqui</button>
        </div>
        <div class="speed-control" role="group" aria-label="Velocidad de simulacion">
          <span>SIM</span>
          <button type="button" data-speed="1" class="is-selected" aria-pressed="true">1x</button>
          <button type="button" data-speed="2" aria-pressed="false">2x</button>
          <button type="button" data-speed="10" aria-pressed="false">10x</button>
        </div>
      </div>
    </section>

    <aside class="inspector" aria-label="Paneles de mision">
      <div class="inspector-heading"><div><span class="eyebrow">CONSOLA DE VUELO</span><h1>Control de mision</h1></div><span class="system-badge" id="system-badge">LISTO</span></div>

      <details class="panel scenario-panel" open>
        <summary><span class="summary-index">01</span><span>Programa DronSense</span><span class="summary-meta" id="program-label">ESCENARIO A</span></summary>
        <div class="panel-content">
          <div class="scenario-tabs" role="group" aria-label="Escenario">
            <button type="button" class="scenario-tab is-selected" data-scenario="a">A · Patrulla</button>
            <button type="button" class="scenario-tab" data-scenario="b">B · Entrega</button>
          </div>
          <label class="editor-label" for="dsl-editor">SCRIPT DE MISION <span>.dronsense</span></label>
          <textarea id="dsl-editor" spellcheck="false" aria-label="Editor de programa DronSense"></textarea>
          <div class="editor-foot"><span id="editor-state">DRONSENSE / UTF-8</span><button id="restore-script" type="button" class="text-action">Restaurar ejemplo</button></div>
        </div>
      </details>

      <details class="panel telemetry-panel" open>
        <summary><span class="summary-index">02</span><span>Telemetria</span><span class="summary-meta" id="sensor-status">SENSORES OK</span></summary>
        <div class="panel-content telemetry-content">
          <div class="battery-row"><div><span class="metric-label">BATERIA LIPO</span><strong id="battery-value">100%</strong></div><div class="battery-track"><span id="battery-fill"></span></div></div>
          <div class="telemetry-grid">
            <div class="telemetry-cell"><span>Voltaje/celda</span><strong id="voltage-value">4.20 V</strong></div>
            <div class="telemetry-cell"><span>Temperatura pack</span><strong id="temperature-value">24 C</strong></div>
            <div class="telemetry-cell"><span>Altitud LiDAR</span><strong id="altitude-value">0.0 m</strong></div>
            <div class="telemetry-cell"><span>Proximidad</span><strong id="proximity-value">35.0 m</strong></div>
            <div class="telemetry-cell"><span>Orientacion Y/P/R</span><strong id="attitude-value">0 / 0 / 0 deg</strong></div>
            <div class="telemetry-cell"><span>GNSS local</span><strong id="gnss-value">0.0, 0.0 m</strong></div>
            <div class="telemetry-cell"><span>Carga util</span><strong id="payload-value">SIN CARGA</strong></div>
          </div>
          <div class="subsystem-line"><span class="subsystem-led"></span>BLDC / IMU / GNSS / LIDAR / CARGA UTIL</div>
          <details class="telemetry-fold">
            <summary>Entorno y actuadores<span id="env-summary">VIENTO 0.0 m/s</span></summary>
            <div class="telemetry-fold-body">
              <div class="telemetry-cell"><span>Viento</span><strong id="wind-value">0.0 m/s · 45 deg</strong></div>
              <div class="telemetry-cell"><span>Calidad GNSS</span><strong id="gnss-quality-value">100%</strong></div>
              <div class="telemetry-cell"><span>Confianza sensor</span><strong id="confidence-value">100%</strong></div>
              <div class="telemetry-cell"><span>Obstaculo cercano</span><strong id="obstacle-type-value">ninguno · 0%</strong></div>
              <div class="telemetry-cell"><span>Enlace</span><strong id="link-value">ACTIVO</strong></div>
            </div>
          </details>
        </div>
      </details>

      <details class="panel fault-panel">
        <summary><span class="summary-index">03</span><span>Fallas y entorno</span><span class="summary-meta" id="fault-count">0 ACTIVAS · SEM 1</span></summary>
        <div class="panel-content fault-content">
          <div class="fault-tabs" role="tablist" aria-label="Modo de inyeccion de fallas">
            <button type="button" class="scenario-tab is-selected" data-fault-mode="manual" role="tab" aria-selected="true">Manual</button>
            <button type="button" class="scenario-tab" data-fault-mode="aleatorio" role="tab" aria-selected="false">Aleatorio</button>
            <button type="button" class="scenario-tab" data-fault-mode="guion" role="tab" aria-selected="false">Guion</button>
          </div>
          <div class="fault-pane" data-fault-pane="manual">
            <details class="fault-group">
              <summary>Obstaculos</summary>
              <div class="fault-group-body">
                <label class="fault-option fault-compact" title="Hover determinista ${OBSTACLE_PLACEMENT_AHEAD} m por delante"><input type="checkbox" data-fault="intruder"><span class="fault-copy"><strong>Intruso estatico</strong></span><span class="fault-indicator"></span></label>
                <label class="fault-option fault-compact" title="Cruce oblicuo 30-90 grados · 2-4 m/s · 6-12 m"><input type="checkbox" data-fault="dron_movil"><span class="fault-copy"><strong>Dron movil no cooperativo</strong></span><span class="fault-indicator"></span></label>
                <label class="fault-option fault-compact" title="Deteccion optica 70% · lecturas inestables"><input type="checkbox" data-fault="ave"><span class="fault-copy"><strong>Ave en merodeo</strong></span><span class="fault-indicator"></span></label>
                <label class="fault-option fault-compact" title="Barrido 0.05 rad/s · carga colgante"><input type="checkbox" data-fault="grua_operando"><span class="fault-copy"><strong>Grua en operacion</strong></span><span class="fault-indicator"></span></label>
              </div>
            </details>
            <details class="fault-group">
              <summary>Sensores y enlace</summary>
              <div class="fault-group-body">
                <label class="fault-option fault-compact" title="Lectura obsoleta o no valida"><input type="checkbox" data-fault="proximity"><span class="fault-copy"><strong>Proximidad degradada</strong></span><span class="fault-indicator"></span></label>
                <label class="fault-option fault-compact" title="Calidad GNSS de 100 a 20 en 15 s"><input type="checkbox" data-fault="gnss_degradado"><span class="fault-copy"><strong>GNSS degradado</strong></span><span class="fault-indicator"></span></label>
                <label class="fault-option fault-compact" title="Enlace perdido; contingencia automatica a los 10 s"><input type="checkbox" data-fault="enlace_perdido"><span class="fault-copy"><strong>Enlace perdido</strong></span><span class="fault-indicator"></span></label>
              </div>
            </details>
            <details class="fault-group">
              <summary>Energia</summary>
              <div class="fault-group-body">
                <label class="fault-option fault-compact" title="Carga inicial al 9% · calculo RTL"><input type="checkbox" data-fault="battery"><span class="fault-copy"><strong>Bateria critica</strong></span><span class="fault-indicator"></span></label>
                <label class="fault-option fault-compact" title="Temperatura a 52 C en 20 s; potencia reducida"><input type="checkbox" data-fault="sobrecalentamiento"><span class="fault-copy"><strong>Sobrecalentamiento</strong></span><span class="fault-indicator"></span></label>
              </div>
            </details>
            <details class="fault-group">
              <summary>Entorno</summary>
              <div class="fault-group-body">
                <label class="fault-option fault-compact" title="Rampa de viento a 9 m/s en 10 s"><input type="checkbox" data-fault="viento_fuerte"><span class="fault-copy"><strong>Viento fuerte</strong></span><span class="fault-indicator"></span></label>
              </div>
            </details>
          </div>
          <div class="fault-pane" data-fault-pane="aleatorio" hidden>
            <div class="fault-fields">
              <label for="fault-mean-interval">Intervalo medio (s)<input id="fault-mean-interval" type="number" min="5" step="1" value="25"></label>
              <label for="fault-seed">Semilla<input id="fault-seed" type="number" min="0" step="1" value="1"></label>
            </div>
            <p class="fault-hint">Fallas generadas con PRNG desde t=8 s, nunca dos a la vez ni repetidas mientras sigan activas.</p>
          </div>
          <div class="fault-pane" data-fault-pane="guion" hidden>
            <label class="editor-label" for="fault-guion">GUION DE FALLAS <span>t=20s viento_fuerte</span></label>
            <textarea id="fault-guion" spellcheck="false" aria-label="Guion de fallas">t=20s viento_fuerte
t=45s gnss_degradado duracion=10s</textarea>
            <div class="guion-errors" id="guion-errors" role="status"></div>
          </div>
        </div>
      </details>

      <details class="panel log-panel" open>
        <summary><span class="summary-index">04</span><span>Bitacora</span><span class="summary-meta" id="log-count">0 EVENTOS</span></summary>
        <div class="panel-content log-content">
          <details class="report-fold" id="report-fold" hidden>
            <summary>Reporte final<span id="report-summary"></span></summary>
            <div class="report-grid" id="report-fields"></div>
            <div class="report-actions"><button id="export-report" type="button" class="text-action">Exportar reporte (JSON)</button></div>
          </details>
          <div class="log-entries" id="event-log" aria-live="polite"></div>
        </div>
      </details>

      <div class="inspector-footer"><span class="safety-marker"></span><span>SIMULACION VIRTUAL · SIN CONTROL DE HARDWARE</span></div>
    </aside>
  </main>
  <footer class="app-footer"><span>UNEG · LENGUAJE Y COMPILADORES · 2026-II</span><span>DRONSENSE <i>0.1.0</i></span></footer>
`

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const editor = byId<HTMLTextAreaElement>('dsl-editor')
const runButton = byId<HTMLButtonElement>('run-button')
const pauseButton = byId<HTMLButtonElement>('pause-button')
const resetButton = byId<HTMLButtonElement>('reset-button')
const eventLog = byId<HTMLDivElement>('event-log')
const reportFold = byId<HTMLDetailsElement>('report-fold')
const reportFields = byId<HTMLDivElement>('report-fields')
const reportSummary = byId<HTMLSpanElement>('report-summary')
const faultBoxes = [...document.querySelectorAll<HTMLInputElement>('[data-fault]')]
const faultSeedInput = byId<HTMLInputElement>('fault-seed')
const faultMeanInput = byId<HTMLInputElement>('fault-mean-interval')
const guionEditor = byId<HTMLTextAreaElement>('fault-guion')
const guionErrors = byId<HTMLDivElement>('guion-errors')
const operatorButton = byId<HTMLButtonElement>('operator-button')
const manualControls = byId<HTMLDivElement>('manual-controls')
const rtlButton = byId<HTMLButtonElement>('rtl-button')
const landHereButton = byId<HTMLButtonElement>('land-here-button')
let currentScenario: 'a' | 'b' = 'a'
let faultMode: 'manual' | 'aleatorio' | 'guion' = 'manual'
let runToken = 0
let runState: 'idle' | 'running' | 'paused' | 'manual' = 'idle'

function addLog(message: string, type = 'normal'): void {
  const row = document.createElement('div')
  row.className = `log-entry log-${type}`
  const time = document.createElement('time')
  time.textContent = new Date().toLocaleTimeString('es-VE', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const text = document.createElement('span')
  text.textContent = message
  row.append(time, text)
  eventLog.prepend(row)
  while (eventLog.children.length > 80) eventLog.lastElementChild?.remove()
  byId('log-count').textContent = `${eventLog.children.length} EVENTOS`
}

function updateFlight(snapshot: FlightSnapshot): void {
  byId('top-mode').textContent = snapshot.mode
  byId('flight-status').textContent = snapshot.motorsArmed
    ? snapshot.airborne ? 'Vuelo activo · motores armados' : 'Motores armados · en tierra'
    : snapshot.airborne ? 'Aterrizaje/contingencia' : 'Dron en plataforma'
  byId('alt-value').textContent = `${snapshot.altitude.toFixed(1)} m`
  byId('altitude-value').textContent = `${snapshot.altitude.toFixed(1)} m`
  byId('speed-value').textContent = `${snapshot.speed.toFixed(1)} m/s`
  byId('waypoint-value').textContent = `${String(Math.min(snapshot.waypoint, snapshot.waypointCount)).padStart(2, '0')} / ${String(snapshot.waypointCount).padStart(2, '0')}`
  byId('position-readout').textContent = `X ${snapshot.x.toFixed(1)} · Y ${snapshot.y.toFixed(1)} · Z ${snapshot.altitude.toFixed(1)} m`
  byId('route-name').textContent = snapshot.routeName
  byId('battery-value').textContent = `${Math.round(snapshot.battery)}%`
  byId('battery-fill').setAttribute('style', `width:${Math.max(0, Math.min(100, snapshot.battery))}%`)
  byId('voltage-value').textContent = `${snapshot.cellVoltage.toFixed(2)} V`
  byId('temperature-value').textContent = `${snapshot.temperature.toFixed(0)} C`
  byId('proximity-value').textContent = snapshot.sensorValid ? `${snapshot.obstacleDistance.toFixed(1)} m` : 'NO VALIDA'
  byId('attitude-value').textContent = `${snapshot.yaw.toFixed(0)} / ${snapshot.pitch.toFixed(0)} / ${snapshot.roll.toFixed(0)} deg`
  byId('gnss-value').textContent = `${snapshot.gnssX.toFixed(1)}, ${snapshot.gnssY.toFixed(1)} m · ${snapshot.gnssQuality.toFixed(0)}%`
  byId('wind-value').textContent = `${snapshot.windSpeed.toFixed(1)} m/s · ${snapshot.windDirection.toFixed(0)} deg`
  byId('env-summary').textContent = `VIENTO ${snapshot.windSpeed.toFixed(1)} m/s`
  byId('gnss-quality-value').textContent = `${snapshot.gnssQuality.toFixed(0)}%`
  byId('confidence-value').textContent = `${(snapshot.sensorValid ? snapshot.proximityConfidence : 0).toFixed(0)}%`
  byId('obstacle-type-value').textContent = `${snapshot.obstacleType} · ${snapshot.obstacleRisk}%`
  byId('link-value').textContent = snapshot.linkActive ? 'ACTIVO' : 'PERDIDO'
  byId('link-value').classList.toggle('is-warning', !snapshot.linkActive)
  byId('payload-value').textContent = snapshot.payloadReleased ? 'ENTREGADA' : currentScenario === 'b' ? 'SUJETA' : 'SIN CARGA'
  byId('sensor-status').textContent = snapshot.sensorValid ? 'SENSORES OK' : 'PROXIMIDAD DEGRADADA'
  byId('sensor-status').classList.toggle('is-warning', !snapshot.sensorValid)
  byId('battery-fill').classList.toggle('is-critical', snapshot.battery < BATTERY_CRITICAL_PERCENT)
  byId('battery-value').classList.toggle('is-critical-text', snapshot.battery < BATTERY_CRITICAL_PERCENT)
  byId('status-pip').classList.toggle('is-airborne', snapshot.airborne)
  const badge = byId('system-badge')
  badge.textContent = snapshot.battery < BATTERY_CRITICAL_PERCENT || !snapshot.sensorValid ? 'ALERTA' : snapshot.motorsArmed ? 'EN VUELO' : 'LISTO'
  badge.classList.toggle('is-warning', snapshot.battery < BATTERY_CRITICAL_PERCENT || !snapshot.sensorValid)
  const alert = byId<HTMLDivElement>('stage-alert')
  const alertText = byId<HTMLSpanElement>('stage-alert-text')
  alert.hidden = snapshot.sensorValid && snapshot.battery >= BATTERY_CRITICAL_PERCENT
  alertText.textContent = snapshot.gnssQuality < 15
    ? 'GNSS INVALIDO · NAVEGACION SUSPENDIDA'
    : !snapshot.sensorValid ? 'SENSOR DE PROXIMIDAD NO CONFIABLE' : 'BATERIA EN UMBRAL CRITICO'
  operatorButton.textContent = snapshot.operatorControl ? 'Devolver control' : 'Tomar control'
  operatorButton.classList.toggle('is-active', snapshot.operatorControl)
  operatorButton.hidden = runState !== 'running' && runState !== 'manual'
  manualControls.hidden = !snapshot.operatorControl
  const activeFaults = snapshot.activeFaults
  byId('fault-count').textContent = `${activeFaults.length} ACTIVAS · SEM ${snapshot.seed}`
  byId('fault-count').classList.toggle('is-warning', activeFaults.length > 3)
  faultBoxes.forEach((box) => {
    box.checked = activeFaults.includes(box.dataset.fault as FaultName)
  })
}

const world = new FlightWorld(byId<HTMLDivElement>('viewport'), updateFlight)
window.addEventListener('dronsense-log', (event) => {
  const message = (event as CustomEvent<string>).detail
  addLog(message, /critica|bloque|degradad|invalida|alternativo|fallo|evasion insuficiente/i.test(message) ? 'warning' : 'normal')
})

let lastReport: Record<string, unknown> | null = null

function reportCell(label: string, value: string): HTMLDivElement {
  const cell = document.createElement('div')
  cell.className = 'report-field'
  const name = document.createElement('span')
  name.textContent = label
  const strong = document.createElement('strong')
  strong.textContent = value
  cell.append(name, strong)
  return cell
}

function hideReport(): void {
  reportFold.hidden = true
  reportFold.open = false
  lastReport = null
}

function showReport(): void {
  const metrics = world.missionMetrics()
  const faults = metrics.faults.map((fault) => ({
    falla: fault.name,
    origen: fault.origin,
    inicio_s: Number(fault.startedAt.toFixed(1)),
    duracion_s: fault.duration,
    estado: fault.state,
  }))
  const alerts = metrics.alerts.map((alert) => ({
    nivel: alert.level,
    mensaje: alert.message,
    planteada_s: Number(alert.raisedAt.toFixed(1)),
  }))
  const report = {
    simulacion: 'DronSense',
    escenario: currentScenario.toUpperCase(),
    fecha: new Date().toISOString(),
    ruta: metrics.routeName,
    semilla: metrics.seed,
    tiempo_simulado_s: Number(metrics.simTime.toFixed(1)),
    distancia_m: Number(metrics.distance.toFixed(1)),
    bateria_final_pct: Number(metrics.batteryFinal.toFixed(1)),
    energia_consumida_pct: Number(metrics.energyUsedPercent.toFixed(1)),
    evasiones_intentadas: metrics.evasionAttempts,
    evasiones_exitosas: metrics.evasionsSucceeded,
    fallas: faults,
    alertas: alerts,
    violaciones_envelope: metrics.envelopeViolations,
    estado_final: {
      modo: metrics.finalMode,
      en_vuelo: metrics.airborne,
      motores_armados: metrics.motorsArmed,
    },
  }
  lastReport = report
  reportFields.replaceChildren(
    reportCell('TIEMPO', `${report.tiempo_simulado_s.toFixed(0)} s`),
    reportCell('DISTANCIA', `${report.distancia_m.toFixed(0)} m`),
    reportCell('ENERGIA', `${report.energia_consumida_pct.toFixed(0)}% · queda ${report.bateria_final_pct.toFixed(0)}%`),
    reportCell('EVASIONES', `${report.evasiones_intentadas} intentos · ${report.evasiones_exitosas} exitosas`),
    reportCell('ALERTAS', `${alerts.length} registradas`),
    reportCell('ENVELOPE', `${report.violaciones_envelope} rechazos`),
    reportCell('ESTADO FINAL', `${report.estado_final.modo} · ${report.estado_final.en_vuelo ? 'en vuelo' : 'en suelo'} · ${report.estado_final.motores_armados ? 'armado' : 'desarmado'}`),
  )
  if (faults.length > 0) {
    const row = document.createElement('div')
    row.className = 'report-faults'
    row.textContent = faults
      .map((fault) => `${fault.falla} · ${fault.origen} · ${fault.duracion_s === null ? 'sin duracion' : `${fault.duracion_s.toFixed(0)} s`} · ${fault.estado}`)
      .join('\n')
    reportFields.append(row)
  }
  reportSummary.textContent = `${report.tiempo_simulado_s.toFixed(0)} s · SEMILLA ${report.semilla}`
  reportFold.hidden = false
  reportFold.open = false
}

function scriptFor(scenario: 'a' | 'b'): string {
  return scenario === 'a' ? scenarioA : scenarioB
}

function setScenario(scenario: 'a' | 'b'): void {
  currentScenario = scenario
  world.setDeliveryMission(scenario === 'b')
  const followEnabled = scenario === 'b'
  const followMode = scenario === 'b' ? 'close' : 'smooth'
  byId<HTMLInputElement>('follow-toggle').checked = followEnabled
  byId<HTMLSelectElement>('follow-mode').value = followMode
  world.setCameraFollow(followEnabled, followMode)
  editor.value = scriptFor(scenario)
  document.querySelectorAll<HTMLButtonElement>('[data-scenario]').forEach((button) => {
    button.classList.toggle('is-selected', button.dataset.scenario === scenario)
  })
  const label = scenario === 'a' ? 'ESCENARIO A' : 'ESCENARIO B'
  byId('program-label').textContent = label
  byId('scene-title').textContent = scenario === 'a' ? 'PATRULLA / ESCENARIO A' : 'ENTREGA / ESCENARIO B'
  addLog(`Programa cargado: ${scenario === 'a' ? 'Escenario A · Patrulla' : 'Escenario B · Entrega'}`)
}

function setRunState(next: 'idle' | 'running' | 'paused' | 'manual'): void {
  runState = next
  runButton.disabled = next === 'running' || next === 'manual'
  pauseButton.disabled = next === 'idle' || next === 'manual'
  pauseButton.textContent = next === 'paused' ? 'Continuar' : 'Pausar'
  operatorButton.hidden = next === 'idle' || next === 'paused'
  if (next !== 'manual') manualControls.hidden = true
  byId('editor-state').textContent = next === 'running'
    ? 'EJECUTANDO'
    : next === 'paused' ? 'EN PAUSA' : next === 'manual' ? 'CONTROL MANUAL' : 'DRONSENSE / UTF-8'
}

async function runMission(): Promise<void> {
  runToken += 1
  const token = runToken
  const seed = Math.max(0, Math.floor(Number(faultSeedInput.value) || 1))
  const meanInterval = Math.max(5, Number(faultMeanInput.value) || 25)
  guionErrors.replaceChildren()
  hideReport()
  world.setSeed(seed)
  world.reset()
  if (faultMode === 'aleatorio') {
    world.startRandomFaultSchedule(seed, meanInterval)
  } else if (faultMode === 'guion') {
    const errors = world.loadGuion(guionEditor.value)
    for (const error of errors) {
      addLog(`ERROR guion linea ${error.line}: ${error.message}`, 'warning')
      const row = document.createElement('div')
      row.textContent = `Linea ${error.line}: ${error.message}`
      guionErrors.append(row)
    }
  }
  setRunState('running')
  addLog(`Inicio de mision ${currentScenario.toUpperCase()} · semilla ${seed} · fallas ${faultMode.toUpperCase()}`, 'system')
  const initialValues: Record<string, RuntimeValue> = {
    altitud_crucero: quantity(8, 'm'),
    altitud_objetivo: quantity(8, 'm'),
    bateria_minima_inicio: quantity(35, '%'),
    bateria_critica: quantity(BATTERY_CRITICAL_PERCENT, '%'),
    umbral_deteccion: quantity(OBSTACLE_DETECTION_DISTANCE, 'm'),
    distancia_segura: quantity(OBSTACLE_SAFETY_DISTANCE, 'm'),
    destino_x: quantity(89, 'm'),
    destino_y: quantity(8, 'm'),
    base: 'base',
    punto_espera: 'punto_espera',
  }
  try {
    await executeDsl(editor.value, {
      call: (name, args) => {
        if (token !== runToken) throw new Error('Ejecucion cancelada por el operador')
        return world.invoke(name, args)
      },
      tick: async () => {
        if (token !== runToken) throw new Error('Ejecucion cancelada por el operador')
        await world.tick()
      },
    }, initialValues, 30000, (diagnostic: DslDiagnostic) => {
      if (token !== runToken) return
      const label = diagnostic.severity === 'error' ? 'ERROR' : 'AVISO'
      addLog(`${label} linea ${diagnostic.line}, columna ${diagnostic.column}: ${diagnostic.message}`, diagnostic.severity === 'error' ? 'warning' : 'system')
    })
    if (token === runToken) {
      if (world.isAirborne() && !world.isContingencyActive()) {
        try {
          await world.abortSafely()
        } catch (abortError) {
          addLog(`Aborto seguro interrumpido: ${abortError instanceof Error ? abortError.message : 'error desconocido'}`, 'warning')
        }
      } else if (!world.isAirborne()) await world.invoke('desarmar_motores', [])
      addLog('Programa finalizado', 'system')
      if (currentScenario === 'b' && world.hasDeliveredPackage()) {
        byId<HTMLInputElement>('follow-toggle').checked = false
        byId<HTMLSelectElement>('follow-mode').value = 'smooth'
        world.setCameraFollow(false, 'smooth')
      }
    }
  } catch (error) {
    if (token === runToken) {
      const message = error instanceof Error ? error.message : 'Error desconocido del interprete'
      addLog(message, 'warning')
      if (world.isAirborne() && !world.isContingencyActive()) {
        try {
          await world.abortSafely()
        } catch (abortError) {
          addLog(`Aborto seguro interrumpido: ${abortError instanceof Error ? abortError.message : 'error desconocido'}`, 'warning')
        }
      } else if (!world.isAirborne()) await world.invoke('desarmar_motores', [])
      addLog('Mision finalizada con contingencia', 'system')
    }
  } finally {
    if (token === runToken) {
      if (world.isContingencyActive()) addLog('Contingencia automatica en curso; esperando resolucion', 'system')
      await world.waitForContingency()
      if (token === runToken) {
        if (!world.isAirborne()) await world.invoke('desarmar_motores', [])
        showReport()
        setRunState('idle')
      }
    }
  }
}

runButton.addEventListener('click', () => { void runMission() })
pauseButton.addEventListener('click', () => {
  if (runState === 'running') {
    world.setPaused(true)
    setRunState('paused')
    addLog('Simulacion pausada', 'system')
  } else if (runState === 'paused') {
    world.setPaused(false)
    setRunState('running')
    addLog('Simulacion reanudada', 'system')
  }
})
resetButton.addEventListener('click', () => { void resetMission() })

operatorButton.addEventListener('click', () => {
  if (world.isOperatorControl()) {
    world.returnOperatorControl()
    manualControls.hidden = true
    setRunState('running')
  } else {
    world.takeOperatorControl()
    setRunState('manual')
  }
})

async function closeOperatorMission(message: string): Promise<void> {
  runToken += 1
  world.endOperatorSession()
  addLog(message, 'system')
  showReport()
  setRunState('idle')
}

function lockManualButtons(locked: boolean): void {
  rtlButton.disabled = locked
  landHereButton.disabled = locked
}

async function operatorReturnToBase(): Promise<void> {
  if (runState !== 'manual' || rtlButton.disabled) return
  lockManualButtons(true)
  addLog('Operador ordena regreso a base', 'system')
  try {
    await world.operatorReturnToBase()
    await closeOperatorMission('Mision finalizada por el operador: regreso a base')
  } catch (error) {
    addLog(`Regreso a base interrumpido: ${error instanceof Error ? error.message : 'error desconocido'}`, 'warning')
  } finally {
    lockManualButtons(false)
  }
}

async function operatorLandHere(): Promise<void> {
  if (runState !== 'manual' || landHereButton.disabled) return
  lockManualButtons(true)
  addLog('Operador ordena aterrizaje en sitio', 'system')
  try {
    const landed = await world.operatorLandHere()
    if (landed) await closeOperatorMission('Mision finalizada por el operador: aterrizaje en sitio')
  } catch (error) {
    addLog(`Aterrizaje en sitio interrumpido: ${error instanceof Error ? error.message : 'error desconocido'}`, 'warning')
  } finally {
    lockManualButtons(false)
  }
}

rtlButton.addEventListener('click', () => { void operatorReturnToBase() })
landHereButton.addEventListener('click', () => { void operatorLandHere() })

async function resetMission(): Promise<void> {
  runToken += 1
  world.setPaused(false)
  world.reset()
  setRunState('idle')
  eventLog.replaceChildren()
  hideReport()
  addLog('Estado restablecido', 'system')
  world.safePointIssues().forEach((issue) => addLog(`[ALERTA] Punto seguro invalido: ${issue}`, 'warning'))
  guionErrors.replaceChildren()
}

byId<HTMLButtonElement>('export-report').addEventListener('click', () => {
  if (!lastReport) return
  const blob = new Blob([JSON.stringify(lastReport, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `reporte-dronsense-semilla-${String(lastReport.semilla ?? 'x')}.json`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  addLog('Reporte final exportado en JSON', 'system')
})
document.querySelectorAll<HTMLButtonElement>('[data-scenario]').forEach((button) => {
  button.addEventListener('click', () => setScenario(button.dataset.scenario as 'a' | 'b'))
})
byId<HTMLButtonElement>('restore-script').addEventListener('click', () => setScenario(currentScenario))

faultBoxes.forEach((box) => {
  box.addEventListener('change', () => {
    world.injectFault(box.dataset.fault as FaultName, 'MANUAL')
  })
})

document.querySelectorAll<HTMLButtonElement>('[data-fault-mode]').forEach((button) => {
  button.addEventListener('click', () => {
    faultMode = button.dataset.faultMode as 'manual' | 'aleatorio' | 'guion'
    document.querySelectorAll<HTMLButtonElement>('[data-fault-mode]').forEach((option) => {
      const selected = option === button
      option.classList.toggle('is-selected', selected)
      option.setAttribute('aria-selected', String(selected))
    })
    document.querySelectorAll<HTMLElement>('[data-fault-pane]').forEach((pane) => {
      pane.hidden = pane.dataset.faultPane !== faultMode
    })
  })
})

byId<HTMLInputElement>('follow-toggle').addEventListener('change', (event) => {
  world.setCameraFollow((event.currentTarget as HTMLInputElement).checked, byId<HTMLSelectElement>('follow-mode').value as 'smooth' | 'close')
})
byId<HTMLSelectElement>('follow-mode').addEventListener('change', (event) => {
  world.setCameraFollow(byId<HTMLInputElement>('follow-toggle').checked, (event.currentTarget as HTMLSelectElement).value as 'smooth' | 'close')
})

document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((button) => {
  button.addEventListener('click', () => {
    const multiplier = Number(button.dataset.speed) as 1 | 2 | 10
    world.setSpeedMultiplier(multiplier)
    document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((option) => {
      const selected = option === button
      option.classList.toggle('is-selected', selected)
      option.setAttribute('aria-pressed', String(selected))
    })
  })
})

editor.value = scenarioA
addLog('DronSense listo para ejecutar', 'system')
world.safePointIssues().forEach((issue) => addLog(`[ALERTA] Punto seguro invalido: ${issue}`, 'warning'))