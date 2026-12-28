import { directionEnabled, debounce, getEnabledScalesByPoint, keyNotPressed, getModifierKey, keyPressed } from './utils'
import { clearHover, panByDistance, zoom, zoomRect } from './core'
import { getRelativePosition, _isPointInArea, requestAnimFrame } from 'chart.js/helpers'
import { getState, type HandlerName, type State, type WheelPan, type WheelZoom } from './state'
import type { Chart, ChartArea } from 'chart.js'
import type { ModeOption, PanOptions, ZoomOptions, ZoomPluginOptions } from './options'
import type { Point } from './types'

const clamp = (x: number, from: number, to: number): number => Math.min(to, Math.max(from, x))

function removeHandler(chart: Chart, type: HandlerName) {
  const { handlers, targets } = getState(chart)
  const handler = handlers[type]
  const target = targets[type]
  if (handler && target) {
    target.removeEventListener(type, handler)
    delete handlers[type]
  }
}

type EventHandler<T extends Event> = (chart: Chart, event: T, options: ZoomPluginOptions) => void

function addHandler<T extends Event>(
  chart: Chart,
  target: HTMLCanvasElement | Document,
  type: HandlerName,
  handler: EventHandler<T>
) {
  const { handlers, options, targets } = getState(chart)
  const oldHandler = handlers[type]
  if (oldHandler && targets[type] === target) {
    // already attached
    return
  }
  removeHandler(chart, type)
  const listener = (handlers[type] = (event) => handler(chart, event as T, options))
  targets[type] = target

  // `passive: false` for wheel events, to prevent chrome warnings. Use default value for other events.
  const passive = type === 'wheel' ? false : undefined
  target.addEventListener(type, listener, { passive })
}

export function mouseMove(chart: Chart, event: MouseEvent) {
  const state = getState(chart)
  if (state.dragStart) {
    if (!state.dragging) {
      clearHover(chart)
    }
    state.dragging = true
    state.dragEnd = event
    chart.draw()
  }
}

function keyDown(chart: Chart, event: KeyboardEvent) {
  const state = getState(chart)
  if (!state.dragStart || event.key !== 'Escape') {
    return
  }

  removeHandler(chart, 'keydown')
  state.dragging = false
  state.dragStart = state.dragEnd = undefined
  chart.draw()
}

function getPointPosition(event: MouseEvent, chart: Chart) {
  if (event.target !== chart.canvas) {
    const canvasArea = chart.canvas.getBoundingClientRect()
    return {
      x: event.clientX - canvasArea.left,
      y: event.clientY - canvasArea.top,
    }
  }
  return getRelativePosition(event, chart)
}

function zoomStart(chart: Chart, event: MouseEvent, zoomOptions: ZoomOptions): boolean | void {
  const { onZoomStart, onZoomRejected } = zoomOptions
  if (onZoomStart) {
    const point = getPointPosition(event, chart)
    if (onZoomStart?.({ chart, event, point }) === false) {
      onZoomRejected?.({ chart, event })
      return false
    }
  }
}

export function mouseDown(chart: Chart, event: MouseEvent): void {
  if (chart.legend) {
    const point = getRelativePosition(event, chart)
    if (_isPointInArea(point, chart.legend)) {
      return
    }
  }
  const state = getState(chart)
  const { pan: panOptions, zoom: zoomOptions = {} } = state.options
  if (
    event.button !== 0 ||
    keyPressed(getModifierKey(panOptions), event) ||
    keyNotPressed(getModifierKey(zoomOptions.drag), event)
  ) {
    return zoomOptions.onZoomRejected?.({ chart, event })
  }

  if (zoomStart(chart, event, zoomOptions) === false) {
    return
  }
  state.dragStart = event

  addHandler(chart, chart.canvas.ownerDocument, 'mousemove', mouseMove)
  addHandler(chart, window.document, 'keydown', keyDown)
}

function applyAspectRatio(
  { begin, end }: { begin: { x: number; y: number }; end: { x: number; y: number } },
  aspectRatio: number
) {
  let width = end.x - begin.x
  let height = end.y - begin.y
  const ratio = Math.abs(width / height)

  if (ratio > aspectRatio) {
    width = Math.sign(width) * Math.abs(height * aspectRatio)
  } else if (ratio < aspectRatio) {
    height = Math.sign(height) * Math.abs(width / aspectRatio)
  }

  end.x = begin.x + width
  end.y = begin.y + height
}

type Rect = { top?: number; left?: number; right?: number; bottom?: number }
function applyMinMaxProps(
  rect: Rect,
  chartArea: ChartArea,
  points: { begin: Point; end: Point },
  { min, max, prop }: { min: keyof Rect; max: keyof Rect; prop: 'x' | 'y' }
) {
  rect[min] = clamp(Math.min(points.begin[prop], points.end[prop]), chartArea[min], chartArea[max])
  rect[max] = clamp(Math.max(points.begin[prop], points.end[prop]), chartArea[min], chartArea[max])
}

function getRelativePoints(
  chart: Chart,
  pointEvents: { dragStart: MouseEvent; dragEnd: MouseEvent },
  maintainAspectRatio?: boolean
) {
  const points = {
    begin: getPointPosition(pointEvents.dragStart, chart),
    end: getPointPosition(pointEvents.dragEnd, chart),
  }

  if (maintainAspectRatio) {
    const aspectRatio = chart.chartArea.width / chart.chartArea.height
    applyAspectRatio(points, aspectRatio)
  }

  return points
}

export function computeDragRect(
  chart: Chart,
  mode: ModeOption | undefined,
  pointEvents: { dragStart: MouseEvent; dragEnd: MouseEvent },
  maintainAspectRatio: boolean | undefined
) {
  const xEnabled = directionEnabled(mode, 'x', chart)
  const yEnabled = directionEnabled(mode, 'y', chart)
  const { top, left, right, bottom, width: chartWidth, height: chartHeight } = chart.chartArea
  const rect = { top, left, right, bottom }

  const points = getRelativePoints(chart, pointEvents, maintainAspectRatio && xEnabled && yEnabled)

  if (xEnabled) {
    applyMinMaxProps(rect, chart.chartArea, points, { min: 'left', max: 'right', prop: 'x' })
  }

  if (yEnabled) {
    applyMinMaxProps(rect, chart.chartArea, points, { min: 'top', max: 'bottom', prop: 'y' })
  }

  const width = rect.right - rect.left
  const height = rect.bottom - rect.top

  return {
    ...rect,
    width,
    height,
    zoomX: xEnabled && width ? 1 + (chartWidth - width) / chartWidth : 1,
    zoomY: yEnabled && height ? 1 + (chartHeight - height) / chartHeight : 1,
  }
}

export function mouseUp(chart: Chart, event: MouseEvent) {
  const state = getState(chart)
  if (!state.dragStart) {
    return
  }

  removeHandler(chart, 'mousemove')
  const { mode, onZoomComplete, drag } = state.options.zoom ?? {}
  const { threshold = 0, maintainAspectRatio } = drag ?? {}
  const rect = computeDragRect(chart, mode, { dragStart: state.dragStart, dragEnd: event }, maintainAspectRatio)
  const distanceX = directionEnabled(mode, 'x', chart) ? rect.width : 0
  const distanceY = directionEnabled(mode, 'y', chart) ? rect.height : 0
  const distance = Math.sqrt(distanceX * distanceX + distanceY * distanceY)

  // Remove drag start and end before chart render to stop drawing selected area
  state.dragStart = state.dragEnd = undefined

  if (distance <= threshold) {
    state.dragging = false
    chart.draw()
    return
  }

  zoomRect(chart, { x: rect.left, y: rect.top }, { x: rect.right, y: rect.bottom }, 'zoom', 'drag')

  state.dragging = false
  state.filterNextClick = true
  onZoomComplete?.({ chart })
}

function wheelPreconditions(chart: Chart, event: WheelEvent, zoomOptions: ZoomOptions): true | void {
  // Before preventDefault, check if the modifier key required and pressed
  if (keyNotPressed(getModifierKey(zoomOptions.wheel), event)) {
    zoomOptions.onZoomRejected?.({ chart, event })
    return
  }

  if (zoomStart(chart, event, zoomOptions) === false) {
    return
  }

  // Prevent the event from triggering the default behavior (e.g. content scrolling).
  if (event.cancelable) {
    event.preventDefault()
  }

  // Firefox always fires the wheel event twice:
  // First without the delta and right after that once with the delta properties.
  if (event.deltaY === undefined) {
    return
  }
  return true
}

// Scrolled distance that zooms by the full `speed`, which is about what one notch of a
// physical mouse wheel reports. Longer distances are capped to it, so that a single
// event cannot zoom the chart away.
const MAX_DELTA = 24

// What a browser calls a line when it reports the wheel in lines instead of pixels.
const LINE_HEIGHT = 16

/**
 * The scrolled distance in pixels. `deltaX` and `deltaY` are in the unit `deltaMode`
 * names: Firefox can report a wheel notch as 3 lines where Chrome reports 100 pixels,
 * and read as pixels those 3 lines would zoom by an eighth of a notch.
 */
function wheelDistance(delta: number, deltaMode: number, pageSize: number): number {
  switch (deltaMode) {
    case WheelEvent.DOM_DELTA_LINE:
      return delta * LINE_HEIGHT
    case WheelEvent.DOM_DELTA_PAGE:
      return delta * pageSize
    default:
      return delta
  }
}

// A zoom by `a` leaves `2 - a` of the range, so two zooms in a row leave the
// product of what each leaves.
const combineZoom = (a: number, b: number) => 2 - (2 - a) * (2 - b)

function cancelWheelFrame(state: State) {
  if (state.wheelFrame !== undefined) {
    cancelAnimationFrame(state.wheelFrame)
  }
  state.wheelFrame = state.wheelZoom = undefined
}

// Zooms, and requests a frame in which to zoom by what the wheel events until
// then add up to. As long as there is something to do in that frame, the next
// one is requested as well, so that a steady stream of events gives one chart
// update per frame.
function zoomByWheel(chart: Chart, state: State, amount: WheelZoom) {
  zoom(chart, amount, 'zoom', 'wheel')
  // Started here and not by the event, so that the call follows the zoom also
  // when the zoom waits for a frame that is further away than the delay.
  state.completeWheelZoom?.()
  // Where there is no window, the helper calls back at once and returns
  // nothing, so every event zooms right away.
  //
  // Where there is a window, the helper is window.requestAnimationFrame
  // itself, which throws unless called on the window. The UMD bundle calls it
  // as a method of Chart.helpers, so it is called on globalThis explicitly:
  // the window in a browser, and defined where there is none.
  state.wheelFrame = requestAnimFrame.call(globalThis, () => {
    const pending = state.wheelZoom
    state.wheelFrame = state.wheelZoom = undefined
    if (pending) {
      zoomByWheel(chart, state, pending)
    }
  })
}

/**
 * A touchpad sends wheel events faster than a large chart can update. Updating
 * for each of them makes the events queue up behind the updates, and the chart
 * falls further and further behind the gesture.
 *
 * The first event zooms right away. The ones that follow before the next frame
 * are added up and applied together in that frame.
 */
function queueWheelZoom(chart: Chart, state: State, amount: WheelZoom) {
  if (state.wheelFrame === undefined) {
    zoomByWheel(chart, state, amount)
    return
  }
  const pending = state.wheelZoom
  state.wheelZoom = pending
    ? { x: combineZoom(pending.x, amount.x), y: combineZoom(pending.y, amount.y), focalPoint: amount.focalPoint }
    : amount
}

// Whether a wheel event pans, when both panning and zooming may use the wheel.
function isWheelPan(event: WheelEvent, panOptions: PanOptions | undefined, zoomOptions: ZoomOptions) {
  if (!panOptions?.enabled || !panOptions.wheel?.enabled) {
    return false
  }
  const key = panOptions.wheel.modifierKey
  // With ctrl the wheel zooms the page, and a pinch on a touchpad arrives as
  // such an event too.
  if (event.ctrlKey && key !== 'ctrl') {
    return false
  }
  if (key) {
    return !!keyPressed(key, event)
  }
  const { wheel: zoomWheel } = zoomOptions
  return !zoomWheel?.enabled || !!keyNotPressed(getModifierKey(zoomWheel), event)
}

function cancelWheelPanFrame(state: State) {
  if (state.wheelPanFrame !== undefined) {
    cancelAnimationFrame(state.wheelPanFrame)
  }
  state.wheelPanFrame = state.wheelPan = undefined
}

// Pans, and if the chart used the distance, requests a frame in which to pan by
// what the wheel events until then add up to. Returns false if it did not.
function panByWheel(chart: Chart, state: State, { x, y, point }: WheelPan): boolean {
  const scales = getEnabledScalesByPoint(state.options.pan, point, chart)
  const { told, result } = panByDistance(chart, { x, y }, scales)
  state.wheelPanned ||= told
  // onPanComplete follows onPan, also when the event is left to the page.
  // As in zoomByWheel, started here and not by the event.
  if (told || (result === 'waiting' && state.wheelPanned)) {
    state.completeWheelPan?.()
  }
  if (result === 'stuck') {
    return false
  }
  // See zoomByWheel for the `call`.
  state.wheelPanFrame = requestAnimFrame.call(globalThis, () => {
    const pending = state.wheelPan
    state.wheelPanFrame = state.wheelPan = undefined
    if (pending) {
      panByWheel(chart, state, pending)
    }
  })
  return true
}

// The larger of the two distances, for both directions.
const eitherWay = ({ deltaX, deltaY }: WheelEvent) => {
  const delta = Math.abs(deltaX) > Math.abs(deltaY) ? deltaX : deltaY
  return { deltaX: delta, deltaY: delta }
}

// What the chart should move by, in pixels: the content goes against the
// scroll, as that of a page does. Undefined if the event is for the page: it
// cannot be split, so it goes where its larger part points.
function wheelPanAmount(chart: Chart, event: WheelEvent, panOptions: PanOptions): WheelPan | undefined {
  const rect = chart.canvas.getBoundingClientRect()
  const point = { x: event.clientX - rect.left, y: event.clientY - rect.top }
  const scales = getEnabledScalesByPoint(panOptions, point, chart)
  const horizontal = scales.some((scale) => scale.isHorizontal())
  const vertical = scales.some((scale) => !scale.isHorizontal())

  // Some browsers report shift and the wheel as a horizontal scroll, others do
  // not. When shift is what pans and there is only one way to go, both do.
  const oneWay = panOptions.wheel?.modifierKey === 'shift' && horizontal !== vertical
  const { deltaX, deltaY } = oneWay ? eitherWay(event) : event

  const usedX = horizontal ? deltaX : 0
  const usedY = vertical ? deltaY : 0
  if (Math.max(Math.abs(usedX), Math.abs(usedY)) < Math.max(Math.abs(deltaX), Math.abs(deltaY))) {
    return
  }
  const x = usedX ? -wheelDistance(usedX, event.deltaMode, rect.width) : 0
  const y = usedY ? -wheelDistance(usedY, event.deltaMode, rect.height) : 0
  return x || y ? { x, y, point } : undefined
}

// The first event pans right away, and the ones that follow before the next
// frame are added up, as in queueWheelZoom. An event is taken from the page only
// if the chart uses it.
function wheelPan(chart: Chart, state: State, event: WheelEvent, panOptions: PanOptions) {
  // An event that cannot be cancelled is already scrolling the page.
  if (!event.cancelable) {
    return
  }
  const amount = wheelPanAmount(chart, event, panOptions)
  if (!amount) {
    return
  }
  if (state.wheelPanFrame === undefined) {
    if (!panByWheel(chart, state, amount)) {
      return
    }
  } else {
    const pending = state.wheelPan
    state.wheelPan = pending ? { x: pending.x + amount.x, y: pending.y + amount.y, point: amount.point } : amount
  }
  event.preventDefault()
}

export function wheel(chart: Chart, event: WheelEvent & { target?: HTMLCanvasElement }) {
  const state = getState(chart)
  const {
    options: { pan: panOptions, zoom: zoomOptions = {} },
  } = state

  if (isWheelPan(event, panOptions, zoomOptions)) {
    wheelPan(chart, state, event, panOptions as PanOptions)
    return
  }

  // The listener is also there for panning alone.
  if (!zoomOptions.wheel?.enabled || !wheelPreconditions(chart, event, zoomOptions)) {
    return
  }

  const rect = event.target?.getBoundingClientRect()
  const distance = wheelDistance(event.deltaY, event.deltaMode, rect.height)
  const delta = Math.sign(distance) * Math.min(MAX_DELTA, Math.abs(distance))
  const speed = (zoomOptions?.wheel?.speed ?? 0.1) * (Math.abs(delta) / MAX_DELTA)
  const percentage = delta >= 0 ? 2 - 1 / (1 - speed) : 1 + speed
  const amount = {
    x: percentage,
    y: percentage,
    focalPoint: {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    },
  }

  queueWheelZoom(chart, state, amount)
}

export function addListeners(chart: Chart, options: ZoomPluginOptions) {
  const canvas = chart.canvas
  const { wheel: wheelOptions, drag: dragOptions } = options.zoom ?? {}
  const panWheel = !!(options.pan?.enabled && options.pan.wheel?.enabled)
  const state = getState(chart)

  // Install listeners. Do this dynamically based on options so that we can turn zoom on and off
  // We also want to make sure listeners aren't always on. E.g. if you're scrolling down a page
  // and the mouse goes over a chart you don't want it intercepted unless the plugin is enabled
  if (wheelOptions?.enabled || panWheel) {
    addHandler(chart, canvas, 'wheel', wheel)
  } else {
    removeHandler(chart, 'wheel')
  }
  if (wheelOptions?.enabled) {
    // Made once: every zoom updates the chart, which brings us back here.
    state.completeWheelZoom ||= debounce(
      () => {
        // Not for a chart that has been destroyed in the meantime.
        if (chart.canvas) {
          state.options.zoom?.onZoomComplete?.({ chart })
        }
      },
      () => state.options.zoom?.wheel?.completeDelay
    )
  } else {
    cancelWheelFrame(state)
  }
  if (panWheel) {
    // Made once: every pan updates the chart, which brings us back here.
    state.completeWheelPan ||= debounce(
      () => {
        state.wheelPanned = false
        // Not for a chart that has been destroyed in the meantime.
        if (chart.canvas) {
          state.options.pan?.onPanComplete?.({ chart })
        }
      },
      () => state.options.pan?.wheel?.completeDelay
    )
  } else {
    cancelWheelPanFrame(state)
  }
  if (dragOptions?.enabled) {
    addHandler(chart, canvas, 'mousedown', mouseDown)
    addHandler(chart, canvas.ownerDocument, 'mouseup', mouseUp)
  } else {
    removeHandler(chart, 'mousedown')
    removeHandler(chart, 'mousemove')
    removeHandler(chart, 'mouseup')
    removeHandler(chart, 'keydown')
  }
}

export function removeListeners(chart: Chart) {
  cancelWheelFrame(getState(chart))
  cancelWheelPanFrame(getState(chart))
  removeHandler(chart, 'mousedown')
  removeHandler(chart, 'mousemove')
  removeHandler(chart, 'mouseup')
  removeHandler(chart, 'wheel')
  removeHandler(chart, 'click')
  removeHandler(chart, 'keydown')
}
