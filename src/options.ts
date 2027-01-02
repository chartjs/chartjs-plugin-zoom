import type { Chart, Color } from 'chart.js'
import type { GestureEvent } from './gestures'
import type { Point, ScaleRanges, ZoomFactors } from './types'

export type Mode = 'x' | 'y' | 'xy'
export type ModeFn = (context: { chart: Chart }) => Mode
export type ModeOption = Mode | ModeFn
export type ModifierKey = 'ctrl' | 'alt' | 'shift' | 'meta'
export type DrawTime = 'afterDraw' | 'afterDatasetsDraw' | 'beforeDraw' | 'beforeDatasetsDraw'
export type MouseButton = 'left' | 'middle' | 'right'
export type ZoomTrigger = 'api' | 'drag' | 'wheel' | 'pinch'
export type PanTrigger = 'api' | 'drag' | 'wheel'

export type RejectableStartEvent<T = Event | GestureEvent> = (context: {
  chart: Chart
  event: T
  point: Point
}) => boolean | undefined
export type RejectEvent<T = Event | GestureEvent> = (context: { chart: Chart; event: T }) => void

export type GenericEvent = (context: { chart: Chart }) => void

export interface WheelOptions {
  /**
   * Enable the zoom via mouse wheel
   */
  enabled?: boolean

  /**
   * Speed of zoom via mouse wheel
   * (percentage of zoom per notch of a mouse wheel; an event that scrolls less than
   * a notch, e.g. on a high resolution trackpad, zooms proportionally less)
   */
  speed?: number

  /**
   * Time in milliseconds without a zoom by the wheel after which `onZoomComplete`
   * is called. With `0` it is called as soon as an update is done, and updates
   * that follow each other without a pause can share one call.
   *
   * @default 250
   */
  completeDelay?: number

  /**
   * Modifier key required for zooming with mouse
   */
  modifierKey?: ModifierKey | null
}

export interface DragOptions {
  /**
   * Enable the zoom via drag
   */
  enabled?: boolean

  /**
   * Minimal zoom distance required before actually applying zoom
   */
  threshold?: number

  /**
   * Border color of the drag area
   */
  borderColor?: Color

  /**
   * Border width of the drag area
   */
  borderWidth?: number

  /**
   * Background color of the drag area
   */
  backgroundColor?: Color

  /**
   * Modifier key required for drag-to-zoom
   */
  modifierKey?: ModifierKey | null

  /**
   * Draw time required for drag-to-zoom
   */
  drawTime?: DrawTime

  /**
   * Maintain aspect ratio of the drag rectangle
   */
  maintainAspectRatio?: boolean
}

export interface PinchOptions {
  /**
   * Enable the zoom via pinch
   */
  enabled?: boolean
}

/**
 * Container for zoom options
 */
export interface ZoomOptions {
  /**
   * Zooming directions. Remove the appropriate direction to disable
   * E.g. 'y' would only allow zooming in the y direction
   * A function that is called as the user is zooming and returns the
   * available directions can also be used:
   *    mode: function({ chart }) {
   *      return 'xy';
   *    },
   */
  mode?: ModeOption

  /**
   * Options of the mouse wheel mode
   */
  wheel?: WheelOptions

  /**
   * Options of the drag-to-zoom mode
   */
  drag?: DragOptions

  /**
   * Options of the pinch mode
   */
  pinch?: PinchOptions

  scaleMode?: ModeOption
  /** @deprecated Use scaleMode instead */
  overScaleMode?: ModeOption

  /**
   * Function called while the user is zooming.
   *
   * `ranges` holds the scales the zoom set a range on with the range each has
   * after it. `amount` is what was asked for when zooming by a factor (the wheel, a
   * pinch, `chart.zoom()`); a zoom to a rectangle or to a range has none.
   */
  onZoom?: (context: { chart: Chart; trigger: ZoomTrigger; ranges: ScaleRanges; amount?: ZoomFactors }) => void

  /**
   * Function called once zooming is completed
   */
  onZoomComplete?: GenericEvent

  /**
   * Function called when wheel input occurs without the modifier key and does not pan (see `pan.wheel`)
   */
  onZoomRejected?: RejectEvent<Event>

  onZoomStart?: RejectableStartEvent<Event>
}

export interface PanWheelOptions {
  /**
   * Enable panning with the mouse wheel or a touchpad. Requires `pan.enabled`
   */
  enabled?: boolean

  /**
   * Time in milliseconds without panning by the wheel after which `onPanComplete`
   * is called. With `0` it is called as soon as an update is done, and updates
   * that follow each other without a pause can share one call.
   *
   * @default 250
   */
  completeDelay?: number

  /**
   * Modifier key required for panning with the wheel
   */
  modifierKey?: ModifierKey | null
}

/**
 * Container for pan options
 */
export interface PanOptions {
  /**
   * Boolean to enable panning
   */
  enabled?: boolean

  /**
   * Panning directions. Remove the appropriate direction to disable
   * E.g. 'y' would only allow panning in the y direction
   * A function that is called as the user is panning and returns the
   * available directions can also be used:
   *   mode: function({ chart }) {
   *     return 'xy';
   *   },
   */
  mode?: ModeOption

  /**
   * Modifier key required for dragging to pan with the mouse
   */
  modifierKey?: ModifierKey | null

  /**
   * Mouse button that pans. Touch and pen input always pan.
   */
  button?: MouseButton

  scaleMode?: ModeOption
  /** @deprecated Use scaleMode instead */
  overScaleMode?: ModeOption

  /**
   * Minimal pan distance required before actually applying pan
   */
  threshold?: number

  /**
   * Options of panning with the mouse wheel or a touchpad
   */
  wheel?: PanWheelOptions

  /**
   * Function called while the user is panning.
   *
   * `delta` is the distance in pixels the pan was asked for, in the same
   * direction for a drag and the wheel, and `ranges` holds the scales the pan
   * set a range on with the range each has after it. The wheel events that are
   * applied together in one frame are added up in `delta`. For the wheel it is
   * called when a range was set or a scale moved, also if nothing moved on
   * screen.
   */
  onPan?: (context: { chart: Chart; trigger: PanTrigger; delta: Point; ranges: ScaleRanges }) => void

  /**
   * Function called once panning is completed
   */
  onPanComplete?: GenericEvent

  /**
   * Function called when pan fails because modifier key was not detected.
   * The event is the normalized gesture event that failed.
   */
  onPanRejected?: RejectEvent<GestureEvent>

  onPanStart?: RejectableStartEvent<GestureEvent>
}

export interface ScaleLimits {
  min?: number | 'original'
  max?: number | 'original'
  minRange?: number
  maxRange?: number
}

export interface LimitOptions {
  // Scale limits, indexed by the scale's ID (key) or by axis (x/y)
  [axisId: string]: ScaleLimits
}

export interface ZoomPluginOptions {
  pan?: PanOptions
  limits?: LimitOptions
  zoom?: ZoomOptions
}
