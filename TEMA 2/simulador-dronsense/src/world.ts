import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { Quantity, RuntimeValue } from './dsl'
import { createRng, type Rng } from './rng'
import {
  Environment,
  GNSS_INVALID,
  PROXIMITY_MAX_DISTANCE,
  TEMPERATURE_POWER_LIMIT,
  WIND_DRIFT_FACTOR,
  WIND_TAKEOFF_LIMIT,
  type EnvironmentLoad,
  type WindState,
} from './environment'
import {
  BIRD_DETECTION_PROBABILITY,
  BIRD_ULTRASONIC_RANGE,
  CRANE_ARM_ALTITUDE,
  CRANE_ARM_LENGTH,
  CRANE_LANDING_CLEARANCE,
  CRANE_MAST_HEIGHT,
  CRANE_PIVOT,
  BirdObstacle,
  CraneObstacle,
  MobileDroneObstacle,
  StaticDroneObstacle,
  type HazardPoint,
  type Obstacle,
} from './obstacles'

export type FaultName = 'intruder' | 'dron_movil' | 'ave' | 'grua_operando' | 'battery' | 'proximity'
  | 'gnss_degradado' | 'enlace_perdido' | 'sobrecalentamiento' | 'viento_fuerte'
export type FaultOrigin = 'MANUAL' | 'ALEATORIA' | 'GUION'
export type FaultRecord = {
  name: FaultName
  origin: FaultOrigin
  startedAt: number
  duration: number | null
  state: 'ACTIVA' | 'FINALIZADA'
}
const FAULT_LABELS: Record<FaultName, string> = {
  intruder: 'intruso estatico',
  dron_movil: 'dron movil',
  ave: 'ave en merodeo',
  grua_operando: 'grua en operacion',
  battery: 'bateria critica',
  proximity: 'sensor de proximidad degradado',
  gnss_degradado: 'GNSS degradado',
  enlace_perdido: 'enlace perdido',
  sobrecalentamiento: 'sobrecalentamiento',
  viento_fuerte: 'viento fuerte',
}
const FAULT_NAMES = Object.keys(FAULT_LABELS) as FaultName[]
export const GNSS_FAULT_QUALITY = 20
export const GNSS_FAULT_RAMP_SECONDS = 15
export const LINK_AUTO_CONTINGENCY_SECONDS = 10
export const OVERHEAT_FAULT_TARGET = 52
export const OVERHEAT_FAULT_RAMP_SECONDS = 20
export const WIND_FAULT_SPEED = 9
export const WIND_FAULT_RAMP_SECONDS = 10
export const MAX_SIMULTANEOUS_FAULTS = 3
export const RANDOM_FAULT_FIRST_SECONDS = 8
export const RANDOM_FAULT_MIN_GAP_SECONDS = 1
export const RANDOM_FAULT_HORIZON_SECONDS = 600
const RANDOM_FAULT_MIN_DURATION = 8
const RANDOM_FAULT_MAX_DURATION = 18
const RANDOM_FAULT_MAX_ENTRIES = 24
type ScheduledFault = { at: number; name: FaultName; duration: number | null; origin: FaultOrigin }
export type GuionError = { line: number; message: string }
export type AlertLevel = 'INFO' | 'ADVERTENCIA' | 'CRITICA'
type NavigationOwner = 'dsl' | 'contingency' | 'operator'
export type AlertRecord = {
  level: AlertLevel
  message: string
  raisedAt: number
}
export type MissionMetrics = {
  simTime: number
  distance: number
  batteryFinal: number
  energyUsedPercent: number
  evasionAttempts: number
  evasionsSucceeded: number
  alerts: AlertRecord[]
  faults: FaultRecord[]
  envelopeViolations: number
  finalMode: string
  airborne: boolean
  motorsArmed: boolean
  seed: number
  routeName: string
}
export const BATTERY_CRITICAL_PERCENT = 10
export const OBSTACLE_DETECTION_DISTANCE = 6.5
export const OBSTACLE_SAFETY_DISTANCE = 3.5
export const OBSTACLE_PLACEMENT_AHEAD = 8
export const ULTIMO_RECURSO_PCT = 3
export type FlightSnapshot = {
  x: number
  y: number
  altitude: number
  yaw: number
  pitch: number
  roll: number
  speed: number
  battery: number
  cellVoltage: number
  temperature: number
  obstacleDistance: number
  sensorValid: boolean
  proximityConfidence: number
  gnssX: number
  gnssY: number
  gnssQuality: number
  windSpeed: number
  windDirection: number
  windState: WindState
  motorsArmed: boolean
  airborne: boolean
  mode: string
  waypoint: number
  waypointCount: number
  payloadReleased: boolean
  routeName: string
  linkActive: boolean
  activeFaults: FaultName[]
  seed: number
  simTime: number
  operatorControl: boolean
  obstacleType: string
  obstacleRisk: number
}

type Point = { x: number; y: number; z: number }
type EvasionCandidate = {
  name: string
  points: THREE.Vector3[]
  hoverSeconds?: number
  score?: number
  clearance?: number
}
const MAX_OPERATIONAL_ALTITUDE = 14
const BATTERY_PERCENT_PER_LAP = 22
const BATTERY_RETURN_MARGIN = 3
const EVASION_SPEED = 9.8
const EVASION_BATTERY_FACTOR = 1.45
const EVASION_APPROACH_SPEED = 2.5
const EVASION_VERTICAL_CLEARANCE = OBSTACLE_SAFETY_DISTANCE + 1.2
const EVASION_STRUCTURE_SAFETY = 2.5
const EVASION_STRUCTURE_MARGIN = EVASION_STRUCTURE_SAFETY + 0.3
const EVASION_HOVER_SECONDS = 1.2
const EVASION_REPLAN_SECONDS = 0.25
// Una evasion ya preparada no se cancela al rozar el umbral de deteccion: el viento
// empuja al dron dentro y fuera de el y alternaria avance y espera indefinidamente.
const EVASION_CLEAR_MARGIN = 1.2
const CRANE_PATH_LOOKAHEAD_SECONDS = 2
const DYNAMIC_PREDICTION_HORIZONS = [0, 0.4, 0.8, 1.4]
const CRANE_PREDICTION_HORIZONS = [0, 0.8, 1.6, CRANE_PATH_LOOKAHEAD_SECONDS]
const ROUTE_BLOCKED_READS = 3
const ADVERSE_PERSISTENCE_SECONDS = 3
const HOVER_DRAIN_PERCENT_PER_SECOND = 0.03
const PROXIMITY_READ_INTERVAL = 0.12
const MOBILE_DRONE_MIN_ALTITUDE = 6
const MOBILE_DRONE_MAX_ALTITUDE = 12
const MOBILE_DRONE_MIN_SPEED = 2
const MOBILE_DRONE_MAX_SPEED = 4
const MOBILE_DRONE_HALF_PATH = 22
const MOBILE_CROSSING_MAX_OFFSET = 5
const MOBILE_CROSSING_MIN_ANGLE = 30
const MOBILE_CROSSING_MAX_ANGLE = 90
const CRANE_HOVER_TIMEOUT_SECONDS = 24
const CRANE_HOVER_RECHECK_SECONDS = 1
const CRANE_DELIVERY_CAUTION_DISTANCE = 12
const COVERED_WAYPOINT_TRIGGER = OBSTACLE_SAFETY_DISTANCE + 0.4
const COVERED_WAYPOINT_STANDOFF = OBSTACLE_SAFETY_DISTANCE + 0.8
const COVERED_WAYPOINT_HOLD_SECONDS = 8
const COVERED_WAYPOINT_RECHECK_SECONDS = 0.8
const DELIVERY_ANIMATION_RISE_END = 1.6
const DELIVERY_ANIMATION_WALK_END = 3.4
const DELIVERY_ANIMATION_PICKUP_END = 4.4
const DELIVERY_ANIMATION_RETURN_END = 6.2
const DELIVERY_ANIMATION_DESCEND_END = 7.0
const DELIVERY_ANIMATION_CLOSE_END = 7.8
const DELIVERY_ANIMATION_PACKAGE_TAKEN = 4.0
const DELIVERY_ANIMATION_HATCH_OFFSET = 2.4
const DELIVERY_DESTINATION_RADIUS = 3
const OPERATIONAL_BOUNDS = { minX: -5, maxX: 125, minZ: -35, maxZ: 42 }
const Y_AXIS = new THREE.Vector3(0, 1, 0)
const baseLandingPoint: Point = { x: 0, y: 0, z: 0.8 }
const receiverRoofPoint: Point = { x: 89, y: 8, z: 9.5 }
const DELIVERY_HOVER_ALTITUDE = 10.12
const DELIVERY_APPROACH_ALTITUDE = 12
type RoutePlan = { name: string; route: Point[]; checkpoints: Point[]; emergency: Point; delivery: Point; approach: Point[] }
const deliveryApproachFor = (route: Point[], branch: { x: number; y: number }): Point[] => {
  const branchIndex = route.findIndex((point) => point.x === branch.x && point.y === branch.y)
  if (branchIndex < 1) throw new Error('La ruta de entrega no contiene el punto de bifurcacion')
  // Sigue la ruta normal hasta el nodo de bifurcacion y entra a la vertical de
  // la plataforma en un solo tramo, sin rodear el edificio ni retroceder.
  return [
    ...route.slice(1, branchIndex + 1),
    { x: receiverRoofPoint.x, y: receiverRoofPoint.y, z: DELIVERY_APPROACH_ALTITUDE },
  ]
}
const makeRoutePlan = (
  name: string,
  route: Point[],
  checkpoints: Point[],
  emergency: Point,
  branch: { x: number; y: number },
): RoutePlan => ({
  name,
  route,
  checkpoints,
  emergency,
  delivery: receiverRoofPoint,
  approach: deliveryApproachFor(route, branch),
})
const routePlans: RoutePlan[] = [
  makeRoutePlan('AVENIDA SUR', [
    { x: 0, y: 0, z: 0 }, { x: 7, y: -8, z: 8 }, { x: 7, y: -29, z: 9 },
    { x: 40, y: -29, z: 10 }, { x: 40, y: -8, z: 10 }, { x: 58, y: -8, z: 11 },
    { x: 101, y: -8, z: 12 }, { x: 101, y: 14, z: 12 }, { x: 101, y: 34, z: 12 },
    { x: 79, y: 34, z: 11 }, { x: 58, y: 34, z: 12 }, { x: 40, y: 34, z: 11 },
    { x: 40, y: 14, z: 10 }, { x: 7, y: 14, z: 9 }, { x: 7, y: -8, z: 8 },
  ], [
    { x: 27, y: -20, z: 0 }, { x: 50, y: -20, z: 0 }, { x: 90, y: -20, z: 0 }, { x: 27, y: 24, z: 0 }, { x: 91, y: 24, z: 0 },
  ], { x: 90, y: -20, z: 0 }, { x: 101, y: -8 }),
  makeRoutePlan('CORREDOR CENTRAL', [
    { x: 0, y: 0, z: 0 }, { x: 7, y: -8, z: 8 }, { x: 40, y: -8, z: 9 }, { x: 40, y: 14, z: 10 },
    { x: 40, y: 34, z: 10 }, { x: 58, y: 34, z: 11 }, { x: 79, y: 34, z: 11 }, { x: 101, y: 34, z: 12 },
    { x: 101, y: 14, z: 12 }, { x: 101, y: -8, z: 11 }, { x: 58, y: -8, z: 10 }, { x: 58, y: -29, z: 11 },
    { x: 40, y: -29, z: 10 }, { x: 7, y: -29, z: 9 }, { x: 7, y: -8, z: 8 },
  ], [
    { x: 27, y: -20, z: 0 }, { x: 50, y: -20, z: 0 }, { x: 90, y: -20, z: 0 }, { x: 27, y: 24, z: 0 }, { x: 91, y: 24, z: 0 },
  ], { x: 91, y: 24, z: 0 }, { x: 101, y: 14 }),
  makeRoutePlan('ZIGZAG ESTE', [
    { x: 0, y: 0, z: 0 }, { x: 7, y: -8, z: 8 }, { x: 7, y: -29, z: 9 }, { x: 58, y: -29, z: 11 },
    { x: 58, y: -19, z: 11 }, { x: 58, y: -8, z: 10 }, { x: 101, y: -8, z: 12 }, { x: 101, y: 14, z: 12 }, { x: 101, y: 34, z: 12 },
    { x: 79, y: 34, z: 11 }, { x: 58, y: 34, z: 11 }, { x: 40, y: 34, z: 10 }, { x: 40, y: 14, z: 10 },
    { x: 7, y: 14, z: 9 }, { x: 7, y: -8, z: 8 },
  ], [
    { x: 27, y: -20, z: 0 }, { x: 50, y: -20, z: 0 }, { x: 90, y: -20, z: 0 }, { x: 27, y: 24, z: 0 }, { x: 91, y: 24, z: 0 },
  ], { x: 90, y: -20, z: 0 }, { x: 101, y: -8 }),
  makeRoutePlan('AVENIDAS CRUZADAS', [
    { x: 0, y: 0, z: 0 }, { x: 7, y: -8, z: 8 }, { x: 40, y: -8, z: 9 }, { x: 58, y: -8, z: 10 },
    { x: 58, y: -19, z: 10.5 }, { x: 58, y: -29, z: 11 }, { x: 101, y: -29, z: 12 }, { x: 101, y: -8, z: 11 }, { x: 101, y: 14, z: 12 },
    { x: 101, y: 34, z: 12 }, { x: 58, y: 34, z: 11 }, { x: 40, y: 34, z: 10 }, { x: 40, y: 14, z: 10 },
    { x: 40, y: -8, z: 9 }, { x: 7, y: -8, z: 8 },
  ], [
    { x: 27, y: -20, z: 0 }, { x: 50, y: -20, z: 0 }, { x: 90, y: -20, z: 0 }, { x: 27, y: 24, z: 0 }, { x: 91, y: 24, z: 0 },
  ], { x: 27, y: 24, z: 0 }, { x: 101, y: -8 }),
]
let activeRouteIndex = 0
let activeRouteName = routePlans[0].name
let route = routePlans[0].route
let checkpoints = routePlans[0].checkpoints
let emergencyZone = routePlans[0].emergency
let deliveryPoint = routePlans[0].delivery
let deliveryApproach = routePlans[0].approach
let deliveryReturnRoute: Point[] = [...deliveryApproach.slice(0, -1).reverse(), baseLandingPoint]

function selectRandomRoutePlan(random: () => number): void {
  let nextIndex = Math.floor(random() * routePlans.length)
  if (routePlans.length > 1 && nextIndex === activeRouteIndex) {
    nextIndex = (nextIndex + 1 + Math.floor(random() * (routePlans.length - 1))) % routePlans.length
  }
  activeRouteIndex = nextIndex
  const plan = routePlans[activeRouteIndex]
  activeRouteName = plan.name
  route = plan.route
  checkpoints = plan.checkpoints
  emergencyZone = plan.emergency
  deliveryPoint = plan.delivery
  deliveryApproach = plan.approach
  deliveryReturnRoute = [...deliveryApproach.slice(0, -1).reverse(), baseLandingPoint]
}

type Structure = { name: string; x: number; y: number; width: number; depth: number; height: number; color: string; kind: 'warehouse' | 'tower' | 'receiver' | 'house' }
const structures: Structure[] = [
  { name: 'ALMACEN 01', x: 27, y: 3, width: 18, depth: 16, height: 7, color: '#b8aa87', kind: 'warehouse' },
  { name: 'TORRE DE CONTROL', x: 49, y: 5, width: 12, depth: 12, height: 18, color: '#738a87', kind: 'tower' },
  { name: 'ALMACEN 02', x: 72, y: 4, width: 18, depth: 14, height: 8, color: '#a89476', kind: 'warehouse' },
  { name: 'CENTRO DE RECEPCION', x: 89, y: 8, width: 16, depth: 14, height: 9, color: '#82958d', kind: 'receiver' },
  { name: 'CASA SUR 01', x: 16, y: -18, width: 9, depth: 8, height: 3, color: '#c4b397', kind: 'house' },
  { name: 'CASA NORTE 01', x: 16, y: 23, width: 9, depth: 8, height: 3.3, color: '#b99f84', kind: 'house' },
  { name: 'CASA NORTE 02', x: 49, y: 23, width: 10, depth: 8, height: 3.5, color: '#c8b99a', kind: 'house' },
  { name: 'CASA NORTE 03', x: 70, y: 23, width: 9, depth: 9, height: 3.2, color: '#c9b596', kind: 'house' },
  { name: 'CASA ESTE 01', x: 109, y: 20, width: 10, depth: 9, height: 3.4, color: '#b9aa8e', kind: 'house' },
]
const DRONE_STRUCTURE_CLEARANCE = 0.8
const STRUCTURE_TOP_MARGIN = 0.9
type StructureHit = { structure: Structure; fraction: number }

const structureContainsPosition = (position: THREE.Vector3, margin = DRONE_STRUCTURE_CLEARANCE): Structure | null => {
  for (const structure of structures) {
    if (Math.abs(position.x - structure.x) <= structure.width / 2 + margin
      && Math.abs(position.z - structure.y) <= structure.depth / 2 + margin
      && position.y >= -margin
      && position.y <= structure.height + STRUCTURE_TOP_MARGIN) return structure
  }
  return null
}

// Interseccion rayo-AABB por eje: devuelve la primera estructura que corta el
// segmento dentro del margen de seguridad, no solo el punto final.
const structureHitAlongSegment = (start: THREE.Vector3, end: THREE.Vector3, margin = DRONE_STRUCTURE_CLEARANCE): StructureHit | null => {
  const direction = end.clone().sub(start)
  let nearest: StructureHit | null = null
  for (const structure of structures) {
    const axes = [
      [start.x, direction.x, structure.x - structure.width / 2 - margin, structure.x + structure.width / 2 + margin],
      [start.z, direction.z, structure.y - structure.depth / 2 - margin, structure.y + structure.depth / 2 + margin],
      [start.y, direction.y, -margin, structure.height + STRUCTURE_TOP_MARGIN],
    ]
    let entry = 0
    let exit = 1
    let intersects = true
    for (const [origin, delta, minimum, maximum] of axes) {
      if (Math.abs(delta) < 1e-9) {
        if (origin < minimum || origin > maximum) {
          intersects = false
          break
        }
        continue
      }
      const first = (minimum - origin) / delta
      const second = (maximum - origin) / delta
      entry = Math.max(entry, Math.min(first, second))
      exit = Math.min(exit, Math.max(first, second))
      if (entry > exit) {
        intersects = false
        break
      }
    }
    if (!intersects || exit < 0 || entry > 1) continue
    if (!nearest || entry < nearest.fraction) nearest = { structure, fraction: entry }
  }
  return nearest
}

const trafficRoute: Point[] = [
  { x: -20, y: -8, z: 0 },
  { x: 7, y: -8, z: 0 },
  { x: 40, y: -8, z: 0 },
  { x: 58, y: -8, z: 0 },
  { x: 101, y: -8, z: 0 },
  { x: 101, y: 14, z: 0 },
  { x: 101, y: 34, z: 0 },
  { x: 79, y: 34, z: 0 },
  { x: 58, y: 34, z: 0 },
  { x: 40, y: 34, z: 0 },
  { x: 40, y: 14, z: 0 },
  { x: 40, y: -8, z: 0 },
  { x: 7, y: -8, z: 0 },
  { x: -20, y: -8, z: 0 },
]
const trafficSignalNodeIndices = new Set([2, 3, 4, 5, 6, 8, 9, 10])
type TrafficCar = { group: THREE.Group; progress: number; speed: number; active: boolean; wait: number; direction: 1 | -1 }
type TrafficSignalHead = { group: THREE.Group; bulbs: THREE.Mesh[] }
type TrafficLight = { position: THREE.Vector3; axis: 'horizontal' | 'vertical'; horizontal: TrafficSignalHead; vertical: TrafficSignalHead }
const worldPosition = (point: Point) => new THREE.Vector3(point.x, point.z, point.y)
const pointFromValues = (args: RuntimeValue[]): Point => {
  const values = args.map((value) => {
    if (typeof value !== 'object') throw new Error('Las coordenadas de mover_a deben ser magnitudes en metros')
    if (value.unit !== 'm') throw new Error('Las coordenadas de mover_a deben usar metros (m)')
    return value.value
  })
  return { x: values[0], y: values[1], z: values[2] }
}
const quantity = (value: number, unit: string): Quantity => ({ value, unit })

export class FlightWorld {
  readonly scene = new THREE.Scene()
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 300)
  readonly renderer: THREE.WebGLRenderer
  readonly controls: OrbitControls
  readonly drone: THREE.Group
  readonly intruder: THREE.Group
  private readonly container: HTMLElement
  private readonly onUpdate: (snapshot: FlightSnapshot) => void
  private readonly faults = new Set<FaultName>()
  private readonly activeFaultRecords = new Map<FaultName, FaultRecord>()
  private faultHistory: FaultRecord[] = []
  private faultCountAlerted = false
  private scheduledFaults: ScheduledFault[] = []
  private linkActive = true
  private linkLostSince: number | null = null
  private linkHandledByDsl = false
  private linkContingencyRunning = false
  private linkContingencyTask: Promise<void> | null = null
  private routeWorld = route.map(worldPosition)
  private referenceLoopDistance = this.measureLoopDistance(this.routeWorld)
  private checkpointWorld = checkpoints.map(worldPosition)
  private emergencyWorld = worldPosition(emergencyZone)
  private readonly droneBody: THREE.Group
  private readonly intruderBody: THREE.Group
  private readonly mobileDroneVisual: THREE.Group
  private readonly birdVisual: THREE.Group
  private readonly craneVisual: THREE.Group
  private readonly craneArm: THREE.Group
  private readonly craneLoad: THREE.Group
  private readonly craneCable: THREE.Line
  private readonly staticObstacle = new StaticDroneObstacle()
  private readonly mobileObstacle: MobileDroneObstacle
  private readonly birdObstacle: BirdObstacle
  private readonly craneObstacle: CraneObstacle
  private readonly obstacles: Obstacle[]
  private proximityReadAt = -1
  private proximityReadValue = PROXIMITY_MAX_DISTANCE
  private readonly rotors: THREE.Mesh[] = []
  private readonly trafficCars: TrafficCar[] = []
  private readonly trafficLights: TrafficLight[] = []
  private readonly trafficWorldRoute = trafficRoute.map(worldPosition)
  private readonly trafficSegmentLengths: number[] = []
  private trafficRouteLength = 0
  private trafficClock = 0
  private speedMultiplier: 1 | 2 | 10 = 1
  private readonly routeVisuals = new THREE.Group()
  private baseRouteCreated = false
  private target: THREE.Vector3 | null = null
  private targetResolver: (() => void) | null = null
  private navigationGeneration = 0
  private resumeTarget: THREE.Vector3 | null = null
  private resumeMode: string | null = null
  private resumeTargetIsWaypoint = false
  private avoidingIntruder = false
  private evasionAttempts = 0
  private readonly evasionAttemptLimit = 4
  private evasionSucceeded = false
  private evasionTargetObstacle: Obstacle | null = null
  private evasionLegInterrupted = false
  private evasionHovered = false
  private evasionCheckAt = 0
  private selectedCheckpoint = 0
  private routeIndex = 1
  private routeTargetActive = false
  private routeTargetReached = false
  private loopComplete = false
  private completedLaps = 0
  private waypoint = 0
  private deliveryApproachIndex = 0
  private deliveryReturnIndex = 0
  private cargoPackage: THREE.Group | null = null
  private deliveredPackage: THREE.Group | null = null
  private deliveryMission = false
  private lastValidDistance = PROXIMITY_MAX_DISTANCE
  private readonly rng: Rng = createRng(1)
  private readonly environment = new Environment(this.rng)
  private seed = 1
  private simClock = 0
  private obstacleCloseReads = 0
  private adverseSince: number | null = null
  private battery = 100
  private cellVoltage = 4.2
  private temperature = 24
  private motorsArmed = false
  private airborne = false
  private payloadReleased = false
  private paused = false
  private operatorControl = false
  private modeBeforeControl = 'EN ESPERA'
  private operatorHeldTarget: THREE.Vector3 | null = null
  private operatorHeldResolver: (() => void) | null = null
  private missionClosedByOperator = false
  private sleepers: { wakeAt: number; resolve: () => void }[] = []
  private alertRecords: AlertRecord[] = []
  private batteryAlerted = false
  private flightDistance = 0
  private evasionAttemptsTotal = 0
  private evasionSuccessTotal = 0
  private envelopeViolations = 0
  private deliveryHatch: THREE.Group | null = null
  private hatchLeafLeft: THREE.Object3D | null = null
  private hatchLeafRight: THREE.Object3D | null = null
  private deliveryPerson: THREE.Group | null = null
  private deliveryPersonArms: THREE.Object3D[] = []
  private deliveryAnimationStart: number | null = null
  private deliveryAnimationPackageShot = false
  private follow = false
  private followMode: 'smooth' | 'close' = 'smooth'
  private lastFollowPosition: THREE.Vector3 | null = null
  private running = true
  private currentMode = 'EN ESPERA'
  private lastFramePosition = new THREE.Vector3()
  private structureWarnAt = Number.NEGATIVE_INFINITY
  private lastFrameAt = performance.now()
  private speed = 0
  private lastSnapshotAt = 0
  private propellerAngle = 0

  constructor(container: HTMLElement, onUpdate: (snapshot: FlightSnapshot) => void) {
    this.container = container
    this.onUpdate = onUpdate
    // Modo laboratorio para sondeos de bajo consumo: ?render=off simula sin redibujar.
    this.renderEnabled = new URLSearchParams(window.location.search).get('render') !== 'off'
    this.scene.background = new THREE.Color('#a9c5c6')
    this.scene.fog = new THREE.Fog('#a9c5c6', 75, 190)
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.setSize(container.clientWidth, container.clientHeight)
    this.renderer.domElement.className = 'flight-canvas'
    this.renderer.domElement.setAttribute('aria-label', 'Vista tridimensional de la mision')
    container.append(this.renderer.domElement)

    this.camera.position.set(72, 88, 84)
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.06
    this.controls.maxPolarAngle = Math.PI * 0.49
    this.controls.minDistance = 12
    this.controls.maxDistance = 145
    this.controls.target.set(50, 5, 0)

    this.scene.add(new THREE.HemisphereLight('#f4fbf7', '#69786c', 2.3))
    const sun = new THREE.DirectionalLight('#fff0d3', 3.1)
    sun.position.set(-25, 45, 28)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -70
    sun.shadow.camera.right = 70
    sun.shadow.camera.top = 70
    sun.shadow.camera.bottom = -70
    this.scene.add(sun)
    this.createTerrain()
    this.createRoute()
    this.createTraffic()
    this.drone = this.createDrone('#e2a04b')
    this.drone.position.copy(worldPosition(baseLandingPoint))
    this.intruder = this.createDrone('#e85f56', 0.78)
    this.intruder.visible = false
    this.mobileDroneVisual = this.createOctocopter('#e05a4f')
    this.mobileDroneVisual.visible = false
    this.birdVisual = this.createBird()
    this.birdVisual.visible = false
    const crane = this.createCrane()
    this.craneVisual = crane.group
    this.craneArm = crane.arm
    this.craneLoad = crane.load
    this.craneCable = crane.cable
    this.droneBody = this.drone
    this.intruderBody = this.intruder
    this.scene.add(this.droneBody, this.intruderBody, this.mobileDroneVisual, this.birdVisual, this.craneVisual)
    this.mobileObstacle = new MobileDroneObstacle()
    this.birdObstacle = new BirdObstacle(this.rng, () => this.drone.position)
    this.craneObstacle = new CraneObstacle(this.rng)
    this.obstacles = [this.staticObstacle, this.mobileObstacle, this.birdObstacle, this.craneObstacle]
    this.syncObstacleVisuals()
    this.createDeliveryHatch()

    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(container)
    this.animate()
    this.onUpdate(this.snapshot())
  }

  private readonly resizeObserver: ResizeObserver
  private readonly renderEnabled: boolean

  private createTerrain(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 220),
      new THREE.MeshStandardMaterial({ color: '#829584', roughness: 1 }),
    )
    ground.rotation.x = -Math.PI / 2
    ground.position.y = -0.15
    ground.receiveShadow = true
    this.scene.add(ground)
    this.createStreetNetwork()
    this.createAltitudeLimit()

    const grid = new THREE.GridHelper(240, 48, '#d7dfcd', '#a8b7a4')
    grid.position.y = -0.1
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material]
    for (const material of gridMaterials) {
      material.transparent = true
      material.opacity = 0.36
    }
    this.scene.add(grid)
    this.createStructures()

    for (const [x, z, scale] of [[-28, -26, 1.15], [112, -30, 1.4], [111, 38, 1.1], [-26, 38, 1.5], [5, 48, 0.8]]) {
      const tree = new THREE.Group()
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 3.5 * scale, 7), new THREE.MeshStandardMaterial({ color: '#695e48' }))
      trunk.position.y = 1.75 * scale
      const crown = new THREE.Mesh(new THREE.ConeGeometry(2.2 * scale, 5 * scale, 7), new THREE.MeshStandardMaterial({ color: '#526b58', roughness: 1 }))
      crown.position.y = 5 * scale
      crown.castShadow = true
      tree.add(trunk, crown)
      tree.position.set(x, 0, z)
      this.scene.add(tree)
    }
  }

  private createStreetNetwork(): void {
    const roadMaterial = new THREE.MeshStandardMaterial({ color: '#58615e', roughness: 0.98 })
    const laneMaterial = new THREE.MeshStandardMaterial({ color: '#e5d6a5', roughness: 0.9 })
    const roadX = [-29, -8, 14, 34]
    const roadZ = [7, 40, 58, 79, 101]
    for (const z of roadX) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(150, 0.08, 3.6), roadMaterial)
      road.position.set(45, -0.06, z)
      road.receiveShadow = true
      this.scene.add(road)
      for (let x = -18; x < 120; x += 8) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.02, 0.1), laneMaterial)
        dash.position.set(x, -0.008, z)
        this.scene.add(dash)
      }
    }
    for (const x of roadZ) {
      const road = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.08, 76), roadMaterial)
      road.position.set(x, -0.06, 3)
      road.receiveShadow = true
      this.scene.add(road)
      for (let z = -32; z < 40; z += 8) {
        const dash = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.02, 4), laneMaterial)
        dash.position.set(x, -0.008, z)
        this.scene.add(dash)
      }
    }
    const curbMaterial = new THREE.MeshStandardMaterial({ color: '#aeb6a7', roughness: 0.98 })
    for (const z of [-8, 14]) {
      for (const side of [-1, 1]) {
        const curb = new THREE.Mesh(new THREE.BoxGeometry(150, 0.12, 0.22), curbMaterial)
        curb.position.set(45, 0.005, z + side * 2.05)
        this.scene.add(curb)
      }
    }
  }

  private createTraffic(): void {
    this.trafficSegmentLengths.length = 0
    this.trafficRouteLength = 0
    for (let index = 0; index < this.trafficWorldRoute.length - 1; index += 1) {
      const current = this.trafficWorldRoute[index]
      const next = this.trafficWorldRoute[index + 1]
      const length = current.distanceTo(next)
      this.trafficSegmentLengths.push(length)
      this.trafficRouteLength += length
    }

    this.trafficWorldRoute.forEach((position, index) => {
      const previous = this.trafficWorldRoute[Math.max(0, index - 1)]
      const next = this.trafficWorldRoute[Math.min(this.trafficWorldRoute.length - 1, index + 1)]
      const axis = Math.abs(next.x - previous.x) >= Math.abs(next.z - previous.z) ? 'horizontal' : 'vertical'
      if (trafficSignalNodeIndices.has(index)) {
        const horizontal = this.createTrafficSignalHead(new THREE.Vector3(position.x, 0, position.z - 2.7))
        const vertical = this.createTrafficSignalHead(new THREE.Vector3(position.x + 2.7, 0, position.z))
        horizontal.group.rotation.y = Math.PI / 2
        this.trafficLights.push({ position, axis, horizontal, vertical })
        this.scene.add(horizontal.group, vertical.group)
      }
    })

    const colors = ['#657d73', '#71837b', '#92816d', '#a16e58', '#70807a', '#9c8b73', '#60796f', '#84745f']
    for (let index = 0; index < 8; index += 1) {
      const group = this.createTrafficCar(colors[index])
      const direction: 1 | -1 = index < 4 ? 1 : -1
      const laneIndex = index % 4
      const car: TrafficCar = {
        group,
        progress: this.trafficRouteLength * (laneIndex + 0.5) / 4,
        speed: 0,
        active: true,
        wait: index * 1.5,
        direction,
      }
      this.trafficCars.push(car)
      this.scene.add(group)
      const pose = this.trafficPose(car.progress, car.direction)
      group.position.copy(pose.position)
      group.rotation.y = Math.atan2(pose.direction.x, pose.direction.z)
    }
    this.updateTrafficLights()
  }

  private createTrafficSignalHead(position: THREE.Vector3): TrafficSignalHead {
    const group = new THREE.Group()
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 2.5, 8), new THREE.MeshStandardMaterial({ color: '#47534f', roughness: 0.82 }))
    pole.position.y = 1.25
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.34, 1.05, 0.34), new THREE.MeshStandardMaterial({ color: '#293532', roughness: 0.68 }))
    housing.position.y = 2.55
    group.add(pole, housing)
    const bulbs: THREE.Mesh[] = []
    const litColors = ['#e35e50', '#e3b65e', '#67b889']
    for (let index = 0; index < 3; index += 1) {
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), new THREE.MeshBasicMaterial({ color: '#343b38' }))
      bulb.position.set(0, 2.88 - index * 0.33, 0.19)
      ;(bulb.material as THREE.MeshBasicMaterial).userData.litColor = litColors[index]
      bulbs.push(bulb)
      group.add(bulb)
    }
    group.position.copy(position)
    return { group, bulbs }
  }

  private createTrafficCar(color: string): THREE.Group {
    const car = new THREE.Group()
    const bodyMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.72, metalness: 0.08 })
    const glassMaterial = new THREE.MeshStandardMaterial({ color: '#9ab3ad', roughness: 0.34, metalness: 0.12 })
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.48, 1.65), bodyMaterial)
    chassis.position.y = 0.48
    chassis.castShadow = true
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.38, 0.86), glassMaterial)
    cabin.position.set(0, 0.88, -0.08)
    cabin.castShadow = true
    car.add(chassis, cabin)
    const wheelMaterial = new THREE.MeshStandardMaterial({ color: '#303735', roughness: 0.96 })
    for (const x of [-0.48, 0.48]) {
      for (const z of [-0.52, 0.52]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 0.12, 10), wheelMaterial)
        wheel.rotation.z = Math.PI / 2
        wheel.position.set(x, 0.26, z)
        car.add(wheel)
      }
    }
    const headlightMaterial = new THREE.MeshBasicMaterial({ color: '#f0dfab' })
    const tailLightMaterial = new THREE.MeshBasicMaterial({ color: '#bd5d50' })
    for (const x of [-0.26, 0.26]) {
      const headlight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), headlightMaterial)
      headlight.position.set(x, 0.52, 0.84)
      const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), tailLightMaterial)
      tailLight.position.set(x, 0.52, -0.84)
      car.add(headlight, tailLight)
    }
    return car
  }

  private trafficPose(progress: number, travelDirection: 1 | -1 = 1): { position: THREE.Vector3; direction: THREE.Vector3 } {
    let remaining = travelDirection === 1
      ? THREE.MathUtils.clamp(progress, 0, this.trafficRouteLength)
      : this.trafficRouteLength - THREE.MathUtils.clamp(progress, 0, this.trafficRouteLength)
    for (let index = 0; index < this.trafficSegmentLengths.length; index += 1) {
      const segmentLength = this.trafficSegmentLengths[index]
      if (remaining <= segmentLength || index === this.trafficSegmentLengths.length - 1) {
        const start = this.trafficWorldRoute[index]
        const end = this.trafficWorldRoute[index + 1]
        const fraction = segmentLength > 0 ? Math.min(1, remaining / segmentLength) : 0
        const direction = end.clone().sub(start).setY(0).normalize().multiplyScalar(travelDirection)
        const position = start.clone().lerp(end, fraction).setY(0.48)
        const rightLane = new THREE.Vector3(direction.z, 0, -direction.x)
        position.addScaledVector(rightLane, 0.9)
        return { position, direction }
      }
      remaining -= segmentLength
    }
    return { position: new THREE.Vector3(), direction: new THREE.Vector3(1, 0, 0) }
  }

  private updateTrafficLights(): void {
    const phase = this.trafficClock % 24
    const horizontalGreen = phase < 10
    const horizontalAmber = phase >= 10 && phase < 12
    const verticalGreen = phase >= 12 && phase < 22
    const verticalAmber = phase >= 22
    const setHead = (head: TrafficSignalHead, state: 'red' | 'amber' | 'green') => {
      const activeIndex = state === 'red' ? 0 : state === 'amber' ? 1 : 2
      head.bulbs.forEach((bulb, index) => {
        const material = bulb.material as THREE.MeshBasicMaterial
        material.color.set(index === activeIndex ? material.userData.litColor as string : '#343b38')
      })
    }
    for (const light of this.trafficLights) {
      setHead(light.horizontal, horizontalGreen ? 'green' : horizontalAmber ? 'amber' : 'red')
      setHead(light.vertical, verticalGreen ? 'green' : verticalAmber ? 'amber' : 'red')
    }
  }

  private updateTrafficVehicles(delta: number): void {
    if (delta <= 0 || this.trafficRouteLength <= 0) return
    this.trafficClock += delta
    this.updateTrafficLights()
    for (let index = 0; index < this.trafficCars.length; index += 1) {
      const car = this.trafficCars[index]
      if (!car.active) {
        car.wait -= delta
        if (car.wait <= 0) {
          car.active = true
          car.progress = 0
          car.wait = 0
          car.group.visible = true
        } else {
          car.group.visible = false
          continue
        }
      }
      if (car.progress >= this.trafficRouteLength) {
        car.active = false
        car.wait = 6 + index * 0.8
        car.group.visible = false
        continue
      }

      const pose = this.trafficPose(car.progress, car.direction)
      const rightLane = new THREE.Vector3(pose.direction.z, 0, -pose.direction.x)
      let gap = Number.POSITIVE_INFINITY
      for (const other of this.trafficCars) {
        if (other === car || !other.active) continue
        const otherPose = this.trafficPose(other.progress, other.direction)
        const separation = otherPose.position.clone().sub(pose.position)
        const forwardGap = separation.dot(pose.direction)
        const lateralGap = Math.abs(separation.dot(rightLane))
        if (forwardGap > 0 && lateralGap < 1.25) gap = Math.min(gap, forwardGap)
      }
      let speed = 3.6
      if (gap < 7) speed = Math.min(speed, Math.max(0, gap - 4.2) * 1.2)

      const movementAxis = Math.abs(pose.direction.x) >= Math.abs(pose.direction.z) ? 'horizontal' : 'vertical'
      let nextSignal: TrafficLight | null = null
      let nextSignalDistance = Number.POSITIVE_INFINITY
      for (const light of this.trafficLights) {
        const distance = Math.hypot(pose.position.x - light.position.x, pose.position.z - light.position.z)
        if (distance > 0.35 && distance < 5 && distance < nextSignalDistance) {
          nextSignal = light
          nextSignalDistance = distance
        }
      }
      if (nextSignal && nextSignal.axis === movementAxis && nextSignalDistance < 4.2) {
        const phase = this.trafficClock % 24
        const green = nextSignal.axis === 'horizontal' ? phase < 10 : phase >= 12 && phase < 22
        const amber = nextSignal.axis === 'horizontal' ? phase >= 10 && phase < 12 : phase >= 22
        if (!green && !amber) speed = Math.min(speed, Math.max(0, nextSignalDistance - 2.3) * 1.8)
      }
      car.speed = speed
      car.progress += speed * delta
      const nextPose = this.trafficPose(car.progress, car.direction)
      car.group.position.copy(nextPose.position)
      const targetAngle = Math.atan2(nextPose.direction.x, nextPose.direction.z)
      let angleDelta = targetAngle - car.group.rotation.y
      angleDelta = Math.atan2(Math.sin(angleDelta), Math.cos(angleDelta))
      car.group.rotation.y += angleDelta * Math.min(1, delta * 8)
    }
  }

  private createAltitudeLimit(): void {
    const corners = [
      new THREE.Vector3(-3, MAX_OPERATIONAL_ALTITUDE, -31),
      new THREE.Vector3(120, MAX_OPERATIONAL_ALTITUDE, -31),
      new THREE.Vector3(120, MAX_OPERATIONAL_ALTITUDE, 37),
      new THREE.Vector3(-3, MAX_OPERATIONAL_ALTITUDE, 37),
    ]
    const boundary = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(corners),
      new THREE.LineDashedMaterial({ color: '#dc9960', dashSize: 1.8, gapSize: 1.2, transparent: true, opacity: 0.82 }),
    )
    boundary.computeLineDistances()
    this.scene.add(boundary)
    const limitLabel = this.createLabel(`TECHO OPERATIVO ${MAX_OPERATIONAL_ALTITUDE} m`, '#7a4937', '#fff0d6', 13)
    limitLabel.scale.set(14, 2.4, 1)
    limitLabel.position.set(2, MAX_OPERATIONAL_ALTITUDE, -30)
    this.scene.add(limitLabel)
  }

  private createLabel(text: string, background: string, foreground: string, fontSize = 12): THREE.Sprite {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No se pudo crear la etiqueta del escenario')
    canvas.width = 512
    canvas.height = 96
    context.fillStyle = background
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.strokeStyle = foreground
    context.lineWidth = 3
    context.strokeRect(2, 2, canvas.width - 4, canvas.height - 4)
    context.fillStyle = foreground
    context.font = `600 ${fontSize * 4}px Manrope, sans-serif`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText(text, canvas.width / 2, canvas.height / 2, canvas.width - 28)
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }))
    sprite.scale.set(8.5, 1.6, 1)
    return sprite
  }

  private createStructures(): void {
    for (const structure of structures) {
      const building = new THREE.Group()
      const x = structure.x
      const z = structure.y
      const shellMaterial = new THREE.MeshStandardMaterial({ color: structure.color, roughness: 0.86 })
      const trimMaterial = new THREE.MeshStandardMaterial({ color: '#596963', roughness: 0.76 })
      const roofMaterial = new THREE.MeshStandardMaterial({ color: structure.kind === 'receiver' ? '#536c67' : '#69746a', roughness: 0.82 })
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(structure.width + 0.8, 0.45, structure.depth + 0.8), new THREE.MeshStandardMaterial({ color: '#6f776b', roughness: 1 }))
      plinth.position.set(x, 0.22, z)
      plinth.receiveShadow = true
      const shell = new THREE.Mesh(new THREE.BoxGeometry(structure.width, structure.height, structure.depth), shellMaterial)
      shell.position.set(x, structure.height / 2 + 0.45, z)
      shell.castShadow = true
      shell.receiveShadow = true
      const roofGeometry = structure.kind === 'house'
        ? new THREE.ConeGeometry(Math.max(structure.width, structure.depth) * 0.72, 1.1, 4)
        : new THREE.BoxGeometry(structure.width + 0.7, 0.42, structure.depth + 0.7)
      const roof = new THREE.Mesh(roofGeometry, roofMaterial)
      roof.position.set(x, structure.kind === 'receiver' ? 9.29 : structure.height + (structure.kind === 'house' ? 0.85 : 0.68), z)
      if (structure.kind === 'house') roof.rotation.y = Math.PI / 4
      roof.castShadow = true
      building.add(plinth, shell, roof)

      const frontZ = z - structure.depth / 2 - 0.08
      const windowMaterial = new THREE.MeshStandardMaterial({ color: '#a9c5c2', emissive: '#314b4a', emissiveIntensity: 0.18, metalness: 0.2, roughness: 0.38 })
      const windowFrame = new THREE.MeshStandardMaterial({ color: '#485b56', roughness: 0.8 })
      const windowCount = structure.kind === 'tower' ? 3 : structure.kind === 'house' ? 2 : 4
      const windowWidth = structure.kind === 'tower' ? 1.35 : structure.kind === 'house' ? 1.1 : 1.55
      const windowHeight = structure.kind === 'tower' ? 1.2 : structure.kind === 'house' ? 0.82 : 1.05
      const windowRows = structure.kind === 'tower' ? Math.max(3, Math.floor(structure.height / 3.2)) : structure.kind === 'house' ? 1 : 2
      for (let row = 0; row < windowRows; row += 1) {
        const height = structure.kind === 'tower' ? 2.2 + row * 3.1 : structure.kind === 'house' ? 1.85 : 2.1 + row * 2.25
        for (let column = 0; column < windowCount; column += 1) {
          const offset = (column - (windowCount - 1) / 2) * (structure.width / (windowCount + 0.5))
          const frame = new THREE.Mesh(new THREE.BoxGeometry(windowWidth + 0.18, windowHeight + 0.18, 0.12), windowFrame)
          frame.position.set(x + offset, height, frontZ)
          const pane = new THREE.Mesh(new THREE.BoxGeometry(windowWidth, windowHeight, 0.14), windowMaterial)
          pane.position.set(x + offset, height, frontZ - 0.08)
          building.add(frame, pane)
        }
      }

      const doorWidth = structure.kind === 'receiver' ? 4.5 : structure.kind === 'warehouse' ? 4 : 2.2
      const doorHeight = structure.kind === 'tower' ? 3 : structure.kind === 'house' ? 2.2 : 3.8
      const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(doorWidth + 0.45, doorHeight + 0.32, 0.22), trimMaterial)
      doorFrame.position.set(x, doorHeight / 2 + 0.5, frontZ - 0.11)
      const door = new THREE.Mesh(new THREE.BoxGeometry(doorWidth, doorHeight, 0.2), new THREE.MeshStandardMaterial({ color: structure.kind === 'receiver' ? '#d9a85d' : '#4b5c55', roughness: 0.75 }))
      door.position.set(x, doorHeight / 2 + 0.5, frontZ - 0.25)
      building.add(doorFrame, door)
      if (structure.kind !== 'tower') {
        for (let stripe = 0; stripe < 5; stripe += 1) {
          const slat = new THREE.Mesh(new THREE.BoxGeometry(doorWidth - 0.18, 0.035, 0.04), new THREE.MeshStandardMaterial({ color: '#bec5b5', roughness: 0.82 }))
          slat.position.set(x, 0.9 + stripe * 0.55, frontZ - 0.37)
          building.add(slat)
        }
      }

      for (const ventOffset of [-structure.width * 0.29, structure.width * 0.29]) {
        const vent = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.9), trimMaterial)
        vent.position.set(x + ventOffset, structure.height + 1.2, z + structure.depth * 0.2)
        vent.castShadow = true
        building.add(vent)
      }
      const sign = new THREE.Mesh(new THREE.BoxGeometry(Math.min(structure.width - 1, 9), 0.85, 0.18), new THREE.MeshStandardMaterial({ color: structure.kind === 'receiver' ? '#d4a654' : '#52645b', roughness: 0.7 }))
      sign.position.set(x, structure.height - 0.85, frontZ - 0.15)
      building.add(sign)
      if (structure.kind === 'tower') {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 5, 8), new THREE.MeshStandardMaterial({ color: '#d8b15f', metalness: 0.35 }))
        mast.position.set(x, structure.height + 3.1, z)
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), new THREE.MeshStandardMaterial({ color: '#df6a56', emissive: '#7d281f', emissiveIntensity: 0.6 }))
        beacon.position.set(x, structure.height + 5.7, z)
        building.add(mast, beacon)
      }
      const buildingLabel = this.createLabel(structure.name, '#314b43', '#e7dfc8', 13)
      buildingLabel.scale.set(Math.min(16, Math.max(10, structure.width * 0.82)), 2.8, 1)
      buildingLabel.position.set(x, structure.height + (structure.kind === 'house' ? 1.8 : 2.55), frontZ - 0.6)
      building.add(buildingLabel)
      this.scene.add(building)
    }
  }

  private createRoute(): void {
    this.scene.add(this.routeVisuals)
    const points = this.routeWorld.map((point) => point.clone().add(new THREE.Vector3(0, 0.04, 0)))
    const routeCurve = new THREE.CatmullRomCurve3(points, false, 'centripetal', 0.25)
    const path = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(routeCurve.getPoints(240)),
      new THREE.LineBasicMaterial({ color: '#e9b65e', transparent: true, opacity: 0.95 }),
    )
    this.routeVisuals.add(path)

    const deliveryPoints = deliveryApproach.map((point) => worldPosition(point).add(new THREE.Vector3(0, 0.08, 0)))
    const deliveryCurve = new THREE.CatmullRomCurve3(deliveryPoints, false, 'centripetal', 0.28)
    const deliveryPath = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(deliveryCurve.getPoints(160)),
      new THREE.LineDashedMaterial({ color: '#58a99a', dashSize: 1.1, gapSize: 0.55, transparent: true, opacity: 0.9 }),
    )
    deliveryPath.computeLineDistances()
    this.routeVisuals.add(deliveryPath)

    const groundTrack = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(this.routeWorld.map((point) => new THREE.Vector3(point.x, 0.04, point.z))),
      new THREE.LineDashedMaterial({ color: '#edf2d8', dashSize: 0.7, gapSize: 0.55, transparent: true, opacity: 0.56 }),
    )
    groundTrack.computeLineDistances()
    this.routeVisuals.add(groundTrack)

    if (!this.baseRouteCreated) {
      const basePad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.4, 4.4, 0.3, 48),
      new THREE.MeshStandardMaterial({ color: '#33443f', roughness: 0.82 }),
      )
      basePad.position.set(0, 0.05, 0)
      basePad.receiveShadow = true
      basePad.castShadow = true
      this.scene.add(basePad)
      const helipadRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.11, 8, 48),
      new THREE.MeshStandardMaterial({ color: '#e8d9af', emissive: '#6f674e', emissiveIntensity: 0.2 }),
      )
      helipadRing.rotation.x = Math.PI / 2
      helipadRing.position.set(0, 0.25, 0)
      this.scene.add(helipadRing)
      const hMark = new THREE.Group()
      const markMaterial = new THREE.MeshStandardMaterial({ color: '#e8d9af' })
      const markOne = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 1.6), markMaterial)
      markOne.position.x = -0.75
      const markTwo = markOne.clone()
      markTwo.position.x = 0.75
      const cross = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 0.28), markMaterial)
      hMark.add(markOne, markTwo, cross)
      hMark.position.set(0, 0.3, 0)
      this.scene.add(hMark)
      this.baseRouteCreated = true
    }

    route.slice(1).forEach((point) => {
      const p = worldPosition(point)
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.82, 0.075, 8, 28),
        new THREE.MeshStandardMaterial({ color: '#f1d389', emissive: '#725333', emissiveIntensity: 0.18 }),
      )
      ring.rotation.x = Math.PI / 2
      ring.position.copy(p)
      const node = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 8), new THREE.MeshStandardMaterial({ color: '#f2d794', emissive: '#80653a', emissiveIntensity: 0.28 }))
      node.position.copy(p)
      const groundPoint = new THREE.Vector3(p.x, 0.12, p.z)
      const tether = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([groundPoint, p]),
        new THREE.LineDashedMaterial({ color: '#f4ecd3', dashSize: 0.55, gapSize: 0.36, transparent: true, opacity: 0.72 }),
      )
      tether.computeLineDistances()
      const groundPin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.18, 12), new THREE.MeshStandardMaterial({ color: '#dca95e' }))
      groundPin.position.copy(groundPoint)
      this.routeVisuals.add(ring, node, tether, groundPin)
    })

    deliveryApproach.slice(6).forEach((point) => {
      const aerial = worldPosition(point)
      const groundPoint = new THREE.Vector3(aerial.x, 0.14, aerial.z)
      const node = new THREE.Mesh(new THREE.OctahedronGeometry(0.36, 0), new THREE.MeshStandardMaterial({ color: '#78c6b3', emissive: '#285e54', emissiveIntensity: 0.28 }))
      node.position.copy(aerial)
      const tether = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([groundPoint, aerial]),
        new THREE.LineDashedMaterial({ color: '#b8e4d7', dashSize: 0.48, gapSize: 0.35, transparent: true, opacity: 0.8 }),
      )
      tether.computeLineDistances()
      const groundNode = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.43, 20), new THREE.MeshBasicMaterial({ color: '#73c7b1', side: THREE.DoubleSide }))
      groundNode.rotation.x = -Math.PI / 2
      groundNode.position.copy(groundPoint)
      this.routeVisuals.add(node, tether, groundNode)
    })

    for (const [index, point] of this.checkpointWorld.entries()) {
      const marker = new THREE.Mesh(
        new THREE.CylinderGeometry(0.9, 0.9, 0.18, 24),
        new THREE.MeshStandardMaterial({ color: '#6ea7a0', emissive: '#244c48', emissiveIntensity: 0.18 }),
      )
      marker.position.set(point.x, 0.08, point.z)
      marker.receiveShadow = true
      this.routeVisuals.add(marker)
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.075, 8, 32), new THREE.MeshBasicMaterial({ color: '#a8dbca' }))
      ring.rotation.x = Math.PI / 2
      ring.position.set(point.x, 0.18, point.z)
      this.routeVisuals.add(ring)
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 2.3, 8), new THREE.MeshStandardMaterial({ color: '#d9e8d2' }))
      post.position.set(point.x, 1.3, point.z)
      const flag = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.45, 0.05), new THREE.MeshStandardMaterial({ color: index === 0 ? '#6cb4a7' : '#e3b759' }))
      flag.position.set(point.x + 0.35, 2.05, point.z)
      this.routeVisuals.add(post, flag)
    }

    const delivery = worldPosition(deliveryPoint)
    const deliveryPad = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 4.5, 0.24, 40),
      new THREE.MeshStandardMaterial({ color: '#536d65', roughness: 0.85 }),
    )
    deliveryPad.position.set(delivery.x, 9.38, delivery.z)
    deliveryPad.receiveShadow = true
    deliveryPad.castShadow = true
    const deliveryRing = new THREE.Mesh(new THREE.TorusGeometry(3.35, 0.14, 8, 48), new THREE.MeshStandardMaterial({ color: '#e3b65e', emissive: '#6f582d', emissiveIntensity: 0.26 }))
    deliveryRing.rotation.x = Math.PI / 2
    deliveryRing.position.set(delivery.x, 9.68, delivery.z)
    const deliveryCross = new THREE.Group()
    const crossMaterial = new THREE.MeshStandardMaterial({ color: '#e6ead7' })
    const crossA = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 2.4), crossMaterial)
    crossA.position.x = -0.75
    const crossB = crossA.clone()
    crossB.position.x = 0.75
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.08, 0.3), crossMaterial)
    deliveryCross.add(crossA, crossB, crossBar)
    deliveryCross.position.set(delivery.x, 9.72, delivery.z)
    const apron = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 4), new THREE.MeshStandardMaterial({ color: '#aeb8a4', roughness: 0.95 }))
    apron.position.set(delivery.x, 9.58, delivery.z + 4.5)
    this.routeVisuals.add(deliveryPad, deliveryRing, deliveryCross, apron)
    const deliveryLabel = this.createLabel('PLATAFORMA DE ENTREGA', '#28483f', '#f4e3b7', 14)
    deliveryLabel.scale.set(16, 2.8, 1)
    deliveryLabel.position.set(delivery.x, 12.2, delivery.z - 1.2)
    this.routeVisuals.add(deliveryLabel)
    this.placeDeliveryHatch()

    const emergencyMarker = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 0.12, 32),
      new THREE.MeshStandardMaterial({ color: '#bd6c54', emissive: '#6c3226', emissiveIntensity: 0.24 }),
    )
    emergencyMarker.position.set(this.emergencyWorld.x, 0.07, this.emergencyWorld.z)
    const emergencyRing = new THREE.Mesh(new THREE.TorusGeometry(2, 0.08, 8, 32), new THREE.MeshBasicMaterial({ color: '#ecaa79' }))
    emergencyRing.rotation.x = Math.PI / 2
    emergencyRing.position.set(this.emergencyWorld.x, 0.16, this.emergencyWorld.z)
    this.routeVisuals.add(emergencyMarker, emergencyRing)
  }

  private clearRouteVisuals(): void {
    this.routeVisuals.traverse((object) => {
      const renderable = object as THREE.Mesh | THREE.Line | THREE.Sprite
      if ('geometry' in renderable) renderable.geometry.dispose()
      if ('material' in renderable) {
        const materials = Array.isArray(renderable.material) ? renderable.material : [renderable.material]
        for (const material of materials) {
          const texturedMaterial = material as THREE.Material & { map?: THREE.Texture }
          texturedMaterial.map?.dispose()
          material.dispose()
        }
      }
    })
    this.routeVisuals.clear()
  }

  private createDrone(color: string, scale = 1): THREE.Group {
    const group = new THREE.Group()
    group.scale.setScalar(scale)
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.32, 0.9), new THREE.MeshStandardMaterial({ color, metalness: 0.12, roughness: 0.42 }))
    body.castShadow = true
    group.add(body)
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.55, 16), new THREE.MeshStandardMaterial({ color: '#f4e3bd' }))
    nose.rotation.x = -Math.PI / 2
    nose.position.set(0, -0.02, -0.62)
    group.add(nose)

    const armMaterial = new THREE.MeshStandardMaterial({ color: '#303a36', metalness: 0.3, roughness: 0.5 })
    const rotorMaterial = new THREE.MeshStandardMaterial({ color: '#26332f', metalness: 0.2, roughness: 0.45 })
    const rotorPositions = [[-1.6, 0, -1.25], [1.6, 0, -1.25], [-1.6, 0, 1.25], [1.6, 0, 1.25]]
    for (const [x, y, z] of rotorPositions) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(2, 0.12, 0.15), armMaterial)
      arm.position.set(x / 2, y, z / 2)
      arm.rotation.y = Math.atan2(z, x)
      group.add(arm)
      const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.22, 12), rotorMaterial)
      motor.position.set(x, 0.1, z)
      group.add(motor)
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.035, 0.14), new THREE.MeshStandardMaterial({ color: '#f1d49b', transparent: true, opacity: 0.75 }))
      rotor.position.set(x, 0.25, z)
      rotor.castShadow = true
      group.add(rotor)
      if (scale === 1) this.rotors.push(rotor)
    }
    if (scale === 1) {
      const sensorRange = new THREE.Mesh(
        new THREE.SphereGeometry(6.5, 24, 16),
        new THREE.MeshBasicMaterial({ color: '#78c6b3', transparent: true, opacity: 0.08, depthWrite: false, side: THREE.BackSide }),
      )
      sensorRange.name = 'proximity-sensor-range'
      sensorRange.renderOrder = 1
      group.add(sensorRange)
      this.cargoPackage = this.createPackage()
      this.cargoPackage.position.set(0, -0.37, 0)
      this.cargoPackage.visible = this.deliveryMission
      group.add(this.cargoPackage)
    }
    return group
  }

  private createOctocopter(color: string): THREE.Group {
    const group = new THREE.Group()
    group.scale.setScalar(0.62)
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.26, 0.8), new THREE.MeshStandardMaterial({ color, metalness: 0.16, roughness: 0.4 }))
    body.castShadow = true
    group.add(body)
    const armMaterial = new THREE.MeshStandardMaterial({ color: '#2f3834', metalness: 0.3, roughness: 0.5 })
    const rotorMaterial = new THREE.MeshStandardMaterial({ color: '#f1d49b', transparent: true, opacity: 0.72 })
    for (let index = 0; index < 8; index += 1) {
      const angle = index * Math.PI / 4
      const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle))
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.055, 0.09), armMaterial)
      arm.position.copy(direction.clone().multiplyScalar(0.75))
      arm.rotation.y = angle - Math.PI / 2
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.03, 0.1), rotorMaterial)
      rotor.position.copy(direction.clone().multiplyScalar(1.42)).setY(0.13)
      rotor.rotation.y = angle + Math.PI / 2
      rotor.castShadow = true
      group.add(arm, rotor)
    }
    return group
  }

  private createBird(): THREE.Group {
    const group = new THREE.Group()
    const feather = new THREE.MeshStandardMaterial({ color: '#4c5650', roughness: 0.85 })
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 10), feather)
    body.scale.set(1, 0.85, 1.5)
    body.castShadow = true
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), feather)
    head.position.set(0, 0.08, 0.32)
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), new THREE.MeshStandardMaterial({ color: '#c9a05b' }))
    beak.rotation.x = Math.PI / 2
    beak.position.set(0, 0.07, 0.48)
    const wingMaterial = new THREE.MeshStandardMaterial({ color: '#5d6861', roughness: 0.9, side: THREE.DoubleSide })
    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.025, 0.28), wingMaterial)
      wing.position.set(side * 0.3, 0.02, -0.02)
      wing.rotation.z = side * 0.22
      wing.castShadow = true
      group.add(wing)
    }
    group.add(body, head, beak)
    return group
  }

  private createCrane(): { group: THREE.Group; arm: THREE.Group; load: THREE.Group; cable: THREE.Line } {
    const group = new THREE.Group()
    group.position.set(CRANE_PIVOT.x, 0, CRANE_PIVOT.y)
    const steel = new THREE.MeshStandardMaterial({ color: '#c9a04f', roughness: 0.6, metalness: 0.28 })
    const darkSteel = new THREE.MeshStandardMaterial({ color: '#55605a', roughness: 0.7, metalness: 0.2 })
    const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.6, 4.6), new THREE.MeshStandardMaterial({ color: '#7c8579', roughness: 0.95 }))
    base.position.y = 0.3
    base.castShadow = true
    base.receiveShadow = true
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.75, CRANE_MAST_HEIGHT, 8), steel)
    mast.position.y = CRANE_MAST_HEIGHT / 2
    mast.castShadow = true
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 1.1), darkSteel)
    cab.position.set(0.9, 9.8, 0)
    cab.castShadow = true
    group.add(base, mast, cab)

    const arm = new THREE.Group()
    arm.position.y = CRANE_ARM_ALTITUDE
    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, CRANE_ARM_LENGTH), steel)
    boom.position.z = -CRANE_ARM_LENGTH / 2
    boom.castShadow = true
    const counterBoom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.5, 4), steel)
    counterBoom.position.set(0, 0, 2)
    counterBoom.castShadow = true
    const counterweight = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.1, 1.2), darkSteel)
    counterweight.position.set(0, -0.5, 4.2)
    counterweight.castShadow = true
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.3, 10), darkSteel)
    tip.rotation.z = Math.PI / 2
    tip.position.set(0, 0, -CRANE_ARM_LENGTH)
    arm.add(boom, counterBoom, counterweight, tip)

    const cableGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, -CRANE_ARM_LENGTH),
      new THREE.Vector3(0, -6, -CRANE_ARM_LENGTH),
    ])
    const cable = new THREE.Line(cableGeometry, new THREE.LineBasicMaterial({ color: '#3c4640' }))
    const load = new THREE.Group()
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.06, 6, 12), darkSteel)
    hook.rotation.x = Math.PI / 2
    const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 1.1), new THREE.MeshStandardMaterial({ color: '#8d6a45', roughness: 0.9 }))
    crate.position.y = -0.65
    crate.castShadow = true
    const straps = new THREE.Mesh(new THREE.BoxGeometry(1.14, 0.94, 0.18), new THREE.MeshStandardMaterial({ color: '#d2b477', roughness: 0.8 }))
    straps.position.y = -0.65
    load.add(hook, crate, straps)
    load.position.set(0, -6, -CRANE_ARM_LENGTH)
    arm.add(cable, load)
    group.add(arm)
    return { group, arm, load, cable }
  }

  private createPackage(): THREE.Group {
    const packageGroup = new THREE.Group()
    packageGroup.name = 'payload'
    const carton = new THREE.MeshStandardMaterial({ color: '#b98252', roughness: 0.92 })
    const tape = new THREE.MeshStandardMaterial({ color: '#e5cc91', roughness: 0.78 })
    const labelMaterial = new THREE.MeshStandardMaterial({ color: '#f0ead8', roughness: 0.75 })
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.5, 0.64), carton)
    box.castShadow = true
    box.receiveShadow = true
    packageGroup.add(box)
    const strapAcross = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.515, 0.66), tape)
    packageGroup.add(strapAcross)
    const strapLengthwise = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.515, 0.13), tape)
    packageGroup.add(strapLengthwise)
    const label = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.2), labelMaterial)
    label.position.set(0.18, 0.26, 0.15)
    packageGroup.add(label)
    const routeMark = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.12), new THREE.MeshStandardMaterial({ color: '#416d60', roughness: 0.8 }))
    routeMark.position.set(0.18, 0.272, 0.15)
    packageGroup.add(routeMark)
    const sling = new THREE.Group()
    const slingMaterial = new THREE.MeshStandardMaterial({ color: '#374f49', roughness: 0.7 })
    for (const x of [-0.2, 0.2]) {
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.3, 0.06), slingMaterial)
      strap.position.set(x, 0.31, 0)
      sling.add(strap)
    }
    const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.055, 0.07), slingMaterial)
    crossbar.position.y = 0.45
    sling.add(crossbar)
    packageGroup.add(sling)
    return packageGroup
  }

  private createDeliveryHatch(): void {
    const hatch = new THREE.Group()
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(3.1, 0.1, 1.9),
      new THREE.MeshStandardMaterial({ color: '#46564f', roughness: 0.92 }),
    )
    frame.position.y = -0.04
    frame.receiveShadow = true
    hatch.add(frame)

    const leafMaterial = new THREE.MeshStandardMaterial({ color: '#7d9087', metalness: 0.15, roughness: 0.68 })
    const leftHinge = new THREE.Group()
    leftHinge.position.x = -0.72
    const leftLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 1.7), leafMaterial)
    leftLeaf.position.x = 0.72
    leftLeaf.castShadow = true
    leftHinge.add(leftLeaf)
    const rightHinge = new THREE.Group()
    rightHinge.position.x = 0.72
    const rightLeaf = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.08, 1.7), leafMaterial)
    rightLeaf.position.x = -0.72
    rightLeaf.castShadow = true
    rightHinge.add(rightLeaf)
    hatch.add(leftHinge, rightHinge)

    const person = new THREE.Group()
    const jacket = new THREE.MeshStandardMaterial({ color: '#3f5f57', roughness: 0.82 })
    const trousers = new THREE.MeshStandardMaterial({ color: '#3a4240', roughness: 0.9 })
    const skin = new THREE.MeshStandardMaterial({ color: '#c9a178', roughness: 0.85 })
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.6, 0.26), jacket)
    torso.position.y = 1.02
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skin)
    head.position.y = 1.5
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.52, 0.16), trousers)
    leftLeg.position.set(-0.11, 0.26, 0)
    const rightLeg = leftLeg.clone()
    rightLeg.position.x = 0.11
    const makeArm = (side: number): THREE.Group => {
      const shoulder = new THREE.Group()
      shoulder.position.set(side * 0.29, 1.24, 0)
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 0.12), jacket)
      arm.position.y = -0.23
      arm.castShadow = true
      shoulder.add(arm)
      return shoulder
    }
    const leftArm = makeArm(-1)
    const rightArm = makeArm(1)
    person.add(torso, head, leftLeg, rightLeg, leftArm, rightArm)
    for (const mesh of [torso, head, leftLeg, rightLeg]) mesh.castShadow = true
    person.visible = false

    this.deliveryHatch = hatch
    this.hatchLeafLeft = leftHinge
    this.hatchLeafRight = rightHinge
    this.deliveryPerson = person
    this.deliveryPersonArms = [leftArm, rightArm]
    this.scene.add(hatch, person)
    this.placeDeliveryHatch()
  }

  private placeDeliveryHatch(): void {
    if (!this.deliveryHatch) return
    const delivery = worldPosition(deliveryPoint)
    this.deliveryHatch.position.set(delivery.x, 9.52, delivery.z + DELIVERY_ANIMATION_HATCH_OFFSET)
    if (this.deliveryPerson) {
      this.deliveryPerson.position.set(delivery.x, 9.52, delivery.z + DELIVERY_ANIMATION_HATCH_OFFSET)
      this.deliveryPerson.visible = false
    }
  }

  private resetDeliveryAnimation(): void {
    this.deliveryAnimationStart = null
    this.deliveryAnimationPackageShot = false
    if (this.hatchLeafLeft) this.hatchLeafLeft.rotation.z = 0
    if (this.hatchLeafRight) this.hatchLeafRight.rotation.z = 0
    if (this.deliveryPerson) {
      this.deliveryPerson.visible = false
      this.deliveryPerson.scale.setScalar(1)
      this.deliveryPerson.rotation.set(0, 0, 0)
    }
    for (const arm of this.deliveryPersonArms) arm.rotation.x = 0
    this.placeDeliveryHatch()
  }

  private updateDeliveryAnimation(): void {
    if (this.deliveryAnimationStart === null) return
    const hatch = this.deliveryHatch
    const person = this.deliveryPerson
    const leftHinge = this.hatchLeafLeft
    const rightHinge = this.hatchLeafRight
    if (!hatch || !person || !leftHinge || !rightHinge) return
    const delivery = worldPosition(deliveryPoint)
    const hatchZ = delivery.z + DELIVERY_ANIMATION_HATCH_OFFSET
    const roofY = 9.52
    const elapsed = this.simClock - this.deliveryAnimationStart
    const smooth = (value: number): number => {
      const clamped = THREE.MathUtils.clamp(value, 0, 1)
      return clamped * clamped * (3 - 2 * clamped)
    }
    const openAmount = elapsed < DELIVERY_ANIMATION_RISE_END
      ? smooth(elapsed / 0.8)
      : elapsed < DELIVERY_ANIMATION_DESCEND_END
        ? 1
        : 1 - smooth((elapsed - DELIVERY_ANIMATION_DESCEND_END) / (DELIVERY_ANIMATION_CLOSE_END - DELIVERY_ANIMATION_DESCEND_END))
    leftHinge.rotation.z = openAmount * 1.45
    rightHinge.rotation.z = -openAmount * 1.45

    if (elapsed >= DELIVERY_ANIMATION_PACKAGE_TAKEN && !this.deliveryAnimationPackageShot) {
      this.deliveryAnimationPackageShot = true
      if (this.deliveredPackage) this.deliveredPackage.visible = false
    }
    if (elapsed >= DELIVERY_ANIMATION_CLOSE_END) {
      person.visible = false
      this.deliveryAnimationStart = null
      return
    }
    if (elapsed < 0.8) {
      person.visible = false
      return
    }
    person.visible = true
    let walkSwing = 0
    if (elapsed < DELIVERY_ANIMATION_RISE_END) {
      const rise = smooth((elapsed - 0.8) / (DELIVERY_ANIMATION_RISE_END - 0.8))
      person.position.set(delivery.x, roofY - 1.5 * (1 - rise), hatchZ)
    } else if (elapsed < DELIVERY_ANIMATION_WALK_END) {
      const walk = smooth((elapsed - DELIVERY_ANIMATION_RISE_END) / (DELIVERY_ANIMATION_WALK_END - DELIVERY_ANIMATION_RISE_END))
      person.position.set(delivery.x, roofY, hatchZ + (delivery.z - hatchZ) * walk)
      walkSwing = 0.5
    } else if (elapsed < DELIVERY_ANIMATION_PICKUP_END) {
      const pickup = Math.sin((elapsed - DELIVERY_ANIMATION_WALK_END) / (DELIVERY_ANIMATION_PICKUP_END - DELIVERY_ANIMATION_WALK_END) * Math.PI)
      person.position.set(delivery.x, roofY - 0.22 * pickup, delivery.z)
      this.deliveryPersonArms.forEach((arm) => { arm.rotation.x = -0.95 * pickup })
    } else if (elapsed < DELIVERY_ANIMATION_RETURN_END) {
      const walk = smooth((elapsed - DELIVERY_ANIMATION_PICKUP_END) / (DELIVERY_ANIMATION_RETURN_END - DELIVERY_ANIMATION_PICKUP_END))
      person.position.set(delivery.x, roofY, delivery.z + (hatchZ - delivery.z) * walk)
      walkSwing = 0.5
    } else {
      const descend = smooth((elapsed - DELIVERY_ANIMATION_RETURN_END) / (DELIVERY_ANIMATION_DESCEND_END - DELIVERY_ANIMATION_RETURN_END))
      person.position.set(delivery.x, roofY - 1.5 * descend, hatchZ)
    }
    if (walkSwing > 0) {
      const swing = Math.sin(elapsed * 9) * walkSwing
      this.deliveryPersonArms[0].rotation.x = swing
      this.deliveryPersonArms[1].rotation.x = -swing
    } else if (elapsed >= DELIVERY_ANIMATION_RETURN_END) {
      this.deliveryPersonArms[0].rotation.x = 0
      this.deliveryPersonArms[1].rotation.x = 0
    }
  }

  private async depositPackage(): Promise<void> {
    if (!this.cargoPackage || this.cargoPackage.parent !== this.drone) throw new Error('No hay un paquete sujeto al dron')
    const horizontalDistance = Math.hypot(this.drone.position.x - deliveryPoint.x, this.drone.position.z - deliveryPoint.y)
    if (horizontalDistance > 1.75 || Math.abs(this.drone.position.y - DELIVERY_HOVER_ALTITUDE) > 0.6) {
      throw new Error('La liberacion requiere estar sobre la plataforma del techo')
    }
    const packageGroup = this.cargoPackage
    this.drone.remove(packageGroup)
    this.scene.add(packageGroup)
    packageGroup.position.set(deliveryPoint.x, 9.75, deliveryPoint.y)
    packageGroup.rotation.set(0, 0, 0)
    packageGroup.scale.setScalar(1)
    packageGroup.visible = true
    packageGroup.name = 'delivered-payload'
    this.deliveredPackage = packageGroup
    this.payloadReleased = true
    this.deliveryAnimationStart = this.simClock
    this.deliveryAnimationPackageShot = false
    this.currentMode = 'PAQUETE DEPOSITADO'
  }

  private animate = (): void => {
    if (!this.running) return
    const now = performance.now()
    const delta = Math.min((now - this.lastFrameAt) / 1000, 0.05)
    this.lastFrameAt = now
    const simulationDelta = this.paused ? 0 : delta * this.speedMultiplier
    if (!this.paused && this.target) this.advanceFlight(simulationDelta)
    if (!this.paused) this.updateTrafficVehicles(simulationDelta)
    if (!this.paused && simulationDelta > 0) {
      this.environment.update(simulationDelta, this.environmentLoad())
      for (const message of this.environment.drainEvents()) {
        window.dispatchEvent(new CustomEvent('dronsense-log', { detail: message }))
      }
      this.updateObstacles(simulationDelta)
      this.applyWindDrift(simulationDelta)
      this.updateSensing(simulationDelta)
      this.updateDeliveryAnimation()
      this.checkLastResort()
    }
    if (!this.paused) this.propellerAngle += delta * (this.motorsArmed ? 38 : 5)
    for (const [index, rotor] of this.rotors.entries()) rotor.rotation.y = this.propellerAngle * (index % 2 ? 1 : -1)
    if (!this.paused && !this.target) {
      this.drone.rotation.x = THREE.MathUtils.damp(this.drone.rotation.x, 0, 4, delta)
      this.drone.rotation.z = THREE.MathUtils.damp(this.drone.rotation.z, 0, 4, delta)
    }
    if (this.renderEnabled) {
      this.updateCamera()
      this.controls.update()
      this.renderer.render(this.scene, this.camera)
    }
    if (performance.now() - this.lastSnapshotAt > 120) {
      this.lastSnapshotAt = performance.now()
      this.onUpdate(this.snapshot())
    }
    requestAnimationFrame(this.animate)
  }

  private advanceFlight(delta: number): void {
    if (!this.target) return
    if (this.currentMode === 'NAVEGACION' && (
      this.faults.has('proximity') || (this.deliveryMission && this.battery < BATTERY_CRITICAL_PERCENT)
    )) {
      this.target = null
      this.currentMode = 'RUTA SUSPENDIDA'
      this.speed = 0
      this.targetResolver?.()
      this.targetResolver = null
      return
    }
    const previous = this.drone.position.clone()
    const distance = this.drone.position.distanceTo(this.target)
    if (this.avoidingIntruder && this.currentMode.startsWith('EVASION /')
      && this.simClock - this.evasionCheckAt >= EVASION_REPLAN_SECONDS) {
      this.evasionCheckAt = this.simClock
      const tracked = this.evasionTargetObstacle
      const escaped = tracked !== null && (!tracked.activo || !tracked.visible
        || this.obstacleDistanceFrom(previous, tracked) > OBSTACLE_DETECTION_DISTANCE + 4)
      // Solo se cancela la maniobra cuando el obstaculo se alejo de verdad y la
      // reincorporacion ya es segura. Si la distancia crece por el propio desvio
      // lateral, el plan sigue siendo el camino valido para rodearlo.
      if (escaped && (!this.resumeTarget || !this.resumePathBlocked(this.resumeTarget))) {
        this.evasionLegInterrupted = true
        window.dispatchEvent(new CustomEvent('dronsense-log', {
          detail: `Prediccion: ${tracked ? this.obstacleLabel(tracked) : 'el obstaculo'} se alejo y la reincorporacion esta libre; maniobra ${this.currentMode.replace('EVASION / ', '')} abortada`,
        }))
        this.target = null
        this.currentMode = 'EVASION LIBRE'
        this.speed = 0
        this.targetResolver?.()
        this.targetResolver = null
        return
      }
      const blocker = this.blockedByObstacleAt(previous, 0)
        ?? this.evasionPathBlocker(previous, this.target, 0)
      if (blocker) {
        this.evasionLegInterrupted = true
        window.dispatchEvent(new CustomEvent('dronsense-log', {
          detail: `Maniobra ${this.currentMode.replace('EVASION / ', '')} abortada (${blocker}); replanificando`,
        }))
        this.target = null
        this.currentMode = 'EVASION REPLAN'
        this.speed = 0
        this.targetResolver?.()
        this.targetResolver = null
        return
      }
    }
    const flightSpeed = (this.avoidingIntruder
      ? EVASION_SPEED
      : this.resumeTarget
        ? EVASION_APPROACH_SPEED
        : (this.motorsArmed ? 6.4 : 4.2)) * this.environment.powerFactor()
    let step = Math.min(distance, Math.max(0.04, delta * flightSpeed))
    let obstacleAhead = false
    const safetyMode = this.currentMode === 'PATRULLA' || this.currentMode === 'NAVEGACION' || this.currentMode === 'RETORNO A BASE'
    if (safetyMode && !this.resumeTarget && this.hasActiveObstacle()) {
      const heading = this.target.clone().sub(this.drone.position)
      if (heading.lengthSq() > 0) heading.normalize()
      const safeAdvance = this.maxAdvanceBeforeObstacle(step, heading)
      // La deteccion usa geometria y prediccion, no la lectura ruidosa del sensor:
      // un dropout no debe acelerar ni retrasar la entrada en maniobra.
      if (safeAdvance < step || this.obstacleDistanceAt(this.drone.position) <= OBSTACLE_DETECTION_DISTANCE) {
        obstacleAhead = true
        // Se detiene medio metro dentro del umbral para que la lectura del DSL coincida
        // aun con ruido de sensor; sigue muy por encima de la distancia de seguridad.
        step = Math.min(step, safeAdvance + 0.5)
      }
    }
    let blockedStructure: Structure | null = null
    if (!structureContainsPosition(previous)) {
      const structureHit = structureHitAlongSegment(previous, this.target, DRONE_STRUCTURE_CLEARANCE)
      if (structureHit) {
        const clearStep = Math.max(0, structureHit.fraction * distance - 0.05)
        if (clearStep < step) {
          step = clearStep
          blockedStructure = structureHit.structure
        }
      }
    }
    this.drone.position.lerp(this.target, distance > 0 ? step / distance : 1)
    const direction = this.target.clone().sub(previous).normalize()
    if (direction.lengthSq() > 0) {
      this.drone.rotation.y = Math.atan2(direction.x, direction.z)
      this.drone.rotation.z = THREE.MathUtils.clamp(-direction.y * 0.16, -0.22, 0.22)
      this.drone.rotation.x = THREE.MathUtils.clamp(direction.x * 0.045, -0.14, 0.14)
    }
    const travelled = previous.distanceTo(this.drone.position)
    this.speed = delta > 0 ? travelled / delta : 0
    if (blockedStructure) this.warnStructureBlock(blockedStructure)
    if (travelled > 0) this.flightDistance += travelled
    if (travelled > 0 && this.airborne) {
      const energyFactor = this.avoidingIntruder ? EVASION_BATTERY_FACTOR : 1
      this.battery = Math.max(0, this.battery - travelled * BATTERY_PERCENT_PER_LAP / this.referenceLoopDistance * energyFactor * this.environment.batteryFactor(this.battery))
    }
    this.lastFramePosition.copy(this.drone.position)
    if (obstacleAhead) {
      this.resumeTarget = this.target.clone()
      this.resumeTargetIsWaypoint = this.routeTargetActive && !this.deliveryMission
      this.resumeMode = this.currentMode
      this.routeTargetActive = false
      this.target = null
      this.currentMode = 'PREPARACION DE EVASION'
      this.speed = EVASION_APPROACH_SPEED
      const detected = this.nearestObstacle()
      window.dispatchEvent(new CustomEvent('dronsense-log', {
        detail: detected
          ? `Deteccion: ${this.obstacleLabel(detected)} dentro de 6.5 m; prediccion ${this.predictionSummary(detected)}`
          : 'Obstaculo dentro del rango de 6.5 m; velocidad reducida para maniobrar',
      }))
      this.targetResolver?.()
      this.targetResolver = null
      return
    }
    if (distance <= step + 0.015) {
      this.drone.position.copy(this.target)
      if (this.routeTargetActive) {
        this.routeTargetReached = true
        this.routeTargetActive = false
      }
      this.target = null
      this.speed = 0
      this.targetResolver?.()
      this.targetResolver = null
    }
  }

  private updateCamera(): void {
    if (!this.follow) return
    if (!this.lastFollowPosition) {
      this.lastFollowPosition = this.drone.position.clone()
      return
    }
    const movement = this.drone.position.clone().sub(this.lastFollowPosition)
    this.camera.position.add(movement)
    this.controls.target.add(movement)
    this.lastFollowPosition.copy(this.drone.position)
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth)
    const height = Math.max(1, this.container.clientHeight)
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
  }

  private snapshot(): FlightSnapshot {
    const reported = this.environment.reportedPosition(this.drone.position.x, this.drone.position.z)
    return {
      x: this.drone.position.x,
      y: this.drone.position.z,
      altitude: this.drone.position.y,
      yaw: THREE.MathUtils.radToDeg(this.drone.rotation.y),
      pitch: THREE.MathUtils.radToDeg(this.drone.rotation.x),
      roll: THREE.MathUtils.radToDeg(this.drone.rotation.z),
      speed: this.speed,
      battery: this.battery,
      cellVoltage: this.cellVoltage,
      temperature: this.temperature,
      obstacleDistance: this.readObstacleDistance(),
      sensorValid: this.sensoresValidos(),
      proximityConfidence: this.environment.proximityConfidence,
      gnssX: reported.x,
      gnssY: reported.y,
      gnssQuality: this.environment.gnssQuality,
      windSpeed: this.environment.windSpeed,
      windDirection: this.environment.windDirection,
      windState: this.environment.windState,
      motorsArmed: this.motorsArmed,
      airborne: this.airborne,
      mode: this.currentMode,
      waypoint: this.waypoint,
      waypointCount: route.length - 1,
      payloadReleased: this.payloadReleased,
      routeName: activeRouteName,
      linkActive: this.linkActive,
      activeFaults: [...this.faults],
      seed: this.seed,
      simTime: this.simClock,
      operatorControl: this.operatorControl,
      obstacleType: this.obstacleType(),
      obstacleRisk: this.obstacleRiskPercent(),
    }
  }

  isAirborne(): boolean {
    return this.airborne
  }

  hasDeliveredPackage(): boolean {
    return this.payloadReleased
  }

  private activeObstaclePath(): THREE.Vector3[] {
    const isDeliveryReturn = this.deliveryMission && this.currentMode === 'RETORNO A BASE'
    if (isDeliveryReturn) return deliveryReturnRoute.slice(this.deliveryReturnIndex).map(worldPosition)
    if (this.deliveryMission) {
      return deliveryApproach.slice(this.deliveryApproachIndex).map(worldPosition).concat(worldPosition(deliveryPoint))
    }
    return this.routeWorld.slice(Math.max(0, this.routeIndex))
  }

  private nextPathPoint(): THREE.Vector3 | null {
    if (this.deliveryMission && (this.currentMode === 'RETORNO A BASE' || this.payloadReleased)) {
      const point = deliveryReturnRoute[this.deliveryReturnIndex]
      return point ? worldPosition(point) : worldPosition(baseLandingPoint)
    }
    if (this.deliveryMission) {
      if (this.deliveryApproachIndex < deliveryApproach.length) {
        return worldPosition(deliveryApproach[this.deliveryApproachIndex])
      }
      return worldPosition({ x: deliveryPoint.x, y: deliveryPoint.y, z: DELIVERY_HOVER_ALTITUDE })
    }
    const point = route[this.routeIndex]
    return point ? worldPosition(point) : null
  }

  private forwardDirection(): THREE.Vector3 {
    const reference = this.target ?? this.resumeTarget ?? this.nextPathPoint()
    const direction = new THREE.Vector3()
    if (reference) direction.copy(reference).sub(this.drone.position).setY(0)
    if (direction.lengthSq() < 0.0001) {
      direction.set(Math.sin(this.drone.rotation.y), 0, Math.cos(this.drone.rotation.y))
    }
    if (direction.lengthSq() < 0.0001) direction.set(1, 0, 0)
    return direction.normalize()
  }

  private forwardAltitude(): number {
    const reference = this.target ?? this.resumeTarget ?? this.nextPathPoint()
    const altitude = this.airborne ? this.drone.position.y : (reference?.y ?? this.drone.position.y)
    return THREE.MathUtils.clamp(altitude, 0.8, MAX_OPERATIONAL_ALTITUDE)
  }

  private isPlacementBlocked(point: THREE.Vector3): boolean {
    if (point.x < OPERATIONAL_BOUNDS.minX || point.x > OPERATIONAL_BOUNDS.maxX
      || point.z < OPERATIONAL_BOUNDS.minZ || point.z > OPERATIONAL_BOUNDS.maxZ) return true
    return structures.some((structure) => this.isInsideStructure(point, structure, 0.5))
  }

  private currentForwardPoint(distanceAhead: number): { point: THREE.Vector3; direction: THREE.Vector3 } {
    const direction = this.forwardDirection()
    const altitude = this.forwardAltitude()
    const start = this.drone.position
    for (let distance = distanceAhead; distance <= distanceAhead + 6; distance += 1) {
      const point = new THREE.Vector3(start.x + direction.x * distance, altitude, start.z + direction.z * distance)
      if (!this.isPlacementBlocked(point)) return { point, direction }
    }
    const fallback = this.findRoutePointAhead([start.clone(), ...this.activeObstaclePath()], distanceAhead).point
    fallback.y = THREE.MathUtils.clamp(fallback.y, 0.8, MAX_OPERATIONAL_ALTITUDE)
    return { point: fallback, direction }
  }

  private launchMobileIntruder(): void {
    const { point: crossingCenter, direction: routeDirection } = this.currentForwardPoint(OBSTACLE_PLACEMENT_AHEAD)
    const side = new THREE.Vector3(routeDirection.z, 0, -routeDirection.x)
    const offset = this.rng.range(0, MOBILE_CROSSING_MAX_OFFSET) * (this.rng.chance(0.5) ? 1 : -1)
    const crossing = crossingCenter.clone().addScaledVector(side, offset)
    crossing.y = THREE.MathUtils.clamp(
      this.forwardAltitude() + this.rng.range(-1.5, 1.5),
      MOBILE_DRONE_MIN_ALTITUDE,
      MOBILE_DRONE_MAX_ALTITUDE,
    )
    const angle = THREE.MathUtils.degToRad(this.rng.range(MOBILE_CROSSING_MIN_ANGLE, MOBILE_CROSSING_MAX_ANGLE))
      * (this.rng.chance(0.5) ? 1 : -1)
    const crossingDirection = routeDirection.clone().applyAxisAngle(Y_AXIS, angle)
    const start = crossing.clone().addScaledVector(crossingDirection, -MOBILE_DRONE_HALF_PATH)
    const end = crossing.clone().addScaledVector(crossingDirection, MOBILE_DRONE_HALF_PATH)
    const speed = this.rng.range(MOBILE_DRONE_MIN_SPEED, MOBILE_DRONE_MAX_SPEED)
    this.mobileObstacle.spawn(start, end, speed)
    window.dispatchEvent(new CustomEvent('dronsense-log', {
      detail: `Dron movil: cruce oblicuo a ${speed.toFixed(1)} m/s, altitud ${crossing.y.toFixed(1)} m`,
    }))
  }

  private findRoutePointAhead(path: THREE.Vector3[], distanceAhead: number): { point: THREE.Vector3; index: number } {
    if (path.length === 0) return { point: this.drone.position.clone(), index: 0 }
    let bestIndex = 0
    let bestT = 0
    let bestDistance = Number.POSITIVE_INFINITY
    for (let index = 0; index < path.length - 1; index += 1) {
      const start = path[index]
      const segment = path[index + 1].clone().sub(start)
      const lengthSquared = segment.lengthSq()
      const t = lengthSquared > 0
        ? THREE.MathUtils.clamp(segment.dot(this.drone.position.clone().sub(start)) / lengthSquared, 0, 1)
        : 0
      const projected = start.clone().addScaledVector(segment, t)
      const distance = projected.distanceTo(this.drone.position)
      if (distance < bestDistance) {
        bestDistance = distance
        bestIndex = index
        bestT = t
      }
    }
    let remaining = distanceAhead
    let position = path[bestIndex].clone().lerp(path[bestIndex + 1], bestT)
    for (let index = bestIndex; index < path.length - 1; index += 1) {
      const next = path[index + 1]
      const segment = next.clone().sub(position)
      const segmentDistance = segment.length()
      if (segmentDistance >= remaining) return { point: position.clone().addScaledVector(segment.normalize(), remaining), index }
      remaining -= segmentDistance
      position.copy(next)
    }
    return { point: path[path.length - 1].clone(), index: Math.max(0, path.length - 2) }
  }

  private distanceToHazard(point: THREE.Vector3, hazard: HazardPoint): number {
    return Math.max(0, point.distanceTo(hazard.position) - hazard.radius)
  }

  private obstacleDistanceFrom(point: THREE.Vector3, obstacle: Obstacle, projectedSeconds = 0): number {
    let best = PROXIMITY_MAX_DISTANCE
    for (const hazard of obstacle.hazardPoints(projectedSeconds)) {
      best = Math.min(best, this.distanceToHazard(point, hazard))
    }
    return best
  }

  private predictionHorizons(obstacle: Obstacle): number[] {
    if (obstacle.tipo === 'grua') return CRANE_PREDICTION_HORIZONS
    if (obstacle.id === 'intruso_estatico') return [0]
    return DYNAMIC_PREDICTION_HORIZONS
  }

  private obstacleLabel(obstacle: Obstacle): string {
    return obstacle.tipo === 'grua' ? 'la grua' : obstacle.tipo === 'ave' ? 'el ave' : 'el dron'
  }

  private predictionSummary(obstacle: Obstacle): string {
    const windows = this.predictionHorizons(obstacle).filter((seconds) => seconds > 0)
    if (windows.length === 0) return 'estatico'
    return windows.map((seconds) => {
      const distance = this.obstacleDistanceFrom(this.drone.position, obstacle, seconds)
      return `${seconds.toFixed(1)} s=${distance.toFixed(1)} m`
    }).join(' · ')
  }

  private hazardAssessment(point: THREE.Vector3, seconds: number): { violation: string | null; clearance: number } {
    let clearance = PROXIMITY_MAX_DISTANCE
    for (const obstacle of this.obstacles) {
      if (!obstacle.activo || !obstacle.visible) continue
      for (const horizon of this.predictionHorizons(obstacle)) {
        for (const hazard of obstacle.hazardPoints(seconds + horizon)) {
          const distance = this.distanceToHazard(point, hazard)
          clearance = Math.min(clearance, distance)
          if (distance < OBSTACLE_SAFETY_DISTANCE) {
            return { violation: `separacion de ${this.obstacleLabel(obstacle)}`, clearance }
          }
        }
      }
    }
    return { violation: null, clearance }
  }

  private actualObstacleDistance(): number {
    let best = PROXIMITY_MAX_DISTANCE
    for (const obstacle of this.obstacles) {
      if (!obstacle.activo || !obstacle.visible) continue
      best = Math.min(best, this.obstacleDistanceFrom(this.drone.position, obstacle))
    }
    return best
  }

  private obstacleDistanceAt(point: THREE.Vector3): number {
    let best = PROXIMITY_MAX_DISTANCE
    for (const obstacle of this.obstacles) {
      if (!obstacle.activo || !obstacle.visible || !obstacle.detectable) continue
      for (const seconds of this.predictionHorizons(obstacle)) {
        best = Math.min(best, this.obstacleDistanceFrom(point, obstacle, seconds))
      }
    }
    return best
  }

  private maxAdvanceBeforeObstacle(step: number, heading: THREE.Vector3): number {
    const inside = (fraction: number): boolean => {
      const point = this.drone.position.clone().addScaledVector(heading, step * fraction)
      return this.obstacleDistanceAt(point) <= OBSTACLE_DETECTION_DISTANCE
    }
    if (!inside(1)) return step
    if (inside(0)) return 0
    let low = 0
    let high = 1
    for (let iteration = 0; iteration < 12; iteration += 1) {
      const middle = (low + high) / 2
      if (inside(middle)) high = middle
      else low = middle
    }
    return low * step
  }

  private nearestObstacle(): Obstacle | null {
    let best: Obstacle | null = null
    let bestDistance = PROXIMITY_MAX_DISTANCE
    for (const obstacle of this.obstacles) {
      if (!obstacle.activo || !obstacle.visible) continue
      const distance = this.obstacleDistanceFrom(this.drone.position, obstacle)
      if (distance < bestDistance) {
        bestDistance = distance
        best = obstacle
      }
    }
    return best
  }

  private nearestHazard(obstacle: Obstacle): HazardPoint {
    const hazards = obstacle.hazardPoints()
    let best = hazards[0]
    let bestDistance = this.distanceToHazard(this.drone.position, best)
    for (const hazard of hazards) {
      const distance = this.distanceToHazard(this.drone.position, hazard)
      if (distance < bestDistance) {
        bestDistance = distance
        best = hazard
      }
    }
    return best
  }

  private hasActiveObstacle(): boolean {
    return this.obstacles.some((obstacle) => obstacle.activo && obstacle.visible && obstacle.detectable)
  }

  private obstacleWithinDetection(obstacle: Obstacle): boolean {
    return obstacle.activo && obstacle.visible && obstacle.detectable
      && this.obstacleDistanceFrom(this.drone.position, obstacle) <= OBSTACLE_DETECTION_DISTANCE
  }

  private activeObstacleWithinDetection(margin = 0): boolean {
    return this.obstacles.some((obstacle) => obstacle.activo && obstacle.visible && obstacle.detectable
      && this.obstacleDistanceFrom(this.drone.position, obstacle) <= OBSTACLE_DETECTION_DISTANCE + margin)
  }

  private validEvasionPlan(obstacle: Obstacle, direction: THREE.Vector3): boolean {
    return this.planEvasion(obstacle, direction).some((plan) => plan.points.length > 0)
  }

  private resumePendingNavigation(): void {
    const target = this.resumeTarget
    const mode = this.resumeMode
      ?? (this.deliveryMission ? (this.payloadReleased ? 'RETORNO A BASE' : 'NAVEGACION') : 'PATRULLA')
    this.resumeTarget = null
    this.resumeMode = null
    this.resumeTargetIsWaypoint = false
    this.avoidingIntruder = false
    this.speed = 0
    this.currentMode = mode
    this.routeTargetActive = false
    this.routeTargetReached = false
    if (target) this.target = target
    window.dispatchEvent(new CustomEvent('dronsense-log', {
      detail: 'Obstaculo fuera del rango de deteccion; avance y velocidad normal restaurados',
    }))
  }

  private async hoverForCrane(obstacle: Obstacle): Promise<'cleared' | 'planable' | 'timeout'> {
    this.target = null
    this.routeTargetActive = false
    this.speed = 0
    this.currentMode = 'ESPERA POR GRUA'
    this.logAction('espera en hover', 'grua operando sin plan de evasion valido')
    const deadline = this.simClock + CRANE_HOVER_TIMEOUT_SECONDS
    while (this.simClock < deadline) {
      await new Promise<void>((resolve) => {
        this.sleepers.push({ wakeAt: this.simClock + CRANE_HOVER_RECHECK_SECONDS, resolve })
      })
      if (!this.obstacleWithinDetection(obstacle)) return 'cleared'
      const direction = this.evasionDirection()
      if (this.validEvasionPlan(obstacle, direction)) return 'planable'
    }
    return 'timeout'
  }

  private proximitySensorValid(): boolean {
    return !this.faults.has('proximity')
  }

  private sensoresValidos(): boolean {
    return this.proximitySensorValid() && this.environment.gnssQuality >= GNSS_INVALID
  }

  private readObstacleDistance(): number {
    if (!this.proximitySensorValid()) return this.lastValidDistance
    if (this.proximityReadAt >= 0 && this.simClock - this.proximityReadAt < PROXIMITY_READ_INTERVAL) {
      return this.proximityReadValue
    }
    let candidate: { distance: number; bird: boolean } | null = null
    for (const obstacle of this.obstacles) {
      if (!obstacle.activo || !obstacle.visible || !obstacle.detectable) continue
      const distance = this.obstacleDistanceFrom(this.drone.position, obstacle)
      if (obstacle.tipo === 'ave') {
        const detectionChance = distance <= BIRD_ULTRASONIC_RANGE ? 1 : BIRD_DETECTION_PROBABILITY
        if (!this.rng.chance(detectionChance)) continue
      }
      if (!candidate || distance < candidate.distance) {
        candidate = { distance, bird: obstacle.tipo === 'ave' }
      }
    }
    let reading = PROXIMITY_MAX_DISTANCE
    if (candidate) {
      if (candidate.bird) this.environment.noteLowConfidence()
      reading = this.environment.readProximity(candidate.distance)
    }
    this.lastValidDistance = reading
    this.proximityReadAt = this.simClock
    this.proximityReadValue = reading
    return reading
  }

  private updateObstacles(delta: number): void {
    for (const obstacle of this.obstacles) obstacle.actualizar(delta)
    this.syncObstacleVisuals()
  }

  private syncObstacleVisuals(): void {
    this.intruder.position.copy(this.staticObstacle.position)
    this.intruder.visible = this.staticObstacle.activo
    this.mobileDroneVisual.position.copy(this.mobileObstacle.position)
    this.mobileDroneVisual.visible = this.mobileObstacle.visible
    if (this.mobileObstacle.velocity.lengthSq() > 0.001) {
      this.mobileDroneVisual.rotation.y = Math.atan2(this.mobileObstacle.velocity.x, this.mobileObstacle.velocity.z)
    }
    this.birdVisual.position.copy(this.birdObstacle.position)
    this.birdVisual.visible = this.birdObstacle.visible
    if (this.birdObstacle.velocity.lengthSq() > 0.001) {
      this.birdVisual.rotation.y = Math.atan2(this.birdObstacle.velocity.x, this.birdObstacle.velocity.z)
    }
    this.craneArm.rotation.y = this.craneObstacle.armAngle
    const pendulumOffset = this.craneObstacle.pendulumOffset
    const loadHeight = this.craneObstacle.loadHeight - CRANE_ARM_ALTITUDE
    this.craneLoad.position.set(pendulumOffset, loadHeight, -CRANE_ARM_LENGTH)
    this.craneLoad.rotation.z = -pendulumOffset * 0.35
    const cablePositions = this.craneCable.geometry.getAttribute('position') as THREE.BufferAttribute
    cablePositions.setXYZ(0, 0, 0, -CRANE_ARM_LENGTH)
    cablePositions.setXYZ(1, pendulumOffset, loadHeight, -CRANE_ARM_LENGTH)
    cablePositions.needsUpdate = true
    this.craneCable.geometry.computeBoundingSphere()
  }

  private environmentLoad(): EnvironmentLoad {
    return {
      airborne: this.airborne,
      ascending: this.currentMode === 'ASCENSO'
        || this.currentMode.includes('DESPEGUE')
        || this.currentMode === 'NUEVO CICLO DE ENTREGA',
      evading: this.avoidingIntruder,
      battery: this.battery,
    }
  }

  private applyWindDrift(delta: number): void {
    // En hover manual el piloto compensa la rafaga y mantiene la posicion; el viento
    // sigue simulado para telemetria y alertas.
    if (!this.airborne || !this.motorsArmed || (this.operatorControl && this.target === null)) return
    const startX = this.drone.position.x
    const startZ = this.drone.position.z
    const wind = this.environment.windVector()
    const insideStructure = structureContainsPosition(this.drone.position) !== null
    const nextX = THREE.MathUtils.clamp(this.drone.position.x + wind.x * WIND_DRIFT_FACTOR * delta, OPERATIONAL_BOUNDS.minX, OPERATIONAL_BOUNDS.maxX)
    if (insideStructure || !structureContainsPosition(new THREE.Vector3(nextX, this.drone.position.y, this.drone.position.z))) {
      this.drone.position.x = nextX
    }
    const nextZ = THREE.MathUtils.clamp(this.drone.position.z + wind.z * WIND_DRIFT_FACTOR * delta, OPERATIONAL_BOUNDS.minZ, OPERATIONAL_BOUNDS.maxZ)
    if (insideStructure || !structureContainsPosition(new THREE.Vector3(this.drone.position.x, this.drone.position.y, nextZ))) {
      this.drone.position.z = nextZ
    }
    this.flightDistance += Math.hypot(this.drone.position.x - startX, this.drone.position.z - startZ)
  }

  private updateSensing(delta: number): void {
    this.simClock += delta
    this.processScheduledFaults()
    this.expireScheduledFaults()
    if (this.airborne) this.battery = Math.max(0, this.battery - HOVER_DRAIN_PERCENT_PER_SECOND * delta * this.environment.batteryFactor(this.battery))
    this.temperature = this.environment.temperature
    this.cellVoltage = this.environment.cellVoltage(this.battery)
    if (!this.batteryAlerted && this.battery < BATTERY_CRITICAL_PERCENT) {
      this.batteryAlerted = true
      this.raiseAlert('CRITICA', `Bateria bajo el umbral critico (${BATTERY_CRITICAL_PERCENT}%)`)
    }
    this.resolveSleepers()
    if (!this.linkActive && this.linkLostSince !== null && !this.linkHandledByDsl
      && !this.linkContingencyRunning && this.airborne && !this.operatorControl
      && this.simClock - this.linkLostSince >= LINK_AUTO_CONTINGENCY_SECONDS) {
      this.runLinkContingency()
    }
    const close = this.actualObstacleDistance() < OBSTACLE_SAFETY_DISTANCE
    this.obstacleCloseReads = close ? this.obstacleCloseReads + 1 : 0
    const adverse = this.battery < BATTERY_CRITICAL_PERCENT || !this.sensoresValidos() || close
    if (!adverse) this.adverseSince = null
    else if (this.adverseSince === null) this.adverseSince = this.simClock
    if (!this.operatorControl && this.resumeTarget && !this.avoidingIntruder
      && !this.activeObstacleWithinDetection(EVASION_CLEAR_MARGIN)) {
      this.resumePendingNavigation()
    }
  }

  private checkLastResort(): void {
    if (!this.airborne || this.battery > ULTIMO_RECURSO_PCT) return
    if (this.currentMode === 'ATERRIZAJE DE EMERGENCIA EN SITIO') return
    this.cancelCurrentMove()
    const landing = this.lastResortLandingPoint()
    const displaced = Math.hypot(landing.x - this.drone.position.x, landing.z - this.drone.position.z) > 0.1
    this.drone.position.copy(landing)
    this.speed = 0
    this.airborne = false
    this.motorsArmed = false
    this.currentMode = 'ATERRIZAJE DE EMERGENCIA EN SITIO'
    this.logAction('aterrizaje de emergencia en sitio',
      `bateria ${this.battery.toFixed(1)}% <= ${ULTIMO_RECURSO_PCT}%${displaced ? '; desplazado a una zona libre de obstaculos' : ''}`)
  }

  private landingBlockReason(position: THREE.Vector3): string | null {
    const structure = structureContainsPosition(position)
    if (structure) return structure.name
    if (Math.hypot(position.x - CRANE_PIVOT.x, position.z - CRANE_PIVOT.y) < CRANE_LANDING_CLEARANCE) return 'la grua'
    return null
  }

  private lastResortLandingPoint(): THREE.Vector3 {
    const current = this.drone.position
    const direct = new THREE.Vector3(current.x, 0.8, current.z)
    if (!this.landingBlockReason(direct)) return direct
    for (const radius of [2, 4, 6, 8, 12, 16, 20, 24]) {
      for (let index = 0; index < 24; index += 1) {
        const angle = index / 24 * Math.PI * 2
        const candidate = new THREE.Vector3(
          current.x + Math.cos(angle) * radius,
          0.8,
          current.z + Math.sin(angle) * radius,
        )
        if (candidate.x < OPERATIONAL_BOUNDS.minX || candidate.x > OPERATIONAL_BOUNDS.maxX
          || candidate.z < OPERATIONAL_BOUNDS.minZ || candidate.z > OPERATIONAL_BOUNDS.maxZ) continue
        if (!this.landingBlockReason(candidate)) return candidate
      }
    }
    return worldPosition(baseLandingPoint)
  }

  private warnStructureBlock(structure: Structure): void {
    if (this.simClock - this.structureWarnAt < 4) return
    this.structureWarnAt = this.simClock
    window.dispatchEvent(new CustomEvent('dronsense-log', {
      detail: `Trayectoria bloqueada por ${structure.name}; avance detenido en el margen de seguridad`,
    }))
  }

  private isInsideStructure(point: THREE.Vector3, structure: Structure, margin: number): boolean {
    return Math.abs(point.x - structure.x) <= structure.width / 2 + margin
      && Math.abs(point.z - structure.y) <= structure.depth / 2 + margin
      && point.y >= -margin
      && point.y <= structure.height + 0.9 + margin
  }

  private blockedByObstacleAt(point: THREE.Vector3, seconds = 0): string | null {
    return this.hazardAssessment(point, seconds).violation
  }

  private evasionPathBlocker(
    start: THREE.Vector3,
    destination: THREE.Vector3,
    startTime = 0,
    speed = EVASION_SPEED,
  ): string | null {
    if (destination.y > MAX_OPERATIONAL_ALTITUDE + 1e-6 || destination.y < 0.8 - 1e-6) return 'limite vertical'
    const safetyMargin = EVASION_STRUCTURE_SAFETY
    const actualMargin = 0
    const segmentLength = start.distanceTo(destination)
    const steps = Math.max(2, Math.ceil(segmentLength / 0.9))
    for (const structure of structures) {
      const startInsideSafetyMargin = this.isInsideStructure(start, structure, safetyMargin)
      for (let step = 1; step <= steps; step += 1) {
        const fraction = step / steps
        const point = start.clone().lerp(destination, fraction)
        if (point.y < 0.8 - 1e-6 || point.y > MAX_OPERATIONAL_ALTITUDE + 1e-6) return 'limite vertical'
        if (this.isInsideStructure(point, structure, actualMargin)) return `volumen de ${structure.name}`
        if (!startInsideSafetyMargin && this.isInsideStructure(point, structure, safetyMargin)) return `margen de ${structure.name}`
        const seconds = startTime + segmentLength * fraction / speed
        const obstacleBlock = this.blockedByObstacleAt(point, seconds)
        if (obstacleBlock) return obstacleBlock
      }
      if (this.isInsideStructure(destination, structure, safetyMargin)) return `margen de ${structure.name}`
    }
    return null
  }

  private advanceRouteIndexPastObstacle(obstacle: Obstacle): void {
    if (!obstacle.activo || this.routeWorld.length < 2) return
    // Solo se saltan los waypoints consecutivos que siguen dentro del rango de deteccion.
    // Buscar el segmento mas cercano en toda la ruta es incorrecto: el tramo final de
    // regreso puede pasar junto al mismo obstaculo y saltaria el resto de la vuelta.
    let nextIndex = this.routeIndex
    while (nextIndex < this.routeWorld.length - 1
      && this.obstacleDistanceFrom(this.routeWorld[nextIndex], obstacle) < OBSTACLE_DETECTION_DISTANCE) {
      nextIndex += 1
    }
    if (nextIndex === this.routeIndex) return
    this.routeIndex = nextIndex
    this.waypoint = Math.max(this.waypoint, this.routeIndex - 1)
  }

  private advanceDeliveryPathPastObstacle(path: Point[], index: number, obstacle: Obstacle): number {
    if (!obstacle.activo || index >= path.length) return index
    const points = path.map(worldPosition)
    const localPath = [this.drone.position.clone(), ...points.slice(index)]
    let nearestSegment = 0
    let nearestDistance = Number.POSITIVE_INFINITY
    for (let segmentIndex = 0; segmentIndex < localPath.length - 1; segmentIndex += 1) {
      const start = localPath[segmentIndex]
      const segment = localPath[segmentIndex + 1].clone().sub(start)
      const t = segment.lengthSq() > 0
        ? THREE.MathUtils.clamp(segment.dot(obstacle.position.clone().sub(start)) / segment.lengthSq(), 0, 1)
        : 0
      const projected = start.clone().addScaledVector(segment, t)
      const distance = projected.distanceTo(obstacle.position)
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestSegment = segmentIndex
      }
    }
    let nextIndex = index + nearestSegment
    while (nextIndex < path.length
      && this.obstacleDistanceFrom(points[nextIndex], obstacle) < OBSTACLE_DETECTION_DISTANCE) {
      nextIndex += 1
    }
    return Math.min(nextIndex, path.length)
  }

  private advanceDeliveryApproachPastObstacle(obstacle: Obstacle): void {
    this.deliveryApproachIndex = this.advanceDeliveryPathPastObstacle(
      deliveryApproach,
      this.deliveryApproachIndex,
      obstacle,
    )
  }

  private advanceDeliveryReturnPastObstacle(obstacle: Obstacle): void {
    this.deliveryReturnIndex = this.advanceDeliveryPathPastObstacle(
      deliveryReturnRoute,
      this.deliveryReturnIndex,
      obstacle,
    )
  }

  private hasClearedObstacle(obstacle: Obstacle, routeDirection: THREE.Vector3): boolean {
    if (!obstacle.activo || !obstacle.visible) return true
    const distance = this.obstacleDistanceFrom(this.drone.position, obstacle)
    if (distance < OBSTACLE_SAFETY_DISTANCE) return false
    if (distance >= OBSTACLE_DETECTION_DISTANCE) return true
    const hazardPosition = this.nearestHazard(obstacle).position
    const relativePosition = this.drone.position.clone().sub(hazardPosition)
    return relativePosition.dot(routeDirection) >= 2.5
      || Math.abs(relativePosition.y) >= OBSTACLE_SAFETY_DISTANCE + obstacle.radio
  }

  private resumePathBlockReason(destination: THREE.Vector3): string | null {
    if (destination.y > MAX_OPERATIONAL_ALTITUDE + 1e-6 || destination.y < 0.8 - 1e-6) return 'limite vertical'
    const structureHit = structureHitAlongSegment(this.drone.position, destination)
    if (structureHit) return `margen de ${structureHit.structure.name}`
    const segmentLength = this.drone.position.distanceTo(destination)
    const steps = Math.max(2, Math.ceil(segmentLength / 0.5))
    const speed = 6.4 * this.environment.powerFactor()
    for (let step = 1; step <= steps; step += 1) {
      const fraction = step / steps
      const point = this.drone.position.clone().lerp(destination, fraction)
      const obstacleBlock = this.blockedByObstacleAt(point, segmentLength * fraction / speed)
      if (obstacleBlock) return obstacleBlock
    }
    return null
  }

  private resumePathBlocked(destination: THREE.Vector3): boolean {
    return this.resumePathBlockReason(destination) !== null
  }

  private coveredByObstacle(point: THREE.Vector3, obstacle: Obstacle): boolean {
    return this.obstacleDistanceFrom(point, obstacle) < COVERED_WAYPOINT_TRIGGER
  }

  private skipCoveredWaypoint(obstacle: Obstacle, target: THREE.Vector3): THREE.Vector3 | null {
    const current = this.nextPathPoint()
    // Solo se omite un punto de la ruta activa. Un destino pedido por el DSL
    // (por ejemplo un punto clave) no se sustituye por un waypoint de patrulla.
    if (!current || current.distanceTo(target) > 0.6) return null
    this.advancePathPastObstacle(obstacle)
    const next = this.nextPathPoint()
    if (!next || next.distanceTo(target) < 0.5) return null
    if (this.coveredByObstacle(next, obstacle) || structureContainsPosition(next)) return null
    if (this.hazardAssessment(next, 0).violation) return null
    return next
  }

  private standOffPoint(target: THREE.Vector3, obstacle: Obstacle): THREE.Vector3 | null {
    const hazards = obstacle.hazardPoints(0)
    let hazard = hazards[0]
    let bestDistance = this.distanceToHazard(target, hazard)
    for (const candidate of hazards) {
      const distance = this.distanceToHazard(target, candidate)
      if (distance < bestDistance) {
        bestDistance = distance
        hazard = candidate
      }
    }
    const clearance = hazard.radius + COVERED_WAYPOINT_STANDOFF
    const verticalGap = target.y - hazard.position.y
    if (Math.abs(verticalGap) >= clearance) return target.clone()
    let dx = target.x - hazard.position.x
    let dz = target.z - hazard.position.z
    let horizontal = Math.hypot(dx, dz)
    if (horizontal < 0.2) {
      dx = this.drone.position.x - hazard.position.x
      dz = this.drone.position.z - hazard.position.z
      horizontal = Math.hypot(dx, dz)
    }
    if (horizontal < 0.2) {
      dx = 1
      dz = 0
      horizontal = 1
    }
    const offset = Math.sqrt(Math.max(0.04, clearance * clearance - verticalGap * verticalGap))
    const ux = dx / horizontal
    const uz = dz / horizontal
    for (const side of [1, -1]) {
      const point = new THREE.Vector3(
        THREE.MathUtils.clamp(hazard.position.x + ux * offset * side, OPERATIONAL_BOUNDS.minX, OPERATIONAL_BOUNDS.maxX),
        THREE.MathUtils.clamp(target.y, 0.8, MAX_OPERATIONAL_ALTITUDE),
        THREE.MathUtils.clamp(hazard.position.z + uz * offset * side, OPERATIONAL_BOUNDS.minZ, OPERATIONAL_BOUNDS.maxZ),
      )
      if (structureContainsPosition(point)) continue
      if (this.hazardAssessment(point, 0).violation) continue
      if (this.evasionPathBlocker(this.drone.position, point, 0, EVASION_APPROACH_SPEED)) continue
      return point
    }
    return null
  }

  private async resolveCoveredWaypoint(obstacle: Obstacle, target: THREE.Vector3, owner: NavigationOwner = 'dsl'): Promise<THREE.Vector3 | null> {
    const label = this.obstacleLabel(obstacle)
    if (obstacle.id === 'intruso_estatico') {
      const next = this.skipCoveredWaypoint(obstacle, target)
      if (next) {
        window.dispatchEvent(new CustomEvent('dronsense-log', {
          detail: `Ruta: waypoint cubierto por ${label}; se omite y se reincorpora al siguiente punto libre`,
        }))
        return next
      }
    }
    const standoff = this.standOffPoint(target, obstacle)
    this.speed = 0
    this.currentMode = 'EVASION / PUNTO DE PASO CUBIERTO'
    if (standoff) {
      const holdDistance = COVERED_WAYPOINT_STANDOFF.toFixed(1)
      window.dispatchEvent(new CustomEvent('dronsense-log', {
        detail: `Punto de paso cubierto por ${label}; espera tangente a ${holdDistance} m fuera del volumen`,
      }))
      if (this.drone.position.distanceTo(standoff) > 0.6) {
        await this.goTo({ x: standoff.x, y: standoff.z, z: standoff.y }, 'EVASION / PUNTO DE PASO CUBIERTO', owner)
      }
    } else {
      window.dispatchEvent(new CustomEvent('dronsense-log', {
        detail: `Punto de paso cubierto por ${label}; sin punto tangente seguro, se mantiene la espera`,
      }))
    }
    const deadline = this.simClock + COVERED_WAYPOINT_HOLD_SECONDS
    while (this.simClock < deadline) {
      await this.waitSimSeconds(COVERED_WAYPOINT_RECHECK_SECONDS)
      if (standoff && this.drone.position.distanceTo(standoff) > 0.5) {
        try {
          await this.goTo({ x: standoff.x, y: standoff.z, z: standoff.y }, 'EVASION / PUNTO DE PASO CUBIERTO', owner)
        } catch {
          return null
        }
      }
      if (!obstacle.activo || !obstacle.visible || !this.coveredByObstacle(target, obstacle)) {
        window.dispatchEvent(new CustomEvent('dronsense-log', {
          detail: `Punto de paso despejado tras la espera; se reanuda el waypoint exacto`,
        }))
        return target
      }
      if (this.hazardAssessment(this.drone.position, 0).violation) {
        window.dispatchEvent(new CustomEvent('dronsense-log', {
          detail: `Espera tangente interrumpida: ${label} invade la posicion de espera`,
        }))
        return null
      }
    }
    const next = this.skipCoveredWaypoint(obstacle, target)
    if (next) {
      window.dispatchEvent(new CustomEvent('dronsense-log', {
        detail: `Ruta: ${label} sigue cubriendo el waypoint tras ${COVERED_WAYPOINT_HOLD_SECONDS} s; se omite`,
      }))
      return next
    }
    return null
  }

  private advancePathPastObstacle(obstacle: Obstacle): void {
    if (this.deliveryMission && this.resumeMode === 'RETORNO A BASE') {
      this.advanceDeliveryReturnPastObstacle(obstacle)
    } else if (this.deliveryMission) {
      this.advanceDeliveryApproachPastObstacle(obstacle)
    } else {
      this.advanceRouteIndexPastObstacle(obstacle)
    }
  }

  private evasionComplete(obstacle: Obstacle, routeDirection: THREE.Vector3): boolean {
    if (!this.hasClearedObstacle(obstacle, routeDirection)) return false
    if (this.resumeTarget === null) return true
    const block = this.resumePathBlockReason(this.resumeTarget)
    if (!block) return true
    // Una reincorporacion lejana puede cortar un edificio en linea recta aunque el
    // obstaculo ya quedo atras. La navegacion normal sigue la ruta, asi que ese caso
    // no debe agotar la evasion.
    const structureOnly = block === 'limite vertical' || block.startsWith('volumen de ') || block.startsWith('margen de ')
    if (structureOnly) {
      this.advancePathPastObstacle(obstacle)
      this.resumeTarget = this.nextPathPoint()
      return true
    }
    // El punto de reincorporacion puede quedar dentro del radio del obstaculo (por ejemplo,
    // el waypoint inmediatamente posterior al intruso). Se avanza la ruta hasta el primer
    // punto realmente libre y se comprueba la nueva trayectoria de reincorporacion.
    this.advancePathPastObstacle(obstacle)
    this.resumeTarget = this.nextPathPoint()
    if (this.resumeTarget === null) return true
    const nextBlock = this.resumePathBlockReason(this.resumeTarget)
    if (!nextBlock) return true
    return nextBlock === 'limite vertical' || nextBlock.startsWith('volumen de ') || nextBlock.startsWith('margen de ')
  }

  private evasionDirection(): THREE.Vector3 {
    const direction = this.resumeTarget
      ? this.resumeTarget.clone().sub(this.drone.position).setY(0).normalize()
      : new THREE.Vector3(1, 0, 0)
    if (direction.lengthSq() === 0) direction.set(1, 0, 0)
    return direction
  }

  private evasionExtents(obstacle: Obstacle, direction: THREE.Vector3, altitude: number): { lateral: number; forward: number } {
    const start = this.drone.position
    const right = new THREE.Vector3(direction.z, 0, -direction.x)
    let lateral = 0
    let forward = 0
    for (const hazard of obstacle.hazardPoints(0)) {
      const verticalGap = Math.abs(hazard.position.y - altitude)
      if (verticalGap > OBSTACLE_SAFETY_DISTANCE + hazard.radius + 0.4) continue
      const relative = hazard.position.clone().sub(start)
      const ahead = relative.dot(direction)
      const clearance = hazard.radius + OBSTACLE_SAFETY_DISTANCE
      if (ahead < -clearance) continue
      lateral = Math.max(lateral, Math.abs(relative.dot(right)) + clearance)
      forward = Math.max(forward, ahead + clearance)
    }
    return { lateral, forward }
  }

  private evasionGoal(direction: THREE.Vector3, passDistance: number, altitude: number): THREE.Vector3 {
    const start = this.drone.position
    const resume = this.resumeTarget
    const routeAltitude = THREE.MathUtils.clamp(resume?.y ?? altitude, 0.8, MAX_OPERATIONAL_ALTITUDE)
    const goal = start.clone().addScaledVector(direction, Math.max(10, passDistance + 2)).setY(routeAltitude)
    goal.x = THREE.MathUtils.clamp(goal.x, OPERATIONAL_BOUNDS.minX, OPERATIONAL_BOUNDS.maxX)
    goal.z = THREE.MathUtils.clamp(goal.z, OPERATIONAL_BOUNDS.minZ, OPERATIONAL_BOUNDS.maxZ)
    if (resume) {
      const ahead = resume.clone().sub(start).setY(0).dot(direction)
      // Solo se reincorpora al punto original si queda cerca del rodeo; saltar a un
      // objetivo lejano obliga a una recta que puede cruzar edificios al reanudar.
      const local = resume.distanceTo(goal) <= 14
      if (ahead > 1 && local && !structureContainsPosition(resume) && !this.blockedByObstacleAt(resume, 0)) {
        return resume.clone()
      }
    }
    return goal
  }

  private structureCornerWaypoint(
    structure: Structure,
    start: THREE.Vector3,
    end: THREE.Vector3,
    side: THREE.Vector3,
  ): THREE.Vector3 | null {
    const altitude = THREE.MathUtils.clamp(end.y, 0.8, MAX_OPERATIONAL_ALTITUDE)
    if (altitude > structure.height + STRUCTURE_TOP_MARGIN + 0.8) return null
    const xMin = structure.x - structure.width / 2 - EVASION_STRUCTURE_MARGIN
    const xMax = structure.x + structure.width / 2 + EVASION_STRUCTURE_MARGIN
    const zMin = structure.y - structure.depth / 2 - EVASION_STRUCTURE_MARGIN
    const zMax = structure.y + structure.depth / 2 + EVASION_STRUCTURE_MARGIN
    const corners = [
      new THREE.Vector3(xMin, altitude, zMin),
      new THREE.Vector3(xMin, altitude, zMax),
      new THREE.Vector3(xMax, altitude, zMin),
      new THREE.Vector3(xMax, altitude, zMax),
    ]
    const preferred = corners.filter((corner) =>
      (corner.x - structure.x) * side.x + (corner.z - structure.y) * side.z > 0.1)
    const pool = preferred.length > 0 ? preferred : corners
    let best = pool[0]
    let bestLength = Number.POSITIVE_INFINITY
    for (const corner of pool) {
      const length = start.distanceTo(corner) + corner.distanceTo(end)
      if (length < bestLength) {
        bestLength = length
        best = corner
      }
    }
    return best
  }

  private routeAroundStructures(start: THREE.Vector3, end: THREE.Vector3, side: THREE.Vector3): THREE.Vector3[] {
    const waypoints: THREE.Vector3[] = []
    let cursor = start.clone()
    for (let guard = 0; guard < 4; guard += 1) {
      const hit = structureHitAlongSegment(cursor, end, EVASION_STRUCTURE_SAFETY)
      if (!hit) break
      const corner = this.structureCornerWaypoint(hit.structure, cursor, end, side)
      if (!corner) break
      waypoints.push(corner)
      cursor = corner
      if (cursor.distanceTo(end) < 0.8) break
    }
    waypoints.push(end.clone())
    return waypoints
  }

  private expandWithStructureDetours(
    points: THREE.Vector3[],
    side: THREE.Vector3,
  ): THREE.Vector3[] {
    const expanded: THREE.Vector3[] = []
    let cursor = this.drone.position.clone()
    for (const point of points) {
      expanded.push(...this.routeAroundStructures(cursor, point, side))
      cursor = point
    }
    return expanded
  }

  private clearanceAt(point: THREE.Vector3, seconds: number): number {
    return this.hazardAssessment(point, seconds).clearance
  }

  private maneuverMetrics(
    candidate: EvasionCandidate,
    direction: THREE.Vector3,
  ): { score: number; clearance: number } | null {
    const start = this.drone.position.clone()
    const points = candidate.points.filter((point, index, list) =>
      index === 0 || point.distanceTo(list[index - 1]) > 0.05)
    if (points.length === 0) return null
    const startInsideSafety = structures.map((structure) =>
      this.isInsideStructure(start, structure, EVASION_STRUCTURE_SAFETY))
    const startClearance = this.hazardAssessment(start, 0).clearance
    const startsUnsafe = startClearance < OBSTACLE_SAFETY_DISTANCE
    let previous = start
    let elapsed = 0
    let length = 0
    let minClearance = PROXIMITY_MAX_DISTANCE
    let futureClearance = PROXIMITY_MAX_DISTANCE
    for (const point of points) {
      if (point.y < 0.8 - 1e-6 || point.y > MAX_OPERATIONAL_ALTITUDE + 1e-6) return null
      if (point.x < OPERATIONAL_BOUNDS.minX || point.x > OPERATIONAL_BOUNDS.maxX
        || point.z < OPERATIONAL_BOUNDS.minZ || point.z > OPERATIONAL_BOUNDS.maxZ) return null
      const segmentLength = previous.distanceTo(point)
      const steps = Math.max(2, Math.ceil(segmentLength / 0.9))
      for (let step = 1; step <= steps; step += 1) {
        const fraction = step / steps
        const sample = previous.clone().lerp(point, fraction)
        if (sample.y < 0.8 - 1e-6 || sample.y > MAX_OPERATIONAL_ALTITUDE + 1e-6) return null
        for (const [index, structure] of structures.entries()) {
          if (this.isInsideStructure(sample, structure, 0)) return null
          if (!startInsideSafety[index] && this.isInsideStructure(sample, structure, EVASION_STRUCTURE_SAFETY)) return null
        }
        const arrival = elapsed + segmentLength * fraction / EVASION_SPEED
        const assessment = this.hazardAssessment(sample, arrival)
        // Si el punto de partida ya esta dentro de la prediccion de seguridad, el primer
        // tramo arrastra esa carencia: se exige que la maniobra no empeore y que el final
        // quede libre, en lugar de descartar toda salida posible.
        if (assessment.clearance < 0.35) return null
        if (!startsUnsafe && assessment.violation) return null
        if (startsUnsafe && assessment.clearance < startClearance - 1) return null
        minClearance = Math.min(minClearance, assessment.clearance)
        if (arrival > 0.2) futureClearance = Math.min(futureClearance, assessment.clearance)
      }
      length += segmentLength
      elapsed += segmentLength / EVASION_SPEED
      previous = point
    }
    const final = points.at(-1)!
    const endAssessment = this.hazardAssessment(final, elapsed)
    if (endAssessment.violation) return null
    const routeAltitude = this.resumeTarget?.y ?? start.y
    const progress = final.clone().sub(start).setY(0).dot(direction)
    const rejoin = this.resumeTarget ? final.distanceTo(this.resumeTarget) : 0
    const safetyPenalty = Math.max(0, OBSTACLE_SAFETY_DISTANCE + 0.8 - this.actualObstacleDistance()) * 6
    const effectiveClearance = startsUnsafe ? futureClearance : minClearance
    const riskClearance = Math.min(effectiveClearance, endAssessment.clearance)
    const score = Math.min(riskClearance, 20) * 2
      + endAssessment.clearance * 0.8
      + progress * 0.85
      - length * 0.3
      - rejoin * 0.35
      - Math.abs(final.y - routeAltitude) * 0.12
      - safetyPenalty
    return { score, clearance: Math.min(effectiveClearance, endAssessment.clearance) }
  }

  private hoverMetrics(obstacle: Obstacle): { score: number; clearance: number } | null {
    const start = this.drone.position
    const current = this.obstacleDistanceFrom(start, obstacle)
    if (current < OBSTACLE_SAFETY_DISTANCE) return null
    const future = this.clearanceAt(start, EVASION_HOVER_SECONDS)
    if (future < OBSTACLE_SAFETY_DISTANCE || future < current + 0.4) return null
    return {
      score: Math.min(future, 20) * 1.4 - EVASION_HOVER_SECONDS - 3.5,
      clearance: future,
    }
  }

  private buildEvasionCandidates(obstacle: Obstacle, direction: THREE.Vector3): EvasionCandidate[] {
    const start = this.drone.position.clone()
    const candidates: EvasionCandidate[] = []
    const currentClearance = this.obstacleDistanceFrom(start, obstacle)
    const hazards = obstacle.hazardPoints(0)
    const minHazardAltitude = Math.min(...hazards.map((hazard) => hazard.position.y))
    const maxHazardAltitude = Math.max(...hazards.map((hazard) => hazard.position.y))
    const ascendAltitude = Math.min(MAX_OPERATIONAL_ALTITUDE, Math.max(start.y + 3, maxHazardAltitude + EVASION_VERTICAL_CLEARANCE))
    const descendAltitude = Math.max(0.8, Math.min(start.y - 3, minHazardAltitude - EVASION_VERTICAL_CLEARANCE))
    const altitudeOptions: { label: string; altitude: number }[] = [{ label: '', altitude: start.y }]
    if (ascendAltitude > start.y + 0.4) altitudeOptions.push({ label: ' con ascenso', altitude: ascendAltitude })
    if (descendAltitude < start.y - 0.4) altitudeOptions.push({ label: ' con descenso', altitude: descendAltitude })
    const rightSide = new THREE.Vector3(direction.z, 0, -direction.x)
    const sideOptions = [
      { label: 'izquierdo', side: rightSide.clone().negate() },
      { label: 'derecho', side: rightSide },
    ]

    for (const { label: altitudeLabel, altitude } of altitudeOptions) {
      const extents = this.evasionExtents(obstacle, direction, altitude)
      const baseOffset = THREE.MathUtils.clamp(Math.max(extents.lateral, 5.5), 5.5, 16)
      const passDistance = Math.max(9, extents.forward + 4)
      const goal = this.evasionGoal(direction, passDistance, altitude)
      const approachDistance = THREE.MathUtils.clamp(passDistance * 0.35, 2, 5)
      for (const { label: sideLabel, side } of sideOptions) {
        const offsets = [baseOffset]
        if (baseOffset + 4 <= 20) offsets.push(baseOffset + 4)
        if (baseOffset + 8 <= 24) offsets.push(baseOffset + 8)
        for (const offset of offsets) {
          const lateral = side.clone().multiplyScalar(offset)
          const near = start.clone().add(lateral).addScaledVector(direction, approachDistance).setY(altitude)
          const past = start.clone().add(lateral).addScaledVector(direction, passDistance).setY(altitude)
          const points = this.expandWithStructureDetours([near, past, goal], side)
          candidates.push({ name: `desvio ${sideLabel} ${offset.toFixed(0)} m${altitudeLabel}`, points })
          if (offset === baseOffset) {
            const lateralNow = start.clone().add(lateral).setY(altitude)
            candidates.push({
              name: `desvio progresivo ${sideLabel}${altitudeLabel}`,
              points: this.expandWithStructureDetours([lateralNow, near, past, goal], side),
            })
          }
        }
      }
    }

    const verticals = [
      { label: 'ascenso compensatorio', altitude: ascendAltitude },
      { label: 'descenso controlado', altitude: descendAltitude },
    ].filter(({ altitude }) => Math.abs(altitude - start.y) > 0.4)
    for (const { label, altitude } of verticals) {
      const extents = this.evasionExtents(obstacle, direction, altitude)
      const passDistance = Math.max(9, extents.forward + 4)
      const goal = this.evasionGoal(direction, passDistance, altitude)
      const verticalPoint = new THREE.Vector3(start.x, altitude, start.z)
      const forwardPoint = start.clone().addScaledVector(direction, passDistance).setY(altitude)
      for (const { label: sideLabel, side } of sideOptions) {
        candidates.push({
          name: `${label} (${sideLabel})`,
          points: this.expandWithStructureDetours([verticalPoint, forwardPoint, goal], side),
        })
      }
    }

    if (currentClearance < OBSTACLE_SAFETY_DISTANCE + 0.5) {
      const hazard = this.nearestHazard(obstacle)
      const away = this.awayFromHazard(start, hazard, direction)
      const retreatDistance = Math.max(6, OBSTACLE_SAFETY_DISTANCE + 2 - currentClearance)
      const retreat = start.clone().addScaledVector(away, retreatDistance).setY(start.y)
      candidates.push({ name: 'retirada corta', points: [retreat] })
      const extents = this.evasionExtents(obstacle, direction, start.y)
      const passDistance = Math.max(9, extents.forward + 4)
      const goal = this.evasionGoal(direction, passDistance, start.y)
      candidates.push({
        name: 'retirada y rodeo',
        points: this.expandWithStructureDetours([retreat, goal], away),
      })
    }

    if (!this.evasionHovered && obstacle.id !== 'intruso_estatico' && currentClearance >= OBSTACLE_SAFETY_DISTANCE) {
      candidates.push({ name: 'espera breve de cruce', points: [], hoverSeconds: EVASION_HOVER_SECONDS })
    }
    return candidates
  }

  private planEvasion(obstacle: Obstacle, direction: THREE.Vector3): EvasionCandidate[] {
    const evaluated: EvasionCandidate[] = []
    for (const candidate of this.buildEvasionCandidates(obstacle, direction)) {
      const metrics = candidate.hoverSeconds
        ? this.hoverMetrics(obstacle)
        : this.maneuverMetrics(candidate, direction)
      if (!metrics) continue
      evaluated.push({ ...candidate, score: metrics.score, clearance: metrics.clearance })
    }
    evaluated.sort((first, second) => (second.score ?? -Infinity) - (first.score ?? -Infinity))
    const hover = evaluated.find((candidate) => candidate.hoverSeconds)
    const maneuver = evaluated.find((candidate) => candidate.points.length > 0)
    if (hover && maneuver && (hover.score ?? -Infinity) > (maneuver.score ?? -Infinity) + 2) {
      return [hover, ...evaluated.filter((candidate) => candidate !== hover)]
    }
    return evaluated
  }

  private awayFromHazard(point: THREE.Vector3, hazard: HazardPoint, fallback: THREE.Vector3): THREE.Vector3 {
    const away = point.clone().sub(hazard.position).setY(0)
    if (away.lengthSq() < 0.001) away.copy(fallback).negate()
    return away.normalize()
  }

  private logAction(action: string, cause: string): void {
    window.dispatchEvent(new CustomEvent('dronsense-log', { detail: `ACCION: ${action} | CAUSA: ${cause}` }))
  }

  private obstacleType(): string {
    const obstacle = this.nearestObstacle()
    if (!obstacle) return 'ninguno'
    if (this.obstacleDistanceFrom(this.drone.position, obstacle) > OBSTACLE_DETECTION_DISTANCE) return 'ninguno'
    return this.proximitySensorValid() ? obstacle.tipo : 'desconocido'
  }

  private obstacleRiskPercent(): number {
    const obstacle = this.nearestObstacle()
    if (!obstacle) return 0
    const distance = this.obstacleDistanceFrom(this.drone.position, obstacle)
    if (distance >= OBSTACLE_DETECTION_DISTANCE) return 0
    const span = OBSTACLE_DETECTION_DISTANCE - OBSTACLE_SAFETY_DISTANCE
    return Math.round(THREE.MathUtils.clamp((OBSTACLE_DETECTION_DISTANCE - distance) / span * 100, 0, 100))
  }

  private assertNavigationAccess(owner: NavigationOwner): void {
    if (this.linkContingencyRunning && owner === 'dsl') {
      throw new Error('Contingencia automatica en curso; navegacion del programa suspendida')
    }
  }

  private async goTo(point: Point, mode = 'TRAYECTORIA', owner: NavigationOwner = 'dsl'): Promise<void> {
    // Las maniobras internas del DSL tambien deben quedar suspendidas durante el
    // mando manual; el mundo fisico sigue corriendo con el dron en hover.
    if (owner === 'dsl' && this.operatorControl) {
      while (this.operatorControl) await new Promise((resolve) => window.setTimeout(resolve, 80))
    }
    if (owner === 'dsl' && this.missionClosedByOperator) throw new Error('Mision finalizada por el operador')
    this.assertNavigationAccess(owner)
    if (point.z > MAX_OPERATIONAL_ALTITUDE) {
      this.envelopeViolations += 1
      this.logAction('orden rechazada', `techo operativo ${MAX_OPERATIONAL_ALTITUDE} m`)
      throw new Error(`Objetivo sobre el techo operativo de ${MAX_OPERATIONAL_ALTITUDE} m`)
    }
    if (owner === 'dsl' && this.operatorControl && this.battery < BATTERY_CRITICAL_PERCENT) {
      this.envelopeViolations += 1
      this.logAction('orden rechazada', `bateria ${this.battery.toFixed(0)}% bajo el minimo ${BATTERY_CRITICAL_PERCENT}%`)
      throw new Error(`Envelope: bateria ${this.battery.toFixed(0)}% por debajo del minimo operativo de ${BATTERY_CRITICAL_PERCENT}%`)
    }
    const destination = worldPosition(point)
    const destinationStructure = structureContainsPosition(destination)
    if (destinationStructure) {
      this.logAction('orden rechazada', `destino dentro de ${destinationStructure.name}`)
      throw new Error(`Destino bloqueado por ${destinationStructure.name}`)
    }
    if (!structureContainsPosition(this.drone.position)) {
      const structureHit = structureHitAlongSegment(this.drone.position, destination)
      if (structureHit) {
        this.logAction('orden rechazada', `trayectoria bloqueada por ${structureHit.structure.name}`)
        throw new Error(`Trayectoria bloqueada por ${structureHit.structure.name}`)
      }
    }
    const generation = this.navigationGeneration
    this.currentMode = mode
    this.airborne = true
    this.routeTargetActive = false
    this.routeTargetReached = false
    this.target = destination
    await new Promise<void>((resolve) => {
      this.targetResolver = resolve
    })
    if (generation !== this.navigationGeneration) throw new Error('Movimiento cancelado por una nueva orden de seguridad')
  }

  private cancelCurrentMove(): void {
    this.navigationGeneration += 1
    this.target = null
    this.routeTargetActive = false
    this.routeTargetReached = false
    this.resumeTarget = null
    this.resumeMode = null
    this.resumeTargetIsWaypoint = false
    this.avoidingIntruder = false
    this.evasionAttempts = 0
    this.evasionTargetObstacle = null
    this.evasionLegInterrupted = false
    this.evasionHovered = false
    this.speed = 0
    this.targetResolver?.()
    this.targetResolver = null
  }

  private measureLoopDistance(points: THREE.Vector3[]): number {
    let distance = 0
    for (let index = 1; index < points.length; index += 1) distance += points[index - 1].distanceTo(points[index])
    if (points.length > 1) distance += points.at(-1)!.distanceTo(points[0])
    return Math.max(distance, 1)
  }

  private distanceAlongPath(path: Point[]): number {
    if (path.length === 0) return 0
    let distance = this.drone.position.distanceTo(worldPosition(path[0]))
    for (let index = 1; index < path.length; index += 1) {
      distance += worldPosition(path[index - 1]).distanceTo(worldPosition(path[index]))
    }
    return distance
  }

  private baseReturnEnergyRequired(): number {
    return this.distanceAlongPath(this.returnPathToBase()) * BATTERY_PERCENT_PER_LAP / this.referenceLoopDistance + BATTERY_RETURN_MARGIN
  }

  private returnPathToBase(): Point[] {
    if (this.deliveryMission && this.payloadReleased) return deliveryReturnRoute
    let nearestIndex = 1
    let nearestDistance = Number.POSITIVE_INFINITY
    for (let index = 1; index < this.routeWorld.length; index += 1) {
      const distance = this.drone.position.distanceTo(this.routeWorld[index])
      if (distance < nearestDistance) {
        nearestDistance = distance
        nearestIndex = index
      }
    }
    if (nearestIndex >= route.length - 2) return [baseLandingPoint]
    return [...route.slice(1, nearestIndex + 1).reverse(), baseLandingPoint]
  }

  private async waitSimSeconds(seconds: number): Promise<void> {
    await new Promise<void>((resolve) => {
      this.sleepers.push({ wakeAt: this.simClock + Math.max(0, seconds), resolve })
    })
  }

  async tick(): Promise<void> {
    while (this.paused || this.operatorControl) await new Promise((resolve) => window.setTimeout(resolve, 80))
    if (this.missionClosedByOperator) throw new Error('Mision finalizada por el operador')
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  }

  async invoke(name: string, args: RuntimeValue[], owner: NavigationOwner = 'dsl'): Promise<RuntimeValue | void> {
    if (owner === 'dsl' && this.operatorControl) {
      while (this.operatorControl) await new Promise((resolve) => window.setTimeout(resolve, 80))
    }
    if (owner === 'dsl' && this.missionClosedByOperator) throw new Error('Mision finalizada por el operador')
    const state = this.snapshot()
    switch (name) {
      case 'armar_motores':
        if (state.battery < 5) throw new Error('Bateria insuficiente para armar motores')
        if (this.environment.windSpeed > WIND_TAKEOFF_LIMIT) throw new Error(`Viento fuera de limite: ${this.environment.windSpeed.toFixed(1)} m/s (maximo ${WIND_TAKEOFF_LIMIT} m/s)`)
        this.motorsArmed = true
        this.currentMode = 'ARMADO'
        return
      case 'despegar': {
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        if (!this.motorsArmed) throw new Error('No se puede despegar con motores desarmados')
        if (this.environment.windSpeed > WIND_TAKEOFF_LIMIT) throw new Error(`Viento fuera de limite: ${this.environment.windSpeed.toFixed(1)} m/s (maximo ${WIND_TAKEOFF_LIMIT} m/s)`)
        const altitude = args[0] as Quantity
        if (altitude.unit !== 'm') throw new Error('La altitud de despegue requiere metros')
        if (altitude.value > MAX_OPERATIONAL_ALTITUDE) {
          this.envelopeViolations += 1
          this.logAction('orden rechazada', `despegue sobre el techo operativo ${MAX_OPERATIONAL_ALTITUDE} m`)
          throw new Error(`El despegue supera el techo operativo de ${MAX_OPERATIONAL_ALTITUDE} m`)
        }
        await this.goTo({ x: state.x, y: state.y, z: altitude.value }, 'ASCENSO')
        return
      }
      case 'mover_a': {
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        if (!this.motorsArmed) throw new Error('No se puede mover con motores desarmados')
        const destination = pointFromValues(args)
        const usesDeliveryApproach = this.deliveryMission && !this.payloadReleased
          && Math.hypot(destination.x - deliveryPoint.x, destination.y - deliveryPoint.y) <= DELIVERY_DESTINATION_RADIUS
        if (!usesDeliveryApproach) {
          await this.goTo(destination, 'NAVEGACION', owner)
          if (this.resumeTarget) return
          this.waypoint += 1
          return
        }
        if (Math.abs(destination.z - DELIVERY_HOVER_ALTITUDE) > 0.01) {
          window.dispatchEvent(new CustomEvent('dronsense-log', {
            detail: `Aproximacion de entrega: altitud de hover fija ${DELIVERY_HOVER_ALTITUDE} m (solicitada ${destination.z.toFixed(1)} m)`,
          }))
        }
        const legs = [...deliveryApproach, { x: deliveryPoint.x, y: deliveryPoint.y, z: DELIVERY_HOVER_ALTITUDE }]
        for (let index = this.deliveryApproachIndex; index < legs.length; index += 1) {
          await this.goTo(legs[index], 'NAVEGACION', owner)
          if (this.resumeTarget) return
          this.deliveryApproachIndex = Math.min(index + 1, deliveryApproach.length)
          if (this.faults.has('proximity')) throw new Error('Sensor degradado durante la aproximacion; cancelar entrega')
          if (this.deliveryMission && this.battery < BATTERY_CRITICAL_PERCENT) throw new Error('Bateria critica durante la aproximacion; iniciar contingencia')
        }
        this.waypoint += 1
        return
      }
      case 'avanzar_al_siguiente_punto': {
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        if (this.resumeTarget) return
        if (this.deliveryMission) {
          const isReturn = this.currentMode === 'RETORNO A BASE' || this.payloadReleased
          const path = isReturn ? deliveryReturnRoute : deliveryApproach
          const index = isReturn ? this.deliveryReturnIndex : this.deliveryApproachIndex
          const point = path[index]
          const nextTarget = point
            ? worldPosition(point)
            : isReturn
              ? worldPosition(baseLandingPoint)
              : worldPosition({ x: deliveryPoint.x, y: deliveryPoint.y, z: DELIVERY_HOVER_ALTITUDE })
          const arrived = this.routeTargetReached || this.drone.position.distanceTo(nextTarget) < 0.8
          this.routeTargetReached = false
          this.target = nextTarget
          this.routeTargetActive = true
          this.currentMode = isReturn ? 'RETORNO A BASE' : 'NAVEGACION'
          if (arrived) {
            if (isReturn) this.deliveryReturnIndex = Math.min(deliveryReturnRoute.length, this.deliveryReturnIndex + 1)
            else if (this.deliveryApproachIndex < deliveryApproach.length) this.deliveryApproachIndex += 1
          }
          return
        }
        const target = route[this.routeIndex]
        if (target) {
          const arrived = this.routeTargetReached
            || this.drone.position.distanceTo(worldPosition(target)) < 0.8
          this.routeTargetReached = false
          if (arrived) {
            if (this.routeIndex < route.length - 1) {
              this.routeIndex += 1
              this.waypoint = Math.max(this.waypoint, this.routeIndex - 1)
            } else {
              this.loopComplete = true
            }
          }
          this.target = worldPosition(route[this.routeIndex])
          this.routeTargetActive = true
          this.currentMode = 'PATRULLA'
        }
        return
      }
      case 'ascenso_compensatorio': {
        this.assertNavigationAccess(owner)
        const obstacle = this.nearestObstacle()
        this.evasionHovered = false
        // Histéresis: si ya hay una reincorporacion registrada, el obstaculo se sigue
        // considerando detectado hasta superar el umbral con margen. Sin esto, el
        // empuje del viento sobre el limite de 6.5 m cancela la evasion una y otra vez.
        const stickyDetection = this.resumeTarget !== null && obstacle !== null
          && obstacle.activo && obstacle.visible && obstacle.detectable
          && this.obstacleDistanceFrom(this.drone.position, obstacle) <= OBSTACLE_DETECTION_DISTANCE + EVASION_CLEAR_MARGIN
        if (!obstacle || (!this.obstacleWithinDetection(obstacle) && !stickyDetection)) {
          this.evasionSucceeded = true
          this.evasionTargetObstacle = null
          if (this.resumeTarget) {
            this.resumePendingNavigation()
          } else {
            this.currentMode = 'EVASION COMPLETADA'
            window.dispatchEvent(new CustomEvent('dronsense-log', {
              detail: 'Sin obstaculo geometrico dentro de 6.5 m; lectura de proximidad descartada y avance normal',
            }))
          }
          return
        }
        if (this.faults.has('proximity')) {
          this.evasionSucceeded = false
          window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'Evasion no disponible: sensor de proximidad invalido' }))
          return
        }
        if (!this.resumeTarget) {
          const candidate = this.target ?? this.nextPathPoint()
          if (candidate && this.drone.position.distanceTo(candidate) > 0.8) {
            this.resumeTarget = candidate.clone()
            this.resumeTargetIsWaypoint = !this.deliveryMission && (this.routeTargetActive || this.target === null)
            this.resumeMode = this.currentMode === 'PATRULLA' || this.currentMode === 'NAVEGACION' || this.currentMode === 'RETORNO A BASE'
              ? this.currentMode
              : this.deliveryMission
                ? this.payloadReleased ? 'RETORNO A BASE' : 'NAVEGACION'
                : 'PATRULLA'
          }
          this.target = null
          this.currentMode = 'PREPARACION DE EVASION'
          this.speed = EVASION_APPROACH_SPEED
          window.dispatchEvent(new CustomEvent('dronsense-log', {
            detail: this.resumeTarget
              ? `Evasion iniciada; prediccion ${this.predictionSummary(obstacle)}; reincorporacion registrada`
              : `Evasion iniciada sin punto de reincorporacion; prediccion ${this.predictionSummary(obstacle)}`,
          }))
        }
        // Si el intruso aparece cuando el waypoint ya esta practicamente alcanzado, la
        // reincorporacion queda a menos de un metro y no existe direccion de avance: el
        // plan se rechaza y el dron reintenta en el mismo punto. Se avanza la ruta al
        // siguiente waypoint para que el desvio tenga un destino real.
        if (this.resumeTarget && this.resumeTargetIsWaypoint
          && this.routeIndex < this.routeWorld.length - 1
          && this.routeWorld[this.routeIndex].distanceTo(this.resumeTarget) < 0.6
          && this.drone.position.distanceTo(this.resumeTarget) < 1.2) {
          this.routeIndex += 1
          this.waypoint = Math.max(this.waypoint, this.routeIndex - 1)
          const next = this.nextPathPoint()
          if (next) {
            this.resumeTarget = next
            window.dispatchEvent(new CustomEvent('dronsense-log', {
              detail: 'Punto de reincorporacion ya alcanzado; se continua al siguiente waypoint antes de esquivar',
            }))
          }
        }
        // Un intruso estatico junto al waypoint de reincorporacion obliga a que la
        // maniobra vuelva hacia el obstaculo (o lo deje detras en la ruta), de modo
        // que no existe plan valido ni reincorporacion que cierre la evasion. Se
        // omite el punto cuando queda dentro del rango de deteccion, igual que hace
        // el avance de ruta al completar una evasion.
        const resume = this.resumeTarget
        const resumeInIntruderRange = resume !== null && obstacle.id === 'intruso_estatico'
          && this.resumeTargetIsWaypoint
          && this.obstacleDistanceFrom(resume, obstacle) < OBSTACLE_DETECTION_DISTANCE
        if (resume && (this.coveredByObstacle(resume, obstacle) || resumeInIntruderRange)) {
          const resolved = await this.resolveCoveredWaypoint(obstacle, resume, owner)
          if (!resolved) {
            this.avoidingIntruder = false
            this.evasionTargetObstacle = null
            this.evasionSucceeded = false
            this.resumeTarget = null
            this.resumeMode = null
            this.speed = 0
            this.currentMode = 'EVASION AGOTADA'
            window.dispatchEvent(new CustomEvent('dronsense-log', {
              detail: `Ruta bloqueada: ${this.obstacleLabel(obstacle)} cubre el unico punto de paso y no hay alternativa segura`,
            }))
            return
          }
          this.resumeTarget = resolved
        }
        if (obstacle.tipo === 'grua') {
          const deliveryCaution = this.deliveryMission && !this.payloadReleased
            && Math.hypot(this.drone.position.x - deliveryPoint.x, this.drone.position.z - deliveryPoint.y) <= CRANE_DELIVERY_CAUTION_DISTANCE
          const planAvailable = this.validEvasionPlan(obstacle, this.evasionDirection())
          if (deliveryCaution || !planAvailable) {
            const waitResult = await this.hoverForCrane(obstacle)
            if (waitResult === 'cleared') {
              this.evasionSucceeded = true
              this.evasionTargetObstacle = null
              this.resumePendingNavigation()
              return
            }
            if (waitResult === 'timeout') {
              this.avoidingIntruder = false
              this.evasionTargetObstacle = null
              this.resumeTarget = null
              this.resumeMode = null
              this.evasionSucceeded = false
              this.currentMode = 'EVASION AGOTADA'
              this.speed = 0
              window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'Grua sin paso seguro: espera agotada; plan seguro requerido' }))
              return
            }
          }
        }
        this.evasionSucceeded = false
        this.evasionAttemptsTotal += 1
        this.avoidingIntruder = true
        this.evasionTargetObstacle = obstacle
        this.evasionCheckAt = this.simClock
        while (this.evasionAttempts < this.evasionAttemptLimit) {
          const direction = this.evasionDirection()
          if (this.evasionComplete(obstacle, direction)) break
          // Cada intento reevalua con la posicion actual, la prediccion vigente
          // y las esquinas de los edificios cercanos.
          const plan = this.planEvasion(obstacle, direction)[0]
          if (!plan) {
            window.dispatchEvent(new CustomEvent('dronsense-log', {
              detail: 'Sin maniobra segura que respete separacion, edificios y techo operativo',
            }))
            break
          }
          this.evasionAttempts += 1
          const metrics = plan.clearance !== undefined && plan.score !== undefined
            ? ` · separacion prevista ${plan.clearance.toFixed(1)} m · costo ${plan.score.toFixed(1)}`
            : ''
          window.dispatchEvent(new CustomEvent('dronsense-log', {
            detail: `Intento ${this.evasionAttempts}/${this.evasionAttemptLimit}: ${plan.name}${metrics}`,
          }))
          if (plan.hoverSeconds) {
            this.evasionHovered = true
            this.target = null
            this.speed = 0
            this.currentMode = 'EVASION / ESPERA BREVE'
            window.dispatchEvent(new CustomEvent('dronsense-log', {
              detail: `Prediccion: cruce inmediato; espera breve de ${plan.hoverSeconds.toFixed(1)} s antes de recalcular`,
            }))
            await this.waitSimSeconds(plan.hoverSeconds)
            continue
          }
          let interrupted = false
          for (const point of plan.points) {
            this.evasionLegInterrupted = false
            this.evasionCheckAt = this.simClock
            await this.goTo({ x: point.x, y: point.z, z: point.y }, `EVASION / ${plan.name.toUpperCase()}`, owner)
            if (this.evasionLegInterrupted) {
              interrupted = true
              break
            }
          }
          if (interrupted) continue
        }
        this.avoidingIntruder = false
        this.evasionTargetObstacle = null
        const finalDirection = this.evasionDirection()
        if (!this.evasionComplete(obstacle, finalDirection)) {
          this.currentMode = 'EVASION AGOTADA'
          const obstacleDistance = this.obstacleDistanceFrom(this.drone.position, obstacle).toFixed(1)
          const rejoinDistance = this.resumeTarget
            ? this.drone.position.distanceTo(this.resumeTarget).toFixed(1)
            : 'sin punto'
          const rejoinBlocked = this.resumeTarget ? this.resumePathBlocked(this.resumeTarget) : false
          window.dispatchEvent(new CustomEvent('dronsense-log', {
            detail: `Fallo de evasion: ${this.evasionAttempts}/${this.evasionAttemptLimit} intentos · obstaculo a ${obstacleDistance} m · reincorporacion a ${rejoinDistance} m${rejoinBlocked ? ' bloqueada' : ''}`,
          }))
        } else {
          this.advancePathPastObstacle(obstacle)
          this.currentMode = 'EVASION COMPLETADA'
          this.evasionSucceeded = true
          this.evasionSuccessTotal += 1
          this.evasionAttempts = 0
          window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'Evasion completada; ruta libre y velocidad normal recuperada' }))
        }
        this.resumeTarget = null
        this.resumeMode = null
        this.resumeTargetIsWaypoint = false
        return
      }
      case 'aterrizar_seguro': {
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        const landing = this.drone.position.clone().setY(0.8)
        const landingBlock = this.landingBlockReason(landing)
        if (landingBlock) {
          this.logAction('orden rechazada', `aterrizaje sobre ${landingBlock}`)
          throw new Error(`Aterrizaje bloqueado por ${landingBlock}`)
        }
        this.currentMode = 'ATERRIZAJE'
        this.target = landing
        await new Promise<void>((resolve) => {
          this.targetResolver = resolve
        })
        this.airborne = false
        this.motorsArmed = false
        this.currentMode = 'EN ESPERA'
        return
      }
      case 'activar_retorno_base':
      case 'retornar_base':
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        await this.returnToBase(owner)
        return
      case 'iniciar_nuevo_ciclo':
        this.assertNavigationAccess(owner)
        await this.startNewCycle()
        return
      case 'desarmar_motores':
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        this.motorsArmed = false
        if (!this.airborne) this.currentMode = 'EN ESPERA'
        return
      case 'leer_altitud':
        return quantity(this.drone.position.y, 'm')
      case 'leer_bateria':
        return quantity(this.battery, '%')
      case 'leer_temperatura':
        return quantity(this.temperature, 'C')
      case 'temperatura_alta':
        return this.temperature > TEMPERATURE_POWER_LIMIT
      case 'leer_yaw':
        return quantity(THREE.MathUtils.radToDeg(this.drone.rotation.y), 'deg')
      case 'leer_pitch':
        return quantity(THREE.MathUtils.radToDeg(this.drone.rotation.x), 'deg')
      case 'leer_roll':
        return quantity(THREE.MathUtils.radToDeg(this.drone.rotation.z), 'deg')
      case 'leer_velocidad':
        return quantity(this.speed, 'm_s')
      case 'calidad_gnss':
        return quantity(this.environment.gnssQuality, '%')
      case 'viento_velocidad':
        return quantity(this.environment.windSpeed, 'm_s')
      case 'viento_direccion':
        return quantity(this.environment.windDirection, 'deg')
      case 'confianza_sensor':
        return quantity(this.proximitySensorValid() ? this.environment.proximityConfidence : 0, '%')
      case 'tipo_obstaculo':
        return this.obstacleType()
      case 'riesgo_obstaculo':
        return quantity(this.obstacleRiskPercent(), '%')
      case 'motores_armados':
        return this.motorsArmed
      case 'en_suelo':
        return !this.airborne
      case 'distancia_obstaculo':
        return quantity(this.readObstacleDistance(), 'm')
      case 'liberar_carga': {
        this.assertNavigationAccess(owner)
        if (this.faults.has('proximity') || this.readObstacleDistance() < OBSTACLE_SAFETY_DISTANCE) throw new Error('Carga bloqueada: proximidad insegura o lectura invalida')
        const horizontalDistance = Math.hypot(this.drone.position.x - deliveryPoint.x, this.drone.position.z - deliveryPoint.y)
        if (horizontalDistance > 1.75) throw new Error('La liberacion requiere estar sobre la plataforma de entrega')
        await this.depositPackage()
        return
      }
      case 'registrar_evento':
        window.dispatchEvent(new CustomEvent('dronsense-log', { detail: String(args[0]) }))
        return
      case 'bateria_alcanza': {
        const target = String(args[0])
        const safeCheckpointIndex = target === 'punto_espera' ? this.nearestReachableCheckpoint() : -1
        if (target === 'punto_espera' && safeCheckpointIndex < 0) return false
        const destination = target === 'base'
          ? this.routeWorld[0]
          : target === 'punto_espera'
            ? this.checkpointWorld[safeCheckpointIndex]
            : this.currentCheckpoint()
        const estimatedPercent = target === 'base'
          ? this.baseReturnEnergyRequired()
          : this.energyRequired(this.drone.position.distanceTo(destination))
        return this.battery >= estimatedPercent
      }
      case 'existe_punto_clave_alcanzable':
        return this.nearestReachableCheckpoint() !== -1
      case 'seleccionar_punto_clave':
        this.selectedCheckpoint = this.nearestReachableCheckpoint()
        return
      case 'punto_clave_x': return quantity(checkpoints[this.selectedCheckpoint]?.x ?? 0, 'm')
      case 'punto_clave_y': return quantity(checkpoints[this.selectedCheckpoint]?.y ?? 0, 'm')
      case 'punto_clave_z': return quantity(checkpoints[this.selectedCheckpoint]?.z ?? 0, 'm')
      case 'existe_zona_emergencia_alcanzable':
        return this.isSafeLandingSite(emergencyZone)
          && !structureHitAlongSegment(this.drone.position, this.emergencyWorld)
          && this.battery >= this.energyRequired(this.drone.position.distanceTo(this.emergencyWorld))
      case 'seleccionar_zona_emergencia': return
      case 'zona_emergencia_x': return quantity(emergencyZone.x, 'm')
      case 'zona_emergencia_y': return quantity(emergencyZone.y, 'm')
      case 'zona_emergencia_z': return quantity(emergencyZone.z, 'm')
      case 'sensores_validos': return this.sensoresValidos()
      case 'enlace_activo': return this.linkActive
      case 'evasion_completada': return this.evasionSucceeded
      case 'ruta_bloqueada':
        return this.obstacleCloseReads >= ROUTE_BLOCKED_READS || this.currentMode === 'EVASION AGOTADA'
      case 'condicion_adversa_persistente':
        return this.adverseSince !== null && this.simClock - this.adverseSince >= ADVERSE_PERSISTENCE_SECONDS
      case 'objetivo_alcanzable': {
        if (this.deliveryMission) {
          const horizontalDistance = Math.hypot(this.drone.position.x - deliveryPoint.x, this.drone.position.z - deliveryPoint.y)
          return !this.faults.has('proximity')
            && this.battery > BATTERY_CRITICAL_PERCENT
            && horizontalDistance <= 1.75
            && Math.abs(this.drone.position.y - DELIVERY_HOVER_ALTITUDE) <= 0.6
        }
        return !this.faults.has('proximity') && this.battery > BATTERY_CRITICAL_PERCENT
      }
      case 'ruta_completada': {
        if (this.routeIndex < route.length - 1) return false
        if (!this.loopComplete && this.drone.position.distanceTo(this.routeWorld.at(-1)!) >= 1) return false
        this.completedLaps += 1
        this.routeIndex = 1
        this.waypoint = 0
        this.loopComplete = false
        this.routeTargetActive = false
        this.routeTargetReached = false
        return true
      }
      case 'ir_a_punto_espera_seguro':
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        this.selectedCheckpoint = this.nearestReachableCheckpoint()
        if (this.selectedCheckpoint < 0) throw new Error('No hay punto clave alcanzable')
        if (!this.isSafeLandingSite(checkpoints[this.selectedCheckpoint])) throw new Error('El punto de espera no es una zona segura de aterrizaje')
        await this.goTo(checkpoints[this.selectedCheckpoint], 'PUNTO DE ESPERA', owner)
        return
      case 'ir_a_zona_segura':
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        if (!this.isSafeLandingSite(emergencyZone)) throw new Error('La zona de emergencia no es segura para aterrizar')
        if (this.battery < this.energyRequired(this.drone.position.distanceTo(this.emergencyWorld))) {
          throw new Error('La zona segura predefinida no es alcanzable con la reserva actual')
        }
        await this.goTo(emergencyZone, 'ZONA SEGURA', owner)
        return
      case 'mantener_posicion_segura':
        this.assertNavigationAccess(owner)
        this.noteLinkAction()
        this.target = null
        this.speed = 0
        this.currentMode = 'RETENCION SEGURA'
        this.motorsArmed = this.airborne
        return
      case 'esperar': {
        const durationArg = args[0] as Quantity
        if (durationArg.unit !== 's') throw new Error('esperar requiere segundos (s)')
        if (durationArg.value < 0) throw new Error('El tiempo de espera no puede ser negativo')
        await new Promise<void>((resolve) => {
          this.sleepers.push({ wakeAt: this.simClock + durationArg.value, resolve })
        })
        return
      }
      default:
        throw new Error(`Primitiva no implementada: ${name}`)
    }
  }

  private async returnToBase(owner: NavigationOwner = 'dsl'): Promise<void> {
    this.assertNavigationAccess(owner)
    const returnPath = this.returnPathToBase()
    const isDeliveryReturn = this.deliveryMission && this.payloadReleased
    for (let index = isDeliveryReturn ? this.deliveryReturnIndex : 0; index < returnPath.length; index += 1) {
      const point = returnPath[index]
      await this.goTo(point, 'RETORNO A BASE', owner)
      if (isDeliveryReturn) this.deliveryReturnIndex = index + 1
      if (this.resumeTarget) {
        await this.invoke('ascenso_compensatorio', [], owner)
        if (!this.evasionSucceeded) {
          this.currentMode = 'EVASION AGOTADA'
          throw new Error('Retorno a base interrumpido: evasion agotada')
        }
        const obstacle = this.nearestObstacle()
        if (obstacle) this.advanceDeliveryReturnPastObstacle(obstacle)
        index = this.deliveryReturnIndex - 1
      }
    }
    this.deliveryReturnIndex = 0
    await this.goTo(baseLandingPoint, 'ATERRIZAJE EN BASE', owner)
    this.airborne = false
    this.motorsArmed = false
    this.currentMode = 'BASE'
  }

  private async startNewCycle(): Promise<void> {
    if (this.deliveryMission) this.deliveryApproachIndex = 0
    if (this.deliveryMission && this.payloadReleased) {
      this.payloadReleased = false
      if (this.deliveredPackage) {
        this.scene.remove(this.deliveredPackage)
        this.deliveredPackage = null
      }
      this.resetDeliveryAnimation()
      if (!this.cargoPackage) this.cargoPackage = this.createPackage()
      if (this.cargoPackage.parent !== this.drone) this.drone.add(this.cargoPackage)
      this.cargoPackage.visible = true
      this.cargoPackage.position.set(0, -0.37, 0)
      this.cargoPackage.rotation.set(0, 0, 0)
      this.cargoPackage.scale.setScalar(1)
    }
    this.motorsArmed = true
    this.airborne = true
    await this.goTo({ x: baseLandingPoint.x, y: baseLandingPoint.y, z: 8 }, 'NUEVO CICLO / DESPEGUE')
    this.currentMode = 'NUEVO CICLO DE ENTREGA'
  }

  private currentCheckpoint(): THREE.Vector3 {
    return this.checkpointWorld[this.nearestReachableCheckpoint() === -1 ? 0 : this.nearestReachableCheckpoint()]
  }

  safePointIssues(): string[] {
    const sites = [
      { label: 'base', point: baseLandingPoint },
      ...checkpoints.map((point, index) => ({ label: `punto clave ${index + 1}`, point })),
      { label: 'zona de emergencia', point: emergencyZone },
    ]
    const issues: string[] = []
    for (const { label, point } of sites) {
      const blocking = this.landingBlockReason(worldPosition(point))
      if (blocking) issues.push(`${label} solapado con ${blocking}`)
      else if (!this.isSafeLandingSite(point)) issues.push(`${label} fuera de la zona de aterrizaje segura`)
    }
    return issues
  }

  private isSafeLandingSite(point: Point): boolean {
    const streetClearance = 5
    const buildingClearance = 2.5
    if (Math.hypot(point.x - CRANE_PIVOT.x, point.y - CRANE_PIVOT.y) < CRANE_LANDING_CLEARANCE) return false
    if ([-29, -8, 14, 34].some((streetY) => Math.abs(point.y - streetY) < streetClearance)) return false
    if ([7, 40, 58, 79, 101].some((streetX) => Math.abs(point.x - streetX) < streetClearance)) return false
    return structures.every((structure) =>
      Math.abs(point.x - structure.x) > structure.width / 2 + buildingClearance
      || Math.abs(point.y - structure.y) > structure.depth / 2 + buildingClearance,
    )
  }

  private nearestReachableCheckpoint(): number {
    let bestIndex = -1
    let bestDistance = Number.POSITIVE_INFINITY
    this.checkpointWorld.forEach((point, index) => {
      if (!this.isSafeLandingSite(checkpoints[index])) return
      if (structureHitAlongSegment(this.drone.position, point)) return
      const distance = this.drone.position.distanceTo(point)
      if (this.energyRequired(distance) <= this.battery && distance < bestDistance) {
        bestDistance = distance
        bestIndex = index
      }
    })
    return bestIndex
  }

  private energyRequired(distance: number): number {
    return distance * BATTERY_PERCENT_PER_LAP / this.referenceLoopDistance + BATTERY_RETURN_MARGIN
  }

  async abortSafely(owner: NavigationOwner = 'dsl'): Promise<void> {
    this.assertNavigationAccess(owner)
    this.noteLinkAction()
    this.cancelCurrentMove()
    const candidates = [
      { point: route[0], position: this.routeWorld[0] },
      ...checkpoints.map((point, index) => ({ point, position: this.checkpointWorld[index] })),
      { point: emergencyZone, position: this.emergencyWorld },
    ].filter(({ point, position }) =>
      this.isSafeLandingSite(point)
      && !structureHitAlongSegment(this.drone.position, position)
      && this.energyRequired(this.drone.position.distanceTo(position)) <= this.battery,
    )
    candidates.sort((left, right) => this.drone.position.distanceTo(left.position) - this.drone.position.distanceTo(right.position))
    const destination = candidates[0]
    if (!destination) {
      this.airborne = true
      this.motorsArmed = true
      this.speed = 0
      this.currentMode = 'RETENCION SEGURA'
      window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'Sin zona alcanzable: retencion controlada con motores armados' }))
      return
    }
    await this.goTo(destination.point, 'PARADA SEGURA', owner)
    await this.invoke('aterrizar_seguro', [], owner)
    window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'Parada segura completada; motores desarmados' }))
  }

  injectFault(fault: FaultName, origin: FaultOrigin = 'MANUAL', duration: number | null = null): void {
    if (this.faults.has(fault)) {
      this.deactivateFault(fault)
      this.onUpdate(this.snapshot())
      return
    }
    this.activateFault(fault, origin, duration)
    this.onUpdate(this.snapshot())
  }

  private activateFault(fault: FaultName, origin: FaultOrigin, duration: number | null): void {
    this.faults.add(fault)
    this.activeFaultRecords.set(fault, {
      name: fault,
      origin,
      startedAt: this.simClock,
      duration,
      state: 'ACTIVA',
    })
    this.applyFaultEffect(fault, true)
    const suffix = duration === null ? '' : ` · duracion ${duration.toFixed(0)} s`
    window.dispatchEvent(new CustomEvent('dronsense-log', {
      detail: `[${origin}] ACTIVA: ${FAULT_LABELS[fault]} · t=${this.simClock.toFixed(1)} s${suffix}`,
    }))
    if (this.faults.size > MAX_SIMULTANEOUS_FAULTS && !this.faultCountAlerted) {
      this.faultCountAlerted = true
      this.raiseAlert('ADVERTENCIA', `${this.faults.size} fallas activas simultaneas (maximo recomendado ${MAX_SIMULTANEOUS_FAULTS})`)
    }
  }

  private deactivateFault(fault: FaultName): void {
    if (!this.faults.has(fault)) return
    const record = this.activeFaultRecords.get(fault)
    this.faults.delete(fault)
    this.applyFaultEffect(fault, false)
    if (record) {
      this.faultHistory.push({ ...record, state: 'FINALIZADA' })
      this.activeFaultRecords.delete(fault)
    }
    const prefix = record ? `[${record.origin}] ` : ''
    window.dispatchEvent(new CustomEvent('dronsense-log', {
      detail: `${prefix}FINALIZADA: ${FAULT_LABELS[fault]} · t=${this.simClock.toFixed(1)} s`,
    }))
    if (this.faults.size <= MAX_SIMULTANEOUS_FAULTS) this.faultCountAlerted = false
  }

  private applyFaultEffect(fault: FaultName, active: boolean): void {
    if (fault === 'battery') {
      if (active) this.battery = Math.min(this.battery, BATTERY_CRITICAL_PERCENT - 1)
      return
    }
    if (fault === 'intruder') {
      this.staticObstacle.activo = active
      this.staticObstacle.visible = active
      this.evasionSucceeded = false
      if (active) {
        const placement = this.currentForwardPoint(OBSTACLE_PLACEMENT_AHEAD)
        this.staticObstacle.place(placement.point)
        this.evasionAttempts = 0
        window.dispatchEvent(new CustomEvent('dronsense-log', {
          detail: `Intruso estatico: obstaculo sobre el vector de avance a ${this.drone.position.distanceTo(placement.point).toFixed(1)} m, altitud ${placement.point.y.toFixed(1)} m`,
        }))
      }
    } else if (fault === 'dron_movil') {
      this.evasionSucceeded = false
      if (active) {
        this.mobileObstacle.activo = true
        this.evasionAttempts = 0
        this.launchMobileIntruder()
      } else {
        this.mobileObstacle.stop()
      }
    } else if (fault === 'ave') {
      if (active) this.birdObstacle.activate()
      else this.birdObstacle.deactivate()
    } else if (fault === 'grua_operando') {
      this.craneObstacle.setOperating(active)
    } else if (fault === 'gnss_degradado') {
      if (active) this.environment.beginGnssRamp(GNSS_FAULT_QUALITY, GNSS_FAULT_RAMP_SECONDS)
      else this.environment.clearGnssRamp()
    } else if (fault === 'sobrecalentamiento') {
      if (active) this.environment.beginTemperatureRamp(OVERHEAT_FAULT_TARGET, OVERHEAT_FAULT_RAMP_SECONDS)
      else this.environment.clearTemperatureRamp()
    } else if (fault === 'viento_fuerte') {
      if (active) this.environment.beginWindRamp(WIND_FAULT_SPEED, WIND_FAULT_RAMP_SECONDS)
      else this.environment.clearWindRamp()
    } else if (fault === 'enlace_perdido') {
      if (active) {
        this.linkActive = false
        this.linkLostSince = this.simClock
        this.linkHandledByDsl = false
        // Una contingencia en curso debe terminar; no reiniciar su bandera ni su tarea.
        if (!this.linkContingencyRunning) this.linkContingencyTask = null
        this.raiseAlert('ADVERTENCIA', `Enlace perdido; contingencia automatica en ${LINK_AUTO_CONTINGENCY_SECONDS} s si el programa no actua`)
      } else {
        this.linkActive = true
        this.linkLostSince = null
        this.linkHandledByDsl = false
        window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'Enlace restablecido' }))
      }
    }
    this.proximityReadAt = -1
    this.syncObstacleVisuals()
  }

  private expireScheduledFaults(): void {
    for (const record of this.activeFaultRecords.values()) {
      if (record.duration !== null && this.simClock - record.startedAt >= record.duration) {
        this.deactivateFault(record.name)
      }
    }
  }

  clearScheduledFaults(): void {
    this.scheduledFaults = []
  }

  startRandomFaultSchedule(seed: number, meanIntervalSeconds: number): void {
    this.scheduledFaults = []
    const mean = Math.max(1, meanIntervalSeconds)
    const scheduler = createRng((seed ^ 0x9e3779b9) >>> 0)
    const activeUntil = new Map<FaultName, number>()
    let time = RANDOM_FAULT_FIRST_SECONDS
    while (this.scheduledFaults.length < RANDOM_FAULT_MAX_ENTRIES && time < RANDOM_FAULT_HORIZON_SECONDS) {
      const wait = -Math.log(Math.max(Number.EPSILON, 1 - scheduler.next())) * mean
      time += Math.max(RANDOM_FAULT_MIN_GAP_SECONDS, wait)
      if (time >= RANDOM_FAULT_HORIZON_SECONDS) break
      let name = FAULT_NAMES[scheduler.int(0, FAULT_NAMES.length - 1)]
      for (let attempt = 0; attempt < 8 && (activeUntil.get(name) ?? Number.NEGATIVE_INFINITY) > time; attempt += 1) {
        name = FAULT_NAMES[scheduler.int(0, FAULT_NAMES.length - 1)]
      }
      if ((activeUntil.get(name) ?? Number.NEGATIVE_INFINITY) > time) continue
      const duration = scheduler.int(RANDOM_FAULT_MIN_DURATION, RANDOM_FAULT_MAX_DURATION)
      activeUntil.set(name, time + duration)
      this.scheduledFaults.push({ at: time, name, duration, origin: 'ALEATORIA' })
    }
    window.dispatchEvent(new CustomEvent('dronsense-log', {
      detail: `[ALEATORIA] ${this.scheduledFaults.length} fallas programadas · semilla ${seed >>> 0} · intervalo medio ${mean.toFixed(0)} s`,
    }))
  }

  loadGuion(text: string): GuionError[] {
    this.scheduledFaults = []
    const errors: GuionError[] = []
    const lines = text.split(/\r?\n/)
    lines.forEach((raw, index) => {
      const line = raw.trim()
      if (line.length === 0 || line.startsWith('#')) return
      const match = /^t=(\d+(?:\.\d+)?)s\s+([a-z_]+)(?:\s+duracion=(\d+(?:\.\d+)?)s)?$/.exec(line)
      if (!match) {
        errors.push({ line: index + 1, message: 'formato esperado: t=20s falla [duracion=10s]' })
        return
      }
      const name = match[2] as FaultName
      if (!FAULT_NAMES.includes(name)) {
        errors.push({ line: index + 1, message: `falla desconocida: ${match[2]}` })
        return
      }
      const at = Number(match[1])
      const duration = match[3] === undefined ? null : Number(match[3])
      if (!Number.isFinite(at) || at <= 0) {
        errors.push({ line: index + 1, message: 'el tiempo debe ser mayor que 0 s' })
        return
      }
      if (duration !== null && (!Number.isFinite(duration) || duration <= 0)) {
        errors.push({ line: index + 1, message: 'la duracion debe ser mayor que 0 s' })
        return
      }
      this.scheduledFaults.push({ at, name, duration, origin: 'GUION' })
    })
    this.scheduledFaults.sort((left, right) => left.at - right.at)
    if (errors.length === 0) {
      window.dispatchEvent(new CustomEvent('dronsense-log', {
        detail: `[GUION] ${this.scheduledFaults.length} fallas programadas`,
      }))
    }
    return errors
  }

  private processScheduledFaults(): void {
    if (this.scheduledFaults.length === 0) return
    this.scheduledFaults = this.scheduledFaults.filter((entry) => {
      if (this.simClock < entry.at) return true
      if (!this.faults.has(entry.name)) this.activateFault(entry.name, entry.origin, entry.duration)
      return false
    })
  }

  private noteLinkAction(): void {
    if (!this.linkActive && this.linkLostSince !== null) this.linkHandledByDsl = true
  }

  private runLinkContingency(): void {
    if (this.linkContingencyRunning) return
    this.linkContingencyRunning = true
    this.cancelCurrentMove()
    const canReturn = this.battery >= this.baseReturnEnergyRequired()
    window.dispatchEvent(new CustomEvent('dronsense-log', {
      detail: `ACCION: contingencia automatica | CAUSA: enlace perdido > ${LINK_AUTO_CONTINGENCY_SECONDS} s`,
    }))
    this.linkContingencyTask = (async () => {
      try {
        if (canReturn) {
          window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'ACCION: retorno a base | CAUSA: enlace perdido' }))
          await this.returnToBase('contingency')
        } else if (this.isSafeLandingSite(emergencyZone)
          && !structureHitAlongSegment(this.drone.position, this.emergencyWorld)
          && this.battery >= this.energyRequired(this.drone.position.distanceTo(this.emergencyWorld))) {
          window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'ACCION: zona segura | CAUSA: enlace perdido y reserva insuficiente' }))
          await this.goTo(emergencyZone, 'ZONA SEGURA', 'contingency')
          await this.invoke('aterrizar_seguro', [], 'contingency')
        } else {
          window.dispatchEvent(new CustomEvent('dronsense-log', { detail: 'ACCION: retencion segura | CAUSA: enlace perdido sin zona alcanzable' }))
          await this.invoke('mantener_posicion_segura', [], 'contingency')
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : 'error desconocido'
        window.dispatchEvent(new CustomEvent('dronsense-log', { detail: `ACCION: contingencia fallida | CAUSA: ${message}` }))
        try {
          await this.abortSafely('contingency')
        } catch {
          this.cancelCurrentMove()
          this.airborne = true
          this.motorsArmed = true
          this.speed = 0
          this.currentMode = 'RETENCION SEGURA'
        }
      } finally {
        this.linkContingencyRunning = false
        this.linkHandledByDsl = true
      }
    })()
  }

  async waitForContingency(): Promise<void> {
    if (this.linkContingencyTask) await this.linkContingencyTask
  }

  isContingencyActive(): boolean {
    return this.linkContingencyRunning
  }

  faultRecords(): FaultRecord[] {
    return [...this.faultHistory, ...this.activeFaultRecords.values()].map((record) => ({ ...record }))
  }

  alertHistory(): AlertRecord[] {
    return this.alertRecords.map((record) => ({ ...record }))
  }

  missionMetrics(): MissionMetrics {
    return {
      simTime: this.simClock,
      distance: this.flightDistance,
      batteryFinal: this.battery,
      energyUsedPercent: Math.max(0, 100 - this.battery),
      evasionAttempts: this.evasionAttemptsTotal,
      evasionsSucceeded: this.evasionSuccessTotal,
      alerts: this.alertHistory(),
      faults: this.faultRecords(),
      envelopeViolations: this.envelopeViolations,
      finalMode: this.currentMode,
      airborne: this.airborne,
      motorsArmed: this.motorsArmed,
      seed: this.seed,
      routeName: activeRouteName,
    }
  }

  isOperatorControl(): boolean {
    return this.operatorControl
  }

  takeOperatorControl(): void {
    if (this.operatorControl) return
    this.operatorControl = true
    this.modeBeforeControl = this.currentMode
    this.operatorHeldTarget = this.target
    this.operatorHeldResolver = this.targetResolver
    this.target = null
    this.targetResolver = null
    this.speed = 0
    if (this.airborne) this.currentMode = 'HOVER MANUAL'
    this.raiseAlert('INFO', 'Control manual asumido; programa DSL suspendido y dron en hover')
    this.onUpdate(this.snapshot())
  }

  returnOperatorControl(): void {
    if (!this.operatorControl) return
    this.operatorControl = false
    if (this.operatorHeldTarget) this.target = this.operatorHeldTarget
    this.targetResolver = this.operatorHeldResolver
    this.operatorHeldTarget = null
    this.operatorHeldResolver = null
    this.currentMode = this.modeBeforeControl
    this.raiseAlert('INFO', 'Control devuelto al programa DSL; mision reanudada desde el punto actual')
    this.onUpdate(this.snapshot())
  }

  async operatorReturnToBase(): Promise<void> {
    if (!this.operatorControl) return
    this.logAction('regreso a base ordenado por el operador', 'mando manual')
    this.cancelCurrentMove()
    try {
      await this.returnToBase('operator')
    } catch (error) {
      this.currentMode = this.airborne ? 'HOVER MANUAL' : 'EN ESPERA'
      this.onUpdate(this.snapshot())
      throw error
    }
    this.raiseAlert('INFO', 'Dron en base; motores desarmados. Mision finalizada por el operador')
    this.onUpdate(this.snapshot())
  }

  async operatorLandHere(): Promise<boolean> {
    if (!this.operatorControl) return false
    if (!this.airborne) {
      this.motorsArmed = false
      this.currentMode = 'EN ESPERA'
      return true
    }
    const landing = this.drone.position.clone().setY(0.8)
    const blocking = this.landingBlockReason(landing)
    if (blocking) {
      this.raiseAlert('ADVERTENCIA', `Aterrizaje en sitio bloqueado por ${blocking}; el dron permanece en hover`)
      return false
    }
    this.logAction('aterrizaje en sitio ordenado por el operador', 'mando manual')
    this.cancelCurrentMove()
    await this.goTo({ x: landing.x, y: landing.z, z: 0.8 }, 'ATERRIZAJE MANUAL', 'operator')
    this.airborne = false
    this.motorsArmed = false
    this.speed = 0
    this.currentMode = 'EN ESPERA'
    this.raiseAlert('INFO', 'Dron en suelo en la posicion actual; motores desarmados. Mision finalizada por el operador')
    this.onUpdate(this.snapshot())
    return true
  }

  endOperatorSession(): void {
    this.operatorControl = false
    this.missionClosedByOperator = true
    const held = this.operatorHeldResolver
    this.operatorHeldTarget = null
    this.operatorHeldResolver = null
    this.speed = 0
    held?.()
    this.onUpdate(this.snapshot())
  }

  private raiseAlert(level: AlertLevel, message: string): void {
    this.alertRecords.push({
      level,
      message,
      raisedAt: this.simClock,
    })
    window.dispatchEvent(new CustomEvent('dronsense-log', { detail: `[ALERTA] ${level}: ${message}` }))
  }

  private resolveSleepers(): void {
    if (this.sleepers.length === 0) return
    const ready = this.sleepers.filter((sleeper) => this.simClock >= sleeper.wakeAt)
    if (ready.length === 0) return
    this.sleepers = this.sleepers.filter((sleeper) => this.simClock < sleeper.wakeAt)
    for (const sleeper of ready) sleeper.resolve()
  }

  private cancelPendingInteractions(): void {
    const sleepers = this.sleepers
    this.sleepers = []
    for (const sleeper of sleepers) sleeper.resolve()
  }

  reset(): void {
    this.cancelCurrentMove()
    const heldResolver = this.operatorHeldResolver
    this.operatorHeldTarget = null
    this.operatorHeldResolver = null
    this.operatorControl = false
    this.missionClosedByOperator = false
    heldResolver?.()
    this.cancelPendingInteractions()
    this.rng.reseed(this.seed)
    selectRandomRoutePlan(this.rng.next)
    this.environment.reset()
    this.routeWorld = route.map(worldPosition)
    this.checkpointWorld = checkpoints.map(worldPosition)
    this.emergencyWorld = worldPosition(emergencyZone)
    this.referenceLoopDistance = this.measureLoopDistance(this.routeWorld)
    this.clearRouteVisuals()
    this.createRoute()
    window.dispatchEvent(new CustomEvent('dronsense-log', { detail: `Ruta urbana seleccionada: ${activeRouteName}` }))
    this.avoidingIntruder = false
    this.evasionAttempts = 0
    this.evasionSucceeded = false
    this.evasionTargetObstacle = null
    this.evasionLegInterrupted = false
    this.evasionHovered = false
    this.faults.clear()
    this.activeFaultRecords.clear()
    this.faultHistory = []
    this.faultCountAlerted = false
    this.scheduledFaults = []
    this.linkActive = true
    this.linkLostSince = null
    this.linkHandledByDsl = false
    this.linkContingencyRunning = false
    this.linkContingencyTask = null
    this.staticObstacle.activo = false
    this.staticObstacle.visible = false
    this.mobileObstacle.stop()
    this.birdObstacle.deactivate()
    this.craneObstacle.reset()
    this.syncObstacleVisuals()
    if (this.deliveredPackage) {
      this.scene.remove(this.deliveredPackage)
      this.deliveredPackage = null
    }
    this.resetDeliveryAnimation()
    if (this.cargoPackage) {
      if (this.cargoPackage.parent !== this.drone) this.drone.add(this.cargoPackage)
      this.cargoPackage.name = 'payload'
      this.cargoPackage.position.set(0, -0.37, 0)
      this.cargoPackage.rotation.set(0, 0, 0)
      this.cargoPackage.scale.setScalar(1)
      this.cargoPackage.visible = this.deliveryMission
    }
    this.drone.position.copy(worldPosition(baseLandingPoint))
    this.drone.rotation.set(0, 0, 0)
    this.routeIndex = 1
    this.routeTargetActive = false
    this.routeTargetReached = false
    this.resumeTargetIsWaypoint = false
    this.loopComplete = false
    this.completedLaps = 0
    this.waypoint = 0
    this.deliveryApproachIndex = 0
    this.deliveryReturnIndex = 0
    this.lastValidDistance = PROXIMITY_MAX_DISTANCE
    this.proximityReadAt = -1
    this.proximityReadValue = PROXIMITY_MAX_DISTANCE
    this.simClock = 0
    this.obstacleCloseReads = 0
    this.adverseSince = null
    this.battery = 100
    this.cellVoltage = 4.2
    this.temperature = 24
    this.motorsArmed = false
    this.airborne = false
    this.payloadReleased = false
    this.currentMode = 'EN ESPERA'
    this.paused = false
    this.operatorControl = false
    this.modeBeforeControl = 'EN ESPERA'
    this.alertRecords = []
    this.batteryAlerted = false
    this.flightDistance = 0
    this.evasionAttemptsTotal = 0
    this.evasionSuccessTotal = 0
    this.envelopeViolations = 0
    this.trafficClock = 0
    this.trafficCars.forEach((car, index) => {
      car.direction = index < 4 ? 1 : -1
      car.progress = this.trafficRouteLength * (index % 4 + 0.5) / 4
      car.speed = 0
      car.active = true
      car.wait = index * 1.5
      car.group.visible = true
      const pose = this.trafficPose(car.progress, car.direction)
      car.group.position.copy(pose.position)
      car.group.rotation.y = Math.atan2(pose.direction.x, pose.direction.z)
    })
    this.updateTrafficLights()
    this.onUpdate(this.snapshot())
  }

  setDeliveryMission(enabled: boolean): void {
    this.deliveryMission = enabled
    this.deliveryApproachIndex = 0
    this.deliveryReturnIndex = 0
    if (this.deliveredPackage) {
      this.scene.remove(this.deliveredPackage)
      this.deliveredPackage = null
    }
    this.resetDeliveryAnimation()
    if (this.cargoPackage) {
      if (this.cargoPackage.parent !== this.drone) this.drone.add(this.cargoPackage)
      this.cargoPackage.name = 'payload'
      this.cargoPackage.position.set(0, -0.37, 0)
      this.cargoPackage.rotation.set(0, 0, 0)
      this.cargoPackage.visible = enabled
    }
    this.payloadReleased = false
    this.onUpdate(this.snapshot())
  }

  setPaused(paused: boolean): void {
    this.paused = paused
    if (!paused) this.lastFrameAt = performance.now()
  }

  setSpeedMultiplier(multiplier: 1 | 2 | 10): void {
    this.speedMultiplier = multiplier
  }

  setSeed(seed: number): void {
    this.seed = seed >>> 0
    this.rng.reseed(this.seed)
  }

  setCameraFollow(enabled: boolean, mode: 'smooth' | 'close' = this.followMode): void {
    const shouldFrameDrone = enabled && !this.follow
    this.follow = enabled
    this.followMode = mode
    this.lastFollowPosition = enabled ? this.drone.position.clone() : null
    if (shouldFrameDrone) {
      const offset = mode === 'close'
        ? new THREE.Vector3(8, 5.2, 9)
        : new THREE.Vector3(28, 19, 27)
      this.controls.target.copy(this.drone.position)
      this.camera.position.copy(this.drone.position).add(offset)
      this.controls.update()
    } else if (!enabled) {
      this.camera.position.set(72, 88, 84)
      this.controls.target.set(50, 5, 0)
      this.controls.update()
    }
  }

  dispose(): void {
    this.running = false
    this.resizeObserver.disconnect()
    this.controls.dispose()
    this.renderer.dispose()
    this.renderer.domElement.remove()
  }
}