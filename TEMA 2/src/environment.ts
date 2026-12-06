import type { Rng } from './rng'

export type WindState = 'CALMA' | 'MODERADO' | 'RACHAS' | 'FUERTE'

export type EnvironmentLoad = {
  airborne: boolean
  ascending: boolean
  evading: boolean
  battery: number
}

export const WIND_TAKEOFF_LIMIT = 10
export const WIND_STRONG = 8
export const WIND_MODERATE = 2
export const WIND_GUST = 5
export const TEMPERATURE_POWER_LIMIT = 50
export const TEMPERATURE_CRITICAL = 54
export const GNSS_DEGRADED = 40
export const GNSS_INVALID = 15
export const GNSS_MAX_ERROR = 3
export const PROXIMITY_NOISE_SIGMA = 0.15
export const PROXIMITY_QUANTUM = 0.05
export const PROXIMITY_DROPOUT_PROBABILITY = 0.015
export const PROXIMITY_CONFIDENCE_HOLD = 0.5
export const PROXIMITY_MAX_DISTANCE = 35
export const WIND_DRIFT_FACTOR = 0.25

const WIND_BASE_MAX = 12
const WIND_MAX = 12
const GNSS_RATE = 16 / 3
const TEMPERATURE_HEATING = 0.9
const TEMPERATURE_COOLING = 0.6
const TEMPERATURE_GROUND_COOLING = 0.2
type Ramp = { from: number; to: number; duration: number; elapsed: number }
type GnssRamp = Ramp & { previousTarget: number }

export class Environment {
  private readonly rng: Rng
  private elapsed = 0
  private baseSpeed = 1.5
  private baseDirection = 45
  private gust = 0
  private readonly gustSigma = 0.9
  private readonly gustTheta = 1.2
  private speedValue = 0
  private stateValue: WindState = 'CALMA'
  private gnssQualityValue = 100
  private gnssTarget = 100
  private gnssErrorX = 0
  private gnssErrorZ = 0
  private temperatureValue = 24
  private lastProximity = PROXIMITY_MAX_DISTANCE
  private lowConfidenceUntil = 0
  private windRamp: Ramp | null = null
  private gnssRamp: GnssRamp | null = null
  private temperatureRamp: Ramp | null = null
  private load: EnvironmentLoad = { airborne: false, ascending: false, evading: false, battery: 100 }
  private events: string[] = []
  private windAlert = false
  private temperatureAlert = false
  private temperatureCriticalAlert = false
  private gnssDegradedAlert = false
  private gnssInvalidAlert = false

  constructor(rng: Rng) {
    this.rng = rng
  }

  get windSpeed(): number { return this.speedValue }
  get windDirection(): number { return this.baseDirection }
  get windState(): WindState { return this.stateValue }
  get gnssQuality(): number { return this.gnssQualityValue }
  get temperature(): number { return this.temperatureValue }
  get proximityConfidence(): number { return this.elapsed < this.lowConfidenceUntil ? 35 : 100 }
  get elapsedTime(): number { return this.elapsed }

  setWind(direction: number, speed: number): void {
    this.baseDirection = ((direction % 360) + 360) % 360
    this.baseSpeed = Math.max(0, Math.min(WIND_BASE_MAX, speed))
  }

  setGnssTarget(quality: number): void {
    this.gnssTarget = Math.max(0, Math.min(100, quality))
  }

  beginWindRamp(target: number, seconds: number): void {
    this.windRamp = {
      from: this.baseSpeed,
      to: Math.max(0, Math.min(WIND_BASE_MAX, target)),
      duration: Math.max(0.001, seconds),
      elapsed: 0,
    }
  }

  clearWindRamp(): void {
    if (this.windRamp) this.baseSpeed = this.windRamp.from
    this.windRamp = null
  }

  beginGnssRamp(target: number, seconds: number): void {
    const quality = Math.max(0, Math.min(100, target))
    this.gnssRamp = {
      from: this.gnssQualityValue,
      to: quality,
      duration: Math.max(0.001, seconds),
      elapsed: 0,
      previousTarget: this.gnssTarget,
    }
    this.gnssTarget = quality
  }

  clearGnssRamp(): void {
    if (this.gnssRamp) this.gnssTarget = this.gnssRamp.previousTarget
    this.gnssRamp = null
  }

  beginTemperatureRamp(target: number, seconds: number): void {
    this.temperatureRamp = {
      from: this.temperatureValue,
      to: Math.max(20, Math.min(60, target)),
      duration: Math.max(0.001, seconds),
      elapsed: 0,
    }
  }

  clearTemperatureRamp(): void {
    this.temperatureRamp = null
  }

  windVector(): { x: number; z: number } {
    const radians = this.baseDirection * Math.PI / 180
    return { x: Math.sin(radians) * this.speedValue, z: -Math.cos(radians) * this.speedValue }
  }

  reportedPosition(x: number, z: number): { x: number; y: number } {
    return { x: x + this.gnssErrorX, y: z + this.gnssErrorZ }
  }

  batteryFactor(battery: number): number {
    let factor = 1 + 0.04 * this.speedValue
    if (this.temperatureValue > TEMPERATURE_POWER_LIMIT) factor *= 1.1
    if (battery < 15 && (this.load.ascending || this.load.evading)) factor *= 1.25
    return factor
  }

  powerFactor(): number {
    return this.temperatureValue > TEMPERATURE_POWER_LIMIT ? 0.85 : 1
  }

  cellVoltage(battery: number): number {
    let sag = 0
    if (this.load.ascending || this.load.evading) sag += 0.15
    if (battery < 15) sag += 0.1
    if (this.speedValue > WIND_STRONG) sag += 0.05
    return Math.max(3, 3.3 + battery * 0.009 - sag)
  }

  readProximity(realDistance: number): number {
    if (this.rng.chance(PROXIMITY_DROPOUT_PROBABILITY)) {
      this.noteLowConfidence()
      return this.lastProximity
    }
    const noisy = Math.max(0, realDistance + this.rng.gaussian(0, PROXIMITY_NOISE_SIGMA))
    const quantized = Math.round(noisy / PROXIMITY_QUANTUM) * PROXIMITY_QUANTUM
    this.lastProximity = quantized
    return quantized
  }

  noteLowConfidence(): void {
    this.lowConfidenceUntil = this.elapsed + PROXIMITY_CONFIDENCE_HOLD
  }

  update(delta: number, load: EnvironmentLoad): void {
    if (delta <= 0) return
    this.load = load
    this.elapsed += delta

    if (this.windRamp) {
      this.windRamp.elapsed = Math.min(this.windRamp.duration, this.windRamp.elapsed + delta)
      const progress = this.windRamp.elapsed / this.windRamp.duration
      this.baseSpeed = this.windRamp.from + (this.windRamp.to - this.windRamp.from) * progress
    }
    const shock = this.rng.gaussian(0, 1)
    this.gust += -this.gustTheta * this.gust * delta + this.gustSigma * Math.sqrt(delta) * shock
    this.speedValue = Math.max(0, Math.min(WIND_MAX, this.baseSpeed + this.gust))
    this.stateValue = this.speedValue >= WIND_STRONG ? 'FUERTE'
      : this.speedValue >= WIND_GUST ? 'RACHAS'
        : this.speedValue >= WIND_MODERATE ? 'MODERADO' : 'CALMA'
    if (this.stateValue === 'FUERTE' && !this.windAlert) {
      this.windAlert = true
      this.events.push(`Entorno: viento FUERTE ${this.speedValue.toFixed(1)} m/s; consumo elevado`)
    } else if (this.stateValue !== 'FUERTE') {
      this.windAlert = false
    }

    if (this.gnssRamp) {
      this.gnssRamp.elapsed = Math.min(this.gnssRamp.duration, this.gnssRamp.elapsed + delta)
      const progress = this.gnssRamp.elapsed / this.gnssRamp.duration
      this.gnssQualityValue = this.gnssRamp.from + (this.gnssRamp.to - this.gnssRamp.from) * progress
    } else {
      const gnssStep = GNSS_RATE * delta
      this.gnssQualityValue += Math.max(-gnssStep, Math.min(gnssStep, this.gnssTarget - this.gnssQualityValue))
    }
    if (this.gnssQualityValue < GNSS_DEGRADED) {
      const bound = (GNSS_DEGRADED - this.gnssQualityValue) / GNSS_DEGRADED * GNSS_MAX_ERROR
      const stepX = this.rng.gaussian(0, 0.25) * Math.sqrt(delta)
      const stepZ = this.rng.gaussian(0, 0.25) * Math.sqrt(delta)
      this.gnssErrorX = Math.max(-bound, Math.min(bound, this.gnssErrorX + stepX))
      this.gnssErrorZ = Math.max(-bound, Math.min(bound, this.gnssErrorZ + stepZ))
    } else {
      this.gnssErrorX *= Math.max(0, 1 - delta)
      this.gnssErrorZ *= Math.max(0, 1 - delta)
    }
    if (this.gnssQualityValue < GNSS_INVALID && !this.gnssInvalidAlert) {
      this.gnssInvalidAlert = true
      this.events.push('GNSS invalido (<15 %): navegacion suspendida')
    } else if (this.gnssQualityValue >= GNSS_INVALID) {
      this.gnssInvalidAlert = false
    }
    if (this.gnssQualityValue < GNSS_DEGRADED && !this.gnssDegradedAlert) {
      this.gnssDegradedAlert = true
      this.events.push('GNSS degradado (<40 %): posicion reportada con deriva')
    } else if (this.gnssQualityValue >= GNSS_DEGRADED) {
      this.gnssDegradedAlert = false
    }

    const heat = (load.airborne ? 2 : 0)
      + (load.ascending ? 5 : 0)
      + (load.evading ? 6 : 0)
      + this.speedValue * 0.15
    const target = 24 + (100 - load.battery) * 0.18 + heat
    const rate = target > this.temperatureValue
      ? TEMPERATURE_HEATING
      : load.airborne ? TEMPERATURE_COOLING : TEMPERATURE_GROUND_COOLING
    this.temperatureValue += Math.max(-rate * delta, Math.min(rate * delta, target - this.temperatureValue))
    if (this.temperatureRamp) {
      this.temperatureRamp.elapsed = Math.min(this.temperatureRamp.duration, this.temperatureRamp.elapsed + delta)
      const progress = this.temperatureRamp.elapsed / this.temperatureRamp.duration
      this.temperatureValue = this.temperatureRamp.from + (this.temperatureRamp.to - this.temperatureRamp.from) * progress
    }
    this.temperatureValue = Math.max(20, Math.min(60, this.temperatureValue))
    if (this.temperatureValue > TEMPERATURE_POWER_LIMIT && !this.temperatureAlert) {
      this.temperatureAlert = true
      this.events.push('Temperatura del pack > 50 C: potencia reducida 15 %')
    } else if (this.temperatureValue <= TEMPERATURE_POWER_LIMIT) {
      this.temperatureAlert = false
    }
    if (this.temperatureValue > TEMPERATURE_CRITICAL && !this.temperatureCriticalAlert) {
      this.temperatureCriticalAlert = true
      this.events.push('ADVERTENCIA CRITICA: temperatura del pack > 54 C')
    } else if (this.temperatureValue <= TEMPERATURE_CRITICAL) {
      this.temperatureCriticalAlert = false
    }
  }

  drainEvents(): string[] {
    const events = this.events
    this.events = []
    return events
  }

  reset(): void {
    this.elapsed = 0
    this.baseSpeed = 1.5
    this.baseDirection = 45
    this.gust = 0
    this.speedValue = 0
    this.stateValue = 'CALMA'
    this.gnssQualityValue = 100
    this.gnssTarget = 100
    this.gnssErrorX = 0
    this.gnssErrorZ = 0
    this.temperatureValue = 24
    this.lastProximity = PROXIMITY_MAX_DISTANCE
    this.lowConfidenceUntil = 0
    this.windRamp = null
    this.gnssRamp = null
    this.temperatureRamp = null
    this.load = { airborne: false, ascending: false, evading: false, battery: 100 }
    this.events = []
    this.windAlert = false
    this.temperatureAlert = false
    this.temperatureCriticalAlert = false
    this.gnssDegradedAlert = false
    this.gnssInvalidAlert = false
  }
}
