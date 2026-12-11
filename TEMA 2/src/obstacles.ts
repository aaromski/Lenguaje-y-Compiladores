import * as THREE from 'three'
import type { Rng } from './rng'

export type ObstacleType = 'dron' | 'ave' | 'grua'
export type HazardPoint = { position: THREE.Vector3; radius: number }
export type Obstacle = {
    id: string
    tipo: ObstacleType
    position: THREE.Vector3
    velocity: THREE.Vector3
    radio: number
    activo: boolean
    visible: boolean
    detectable: boolean
    actualizar(delta: number): void
    hazardPoints(projectedSeconds?: number): HazardPoint[]
}

export const DRONE_OBSTACLE_RADIUS = 0.8
export const BIRD_RADIUS = 0.25
export const BIRD_DETECTION_PROBABILITY = 0.7
export const BIRD_ULTRASONIC_RANGE = 4
export const CRANE_PIVOT = { x: 68, y: -19 }
export const CRANE_MAST_HEIGHT = 16
export const CRANE_ARM_LENGTH = 12
export const CRANE_ARM_ALTITUDE = 12.6
export const CRANE_LANDING_CLEARANCE = 5
export const CRANE_ROTATION_SPEED = 0.05
export const CRANE_PAUSE_MIN = 3
export const CRANE_PAUSE_MAX = 8
export const CRANE_LOAD_CYCLE_SECONDS = 20
export const CRANE_LOAD_MIN_HEIGHT = 4
export const CRANE_LOAD_MAX_HEIGHT = 10

const BIRD_BOUNDS = { minX: -8, maxX: 122, minZ: -33, maxZ: 42 }
const TREE_ANCHORS = [
    { x: -28, y: -26 }, { x: 112, y: -30 }, { x: 111, y: 38 }, { x: -26, y: 38 }, { x: 5, y: 48 },
]
const upAxis = new THREE.Vector3(0, 1, 0)

const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle))

export class StaticDroneObstacle implements Obstacle {
    readonly id = 'intruso_estatico'
    readonly tipo: ObstacleType = 'dron'
    readonly position = new THREE.Vector3()
    readonly velocity = new THREE.Vector3()
    readonly radio = DRONE_OBSTACLE_RADIUS
    activo = false
    visible = false
    detectable = true

    place(position: THREE.Vector3): void {
        this.position.copy(position)
    }

    actualizar(): void {}

    hazardPoints(): HazardPoint[] {
        return [{ position: this.position.clone(), radius: this.radio }]
    }
}

export class MobileDroneObstacle implements Obstacle {
    readonly id = 'dron_movil'
    readonly tipo: ObstacleType = 'dron'
    readonly position = new THREE.Vector3()
    readonly velocity = new THREE.Vector3()
    readonly radio = DRONE_OBSTACLE_RADIUS
    activo = false
    visible = false
    detectable = true
    private phase: 'idle' | 'flying' | 'hover' = 'idle'
    private hoverRemaining = 0
    private speed = 0
    private readonly destination = new THREE.Vector3()

    spawn(start: THREE.Vector3, end: THREE.Vector3, speed: number): void {
        this.position.copy(start)
        this.destination.copy(end)
        this.speed = speed
        const direction = end.clone().sub(start).normalize()
        this.velocity.copy(direction).multiplyScalar(speed)
        this.phase = 'flying'
        this.hoverRemaining = 0
        this.activo = true
        this.visible = true
    }

    stop(): void {
        this.phase = 'idle'
        this.activo = false
        this.visible = false
        this.velocity.set(0, 0, 0)
        this.hoverRemaining = 0
    }

    actualizar(delta: number): void {
        if (!this.activo || this.phase === 'idle') return
        if (this.phase === 'flying') {
            const step = this.speed * delta
            const remaining = this.position.distanceTo(this.destination)
            if (remaining <= step || remaining < 0.01) {
                this.position.copy(this.destination)
                this.velocity.set(0, 0, 0)
                this.phase = 'hover'
                this.hoverRemaining = 5
                return
            }
            this.position.addScaledVector(this.velocity.clone().normalize(), step)
            return
        }
        this.hoverRemaining -= delta
        if (this.hoverRemaining <= 0) {
            this.stop()
        }
    }

    hazardPoints(projectedSeconds = 0): HazardPoint[] {
        let position = this.position.clone()
        if (this.activo && this.phase === 'flying' && projectedSeconds > 0 && this.speed > 0) {
            const remaining = this.position.distanceTo(this.destination)
            const travel = Math.min(remaining, this.speed * projectedSeconds)
            if (travel > 0) position.addScaledVector(this.velocity.clone().normalize(), travel)
        }
        return [{ position, radius: this.radio }]
    }
}

export class BirdObstacle implements Obstacle {
    readonly id = 'ave'
    readonly tipo: ObstacleType = 'ave'
    readonly position = new THREE.Vector3()
    readonly velocity = new THREE.Vector3()
    readonly radio = BIRD_RADIUS
    activo = false
    visible = false
    detectable = true
    private readonly rng: Rng
    private readonly dronePosition: () => THREE.Vector3
    private phase: 'idle' | 'flying' | 'leaving' = 'idle'
    private heading = 0
    private speed = 6
    private turnRemaining = 1
    private lifeRemaining = 0
    private restRemaining = 0
    private leaveRemaining = 0
    private fleeRemaining = 0

    constructor(rng: Rng, dronePosition: () => THREE.Vector3) {
        this.rng = rng
        this.dronePosition = dronePosition
    }

    activate(): void {
        this.activo = true
        if (this.phase === 'idle') this.spawn()
    }

    deactivate(): void {
        this.activo = false
        this.visible = false
        this.phase = 'idle'
        this.velocity.set(0, 0, 0)
        this.restRemaining = 0
        this.fleeRemaining = 0
    }

    actualizar(delta: number): void {
        if (!this.activo) return
        if (this.phase === 'idle') {
            this.restRemaining -= delta
            if (this.restRemaining <= 0) this.spawn()
            return
        }
        const toDrone = this.dronePosition().clone().sub(this.position)
        const horizontalDistance = Math.hypot(toDrone.x, toDrone.z)
        if (this.phase === 'flying' && horizontalDistance < BIRD_ULTRASONIC_RANGE) {
            this.heading = Math.atan2(-toDrone.x, -toDrone.z)
            this.fleeRemaining = 0.8
        } else if (this.fleeRemaining > 0) {
            this.fleeRemaining -= delta
        }

        if (this.phase === 'flying') {
            this.lifeRemaining -= delta
            this.turnRemaining -= delta
            if (this.lifeRemaining <= 0) {
                this.phase = 'leaving'
                this.leaveRemaining = 2.5
            } else if (this.fleeRemaining <= 0 && this.turnRemaining <= 0) {
                this.heading = wrapAngle(this.heading + this.rng.range(-40, 40) * Math.PI / 180)
                this.turnRemaining = this.rng.range(0.5, 1.5)
            }
        } else {
            this.leaveRemaining -= delta
            const outside = this.position.x < BIRD_BOUNDS.minX || this.position.x > BIRD_BOUNDS.maxX
                || this.position.z < BIRD_BOUNDS.minZ || this.position.z > BIRD_BOUNDS.maxZ
            if (this.leaveRemaining <= 0 || outside) {
                this.phase = 'idle'
                this.visible = false
                this.velocity.set(0, 0, 0)
                this.restRemaining = this.rng.range(3, 5)
                return
            }
        }

        if (this.phase === 'flying' && this.fleeRemaining <= 0) {
            const margin = 6
            if (this.position.x < BIRD_BOUNDS.minX + margin || this.position.x > BIRD_BOUNDS.maxX - margin
                || this.position.z < BIRD_BOUNDS.minZ + margin || this.position.z > BIRD_BOUNDS.maxZ - margin) {
                const centerX = (BIRD_BOUNDS.minX + BIRD_BOUNDS.maxX) / 2
                const centerZ = (BIRD_BOUNDS.minZ + BIRD_BOUNDS.maxZ) / 2
                this.heading = Math.atan2(centerX - this.position.x, centerZ - this.position.z)
            }
        }

        const speedFactor = this.fleeRemaining > 0 ? 1.5 : this.phase === 'leaving' ? 1.25 : 1
        const speed = this.speed * speedFactor
        const direction = new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading))
        this.position.addScaledVector(direction, speed * delta)
        this.velocity.copy(direction).multiplyScalar(speed)
    }

    hazardPoints(projectedSeconds = 0): HazardPoint[] {
        const flying = this.activo && (this.phase === 'flying' || this.phase === 'leaving')
        let position = this.position.clone()
        if (flying && projectedSeconds > 0) {
            const speed = this.velocity.length()
            if (speed > 0.001) position.addScaledVector(this.velocity.clone().normalize(), speed * projectedSeconds)
        }
        // El rumbo del ave cambia con giros aleatorios: el radio crece con el horizonte
        // para no planificar una maniobra que roza su posicion mas probable.
        const uncertainty = flying && this.phase === 'flying' ? Math.min(0.6, projectedSeconds * 0.4) : 0
        return [{ position, radius: this.radio + uncertainty }]
    }

    private spawn(): void {
        const anchor = TREE_ANCHORS[this.rng.int(0, TREE_ANCHORS.length - 1)]
        this.position.set(
            THREE.MathUtils.clamp(anchor.x + this.rng.range(-5, 5), BIRD_BOUNDS.minX, BIRD_BOUNDS.maxX),
            this.rng.range(2, 13),
            THREE.MathUtils.clamp(anchor.y + this.rng.range(-5, 5), BIRD_BOUNDS.minZ, BIRD_BOUNDS.maxZ),
        )
        this.heading = this.rng.range(0, Math.PI * 2)
        this.speed = this.rng.range(4, 8)
        this.turnRemaining = this.rng.range(0.5, 1.5)
        this.lifeRemaining = this.rng.range(6, 12)
        this.leaveRemaining = 0
        this.fleeRemaining = 0
        this.phase = 'flying'
        this.visible = true
        this.velocity.set(Math.sin(this.heading), 0, Math.cos(this.heading)).multiplyScalar(this.speed)
    }
}

export class CraneObstacle implements Obstacle {
    readonly id = 'grua'
    readonly tipo: ObstacleType = 'grua'
    readonly position = new THREE.Vector3()
    readonly velocity = new THREE.Vector3()
    readonly radio = 1.1
    activo = false
    visible = true
    detectable = false
    private readonly rng: Rng
    private readonly pivot = new THREE.Vector3(CRANE_PIVOT.x, 0, CRANE_PIVOT.y)
    private armAngleValue = 0
    private loadHeightValue = (CRANE_LOAD_MIN_HEIGHT + CRANE_LOAD_MAX_HEIGHT) / 2
    private operating = false
    private rotating = true
    private runRemaining = 0
    private pauseRemaining = 0
    private elapsed = 0

    constructor(rng: Rng) {
        this.rng = rng
        this.updatePosition(0)
    }

    get armAngle(): number { return this.armAngleValue }
    get loadHeight(): number { return this.loadHeightValue }
    get pendulumOffset(): number { return Math.sin(this.elapsed * Math.PI * 2 / 2.5) * 0.38 }

    setOperating(operating: boolean): void {
        if (operating === this.operating) return
        this.operating = operating
        this.activo = operating
        this.detectable = operating
        if (operating) {
            this.rotating = true
            this.runRemaining = this.rng.range(10, 20)
            this.pauseRemaining = 0
        } else {
            this.armAngleValue = 0
            this.rotating = true
            this.runRemaining = 0
            this.pauseRemaining = 0
        }
        this.updatePosition(0)
    }

    reset(): void {
        this.operating = false
        this.activo = false
        this.detectable = false
        this.armAngleValue = 0
        this.loadHeightValue = (CRANE_LOAD_MIN_HEIGHT + CRANE_LOAD_MAX_HEIGHT) / 2
        this.rotating = true
        this.runRemaining = 0
        this.pauseRemaining = 0
        this.elapsed = 0
        this.updatePosition(0)
    }

    actualizar(delta: number): void {
        if (!this.operating || delta <= 0) return
        this.elapsed += delta
        const middle = (CRANE_LOAD_MIN_HEIGHT + CRANE_LOAD_MAX_HEIGHT) / 2
        const amplitude = (CRANE_LOAD_MAX_HEIGHT - CRANE_LOAD_MIN_HEIGHT) / 2
        this.loadHeightValue = middle + amplitude * Math.sin(this.elapsed * Math.PI * 2 / CRANE_LOAD_CYCLE_SECONDS)
        if (this.rotating) {
            this.armAngleValue = (this.armAngleValue + CRANE_ROTATION_SPEED * delta) % (Math.PI * 2)
            this.runRemaining -= delta
            if (this.runRemaining <= 0) {
                this.rotating = false
                this.pauseRemaining = this.rng.range(CRANE_PAUSE_MIN, CRANE_PAUSE_MAX)
            }
        } else {
            this.pauseRemaining -= delta
            if (this.pauseRemaining <= 0) {
                this.rotating = true
                this.runRemaining = this.rng.range(10, 20)
            }
        }
        this.updatePosition(delta)
    }

    hazardPoints(projectedSeconds = 0): HazardPoint[] {
        const horizon = this.operating ? Math.max(0, projectedSeconds) : 0
        const angle = this.armAngleValue + (this.rotating ? CRANE_ROTATION_SPEED * horizon : 0)
        const futureElapsed = this.elapsed + horizon
        const middle = (CRANE_LOAD_MIN_HEIGHT + CRANE_LOAD_MAX_HEIGHT) / 2
        const amplitude = (CRANE_LOAD_MAX_HEIGHT - CRANE_LOAD_MIN_HEIGHT) / 2
        const loadHeight = middle + amplitude * Math.sin(futureElapsed * Math.PI * 2 / CRANE_LOAD_CYCLE_SECONDS)
        const pendulum = Math.sin(futureElapsed * Math.PI * 2 / 2.5) * 0.38
        const points: HazardPoint[] = []
        for (let height = 0; height <= CRANE_MAST_HEIGHT; height += 4) {
            points.push({ position: this.pivot.clone().setY(height), radius: 0.9 })
        }
        for (const distance of [0, 3, 6, 9, CRANE_ARM_LENGTH]) {
            const local = new THREE.Vector3(0, CRANE_ARM_ALTITUDE, -distance).applyAxisAngle(upAxis, angle)
            points.push({ position: this.pivot.clone().add(local), radius: 0.6 })
        }
        const counterweight = new THREE.Vector3(0, CRANE_ARM_ALTITUDE, 4.2).applyAxisAngle(upAxis, angle)
        points.push({ position: this.pivot.clone().add(counterweight), radius: 0.9 })
        const load = new THREE.Vector3(pendulum, loadHeight, -CRANE_ARM_LENGTH).applyAxisAngle(upAxis, angle)
        points.push({ position: this.pivot.clone().add(load), radius: this.radio })
        return points
    }

    private updatePosition(delta: number): void {
        const previous = this.position.clone()
        const load = new THREE.Vector3(this.pendulumOffset, this.loadHeightValue, -CRANE_ARM_LENGTH)
            .applyAxisAngle(upAxis, this.armAngleValue)
        this.position.copy(this.pivot).add(load)
        if (delta > 0) this.velocity.copy(this.position).sub(previous).divideScalar(delta)
        else this.velocity.set(0, 0, 0)
    }
}
