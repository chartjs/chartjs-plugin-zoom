import { Chart } from 'chart.js'
import type { ZoomPluginOptions } from './options'
import type { Point, ScaleRange } from './types'

export type OriginalLimits = { min: { scale?: number; options?: unknown }; max: { scale?: number; options?: unknown } }
export type OriginalScaleLimits = Record<string, OriginalLimits>
export type UpdatedScaleLimits = Record<string, ScaleRange>

export type HandlerFunctions = {
  click: (chart: Chart, event: MouseEvent, options: ZoomPluginOptions) => void
  keydown: (chart: Chart, event: KeyboardEvent) => void
  mousedown: (chart: Chart, event: MouseEvent, options: ZoomPluginOptions) => void
  mousemove: (chart: Chart, event: MouseEvent, options: ZoomPluginOptions) => void
  mouseup: (chart: Chart, event: MouseEvent, options: ZoomPluginOptions) => void
  wheel: (chart: Chart, event: WheelEvent) => void
}
export type HandlerName = keyof HandlerFunctions
export type HandlerFunction = HandlerFunctions[HandlerName]
export type Handler = EventListener
export type Handlers = Partial<Record<HandlerName, Handler>>

export type HandlerTarget = Partial<Record<HandlerName, HTMLCanvasElement | Document>>

export type WheelZoom = { x: number; y: number; focalPoint: Point }
/** A distance in pixels to pan by, and where the pointer was. */
export type WheelPan = { x: number; y: number; point: Point }

export interface State {
  originalScaleLimits: OriginalScaleLimits
  updatedScaleLimits: UpdatedScaleLimits
  handlers: Handlers
  targets: HandlerTarget
  panDelta: Record<string, number>
  dragging: boolean
  panning: boolean
  updating?: boolean
  options: ZoomPluginOptions
  dragStart?: MouseEvent
  dragEnd?: MouseEvent
  filterNextClick?: boolean
  scale?: number | null
  delta?: Point | null
  panScales?: string[]
  /** The frame in which the wheel events that came after the last zoom are applied. */
  wheelFrame?: number
  wheelZoom?: WheelZoom
  /** Calls `onZoomComplete` once the wheel has been still for `zoom.wheel.completeDelay`. */
  completeWheelZoom?: () => void
  /** The same as `wheelFrame` and `wheelZoom`, for panning. */
  wheelPanFrame?: number
  wheelPan?: WheelPan
  /** Set from the first wheel event that moves a scale until `onPanComplete`. */
  wheelPanned?: boolean
  /** Calls `onPanComplete` once the wheel has been still for `pan.wheel.completeDelay`. */
  completeWheelPan?: () => void
}

const chartStates = new WeakMap<Chart, State>()

export function getState(chart: Chart): State {
  let state = chartStates.get(chart)
  if (!state) {
    state = {
      originalScaleLimits: {},
      updatedScaleLimits: {},
      handlers: {},
      options: {},
      targets: {},
      panDelta: {},
      dragging: false,
      panning: false,
    }
    chartStates.set(chart, state)
  }
  return state
}

export function removeState(chart: Chart) {
  chartStates.delete(chart)
}
