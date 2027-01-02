import { almostEquals, isNullOrUndef, isNumber, valueOrDefault } from 'chart.js/helpers'
import { getState, type State } from './state'
import type { Scale, TimeScale, TimeUnit } from 'chart.js'
import type { LimitOptions, ScaleLimits } from './options'
import type { Point, ScaleRange } from './types'

export type ZoomFunction = (scale: Scale, zoom: number, center: Point, limits: LimitOptions) => boolean
export type ZoomRectFunction = (scale: Scale, from: number, to: number, limits: LimitOptions) => boolean
export type PanFunction = (scale: Scale, delta: number, limits: LimitOptions) => boolean

const isTimeScale = (scale: Scale): scale is TimeScale => scale.type === 'time'

const isNotNumber = (value?: number): value is undefined => value === undefined || isNaN(value)

export function zoomDelta(
  val: number | undefined,
  min: number | undefined,
  range: number,
  newRange: number
): ScaleRange {
  const minPercent = range && isNumber(val) && isNumber(min) ? Math.max(0, Math.min(1, (val - min) / range)) : 0
  const maxPercent = 1 - minPercent

  return {
    min: newRange * minPercent,
    max: newRange * maxPercent,
  }
}

function getValueAtPoint(scale: Scale, point: Point): number | undefined {
  const pixel = scale.isHorizontal() ? point.x : point.y

  return scale.getValueForPixel(pixel)
}

function linearZoomDelta(scale: Scale, zoom: number, center: Point): ScaleRange {
  const range = scale.max - scale.min
  const newRange = range * (zoom - 1)
  const centerValue = getValueAtPoint(scale, center)

  return zoomDelta(centerValue, scale.min, range, newRange)
}

function logarithmicZoomRange(scale: Scale, zoom: number, center: Point) {
  const centerValue = getValueAtPoint(scale, center)

  // Return the original range, if value could not be determined.
  if (centerValue === undefined) {
    return { min: scale.min, max: scale.max }
  }

  const logMin = Math.log10(scale.min)
  const logMax = Math.log10(scale.max)
  const logCenter = Math.log10(centerValue)
  const logRange = logMax - logMin
  const newLogRange = logRange * (zoom - 1)
  const delta = zoomDelta(logCenter, logMin, logRange, newLogRange)

  return {
    min: Math.pow(10, logMin + delta.min),
    max: Math.pow(10, logMax - delta.max),
  }
}

function getScaleLimits(scale: Scale, limits?: LimitOptions): ScaleLimits {
  return limits?.[scale.id] || limits?.[scale.axis] || {}
}

function getLimit(state: State, scale: Scale, scaleLimits: ScaleLimits, prop: 'min' | 'max', fallback: number): number {
  let limit = scaleLimits[prop]
  if (limit === 'original') {
    const original = state.originalScaleLimits[scale.id][prop]
    if (isNumber(original.options)) {
      return original.options
    }

    if (!isNullOrUndef(original.options)) {
      const parsed = scale.parse(original.options)
      if (isNumber(parsed)) {
        return parsed
      }
    }

    limit = original.scale
  }
  return valueOrDefault(limit, fallback)
}

function resolveLimits(scale: Scale, limits?: LimitOptions, pan = false) {
  const state = getState(scale.chart)
  const scaleLimits = getScaleLimits(scale, limits)
  return {
    minRange: scaleLimits.minRange ?? 0,
    // A nonlinear pan can change the numeric range without changing the zoom level.
    maxRange: pan ? Infinity : (scaleLimits.maxRange ?? Infinity),
    minLimit: getLimit(state, scale, scaleLimits, 'min', -Infinity),
    maxLimit: getLimit(state, scale, scaleLimits, 'max', Infinity),
  }
}

// What rounding can change in an end of a scale. It follows the size of the ends,
// not the length of the range between them.
export const roundingOf = ({ min, max }: ScaleRange<number>) =>
  Math.max(Math.abs(min), Math.abs(max)) * Number.EPSILON * 4

function linearRange(scale: Scale, pixel0: number, pixel1: number): ScaleRange {
  const v0 = scale.getValueForPixel(pixel0) ?? scale.min
  const v1 = scale.getValueForPixel(pixel1) ?? scale.max
  return {
    min: Math.min(v0, v1),
    max: Math.max(v0, v1),
  }
}

function fixRange(
  range: number,
  { min, max, minLimit, maxLimit }: { min: number; max: number; minLimit: number; maxLimit: number },
  state: State,
  scale: Scale
) {
  const offset = (range - max + min) / 2
  min -= offset
  max += offset

  // In case the values are really close to the original values, use the original values.
  const origLimits: ScaleLimits = { min: 'original', max: 'original' }
  const origMin = getLimit(state, scale, origLimits, 'min', -Infinity)
  const origMax = getLimit(state, scale, origLimits, 'max', Infinity)

  const epsilon = range / 1e6
  if (almostEquals(min, origMin, epsilon)) {
    min = origMin
  }
  if (almostEquals(max, origMax, epsilon)) {
    max = origMax
  }

  // Apply limits
  if (min < minLimit) {
    min = minLimit
    max = Math.min(minLimit + range, maxLimit)
  } else if (max > maxLimit) {
    max = maxLimit
    min = Math.max(maxLimit - range, minLimit)
  }

  return { min, max }
}

// A pan may not move further past a limit. One that moves back towards it is
// let through, so a view that the limits no longer cover (they follow the
// data) can be panned back inside them.
function movesPastLimit(scale: Scale, { min, max }: ScaleRange, minLimit: number, maxLimit: number) {
  return (min < minLimit && min < scale.min) || (max > maxLimit && max > scale.max)
}

// Whether a panned range is the one the scale has. A pan stopped at a limit
// computes its other end from the limit and the length of the range, and a limit
// given as a number can differ from the end the scale computed: either can
// change the last digits. Without a limit in the way the ranges have to be the
// same exactly, so that no pan is lost.
function isRangeOf(scale: Scale, { min, max }: ScaleRange, atLimit: boolean) {
  const tolerance = atLimit ? roundingOf(scale) : 0
  return Math.abs(min - scale.min) <= tolerance && Math.abs(max - scale.max) <= tolerance
}

// A request that the limits rule out as a whole, before any range is computed.
function isRuledOut(
  scale: Scale,
  { min, max }: ScaleRange,
  { minLimit, maxLimit, minRange, maxRange }: ReturnType<typeof resolveLimits>,
  zoom: boolean,
  pan: boolean
) {
  // A pan past a limit is stopped at the limit, by fixRange or by stopAtLimit.
  // What is dropped is a pan further out from a view the limits no longer
  // cover (they follow the data), which stays where it is until it is panned
  // back towards them, and a pan by zooming that crosses a limit all the
  // same: fixRange would change what such a scale shows.
  const outside = scale.min < minLimit || scale.max > maxLimit
  if (pan && (zoom || outside) && movesPastLimit(scale, { min, max }, minLimit, maxLimit)) {
    return true
  }
  // Repeated zooms at a range limit should not move the view towards the focal point.
  const scaleRange = scale.max - scale.min
  const requested = max - min
  return (
    zoom && ((requested <= minRange && scaleRange <= minRange) || (scaleRange >= maxRange && requested >= scaleRange))
  )
}

export function updateRange(
  scale: Scale,
  { min, max }: ScaleRange,
  limits?: LimitOptions,
  zoom = false,
  pan = false
): boolean {
  const state = getState(scale.chart)
  const { options: scaleOpts } = scale

  const resolved = resolveLimits(scale, limits, pan)
  const { minRange, maxRange, minLimit, maxLimit } = resolved

  if (isRuledOut(scale, { min, max }, resolved, zoom, pan)) {
    // No change, but return true to indicate no need to store the delta.
    return true
  }

  const range = zoom ? Math.max(minRange, Math.min(max - min, maxRange)) : scale.max - scale.min
  const newRange = fixRange(range, { min, max, minLimit, maxLimit }, state, scale)

  // Whether the pan reached for a limit is told by the range asked for: the one
  // fixRange returns may have been moved off the limit, back to an original end.
  if (pan && isRangeOf(scale, newRange, min <= minLimit || max >= maxLimit)) {
    // Already at the limit. The range is not written to the options: that
    // would pin a scale that has not been zoomed or panned to the range it
    // has now, and it would stop following its data.
    return true
  }

  scaleOpts.min = newRange.min
  scaleOpts.max = newRange.max

  state.updatedScaleLimits[scale.id] = newRange

  // return true if the scale range is changed
  return scale.parse(newRange.min) !== scale.min || scale.parse(newRange.max) !== scale.max
}

function zoomNumericalScale(scale: Scale, zoom: number, center: Point, limits: LimitOptions) {
  const delta = linearZoomDelta(scale, zoom, center)
  const newRange = { min: scale.min + delta.min, max: scale.max - delta.max }
  return updateRange(scale, newRange, limits, true)
}

function zoomLogarithmicScale(scale: Scale, zoom: number, center: Point, limits: LimitOptions) {
  const newRange = logarithmicZoomRange(scale, zoom, center)
  return updateRange(scale, newRange, limits, true)
}

function zoomRectNumericalScale(scale: Scale, from: number, to: number, limits: LimitOptions) {
  return updateRange(scale, linearRange(scale, from, to), limits, true)
}

const integerChange = (v: number) =>
  v === 0 || isNaN(v) ? 0 : v < 0 ? Math.min(Math.round(v), -1) : Math.max(Math.round(v), 1)

function existCategoryFromMaxZoom(scale: Scale) {
  const labels = scale.getLabels()
  const maxIndex = labels.length - 1

  if (scale.min > 0) {
    scale.min -= 1
  }
  if (scale.max < maxIndex) {
    scale.max += 1
  }
}

function zoomCategoryScale(scale: Scale, zoom: number, center: Point, limits: LimitOptions) {
  const delta = linearZoomDelta(scale, zoom, center)
  if (scale.min === scale.max && zoom < 1) {
    existCategoryFromMaxZoom(scale)
  }
  const newRange = { min: scale.min + integerChange(delta.min), max: scale.max - integerChange(delta.max) }

  return updateRange(scale, newRange, limits, true)
}

function scaleLength(scale: Scale) {
  return scale.isHorizontal() ? scale.width : scale.height
}

// Whether there are labels left to pan to in the direction of the delta.
function hasLabelsLeft(scale: Scale, delta: number, limits: LimitOptions) {
  const { minLimit, maxLimit } = resolveLimits(scale, limits)
  return delta < 0 ? scale.max < Math.min(scale.getLabels().length - 1, maxLimit) : scale.min > Math.max(0, minLimit)
}

function panCategoryScale(scale: Scale, delta: number, limits: LimitOptions) {
  const labels = scale.getLabels()
  const lastLabelIndex = labels.length - 1
  let { min, max } = scale
  // The visible range. Ticks can be skipped, and thus not reliable.
  const range = Math.max(max - min, 1)
  // How many pixels of delta is required before making a step. stepSize, but limited to max 1/10 of the scale length.
  // Intentionally kept fractional.
  const stepDelta = scaleLength(scale) / Math.max(range, 10)
  const stepSize = Math.round(Math.abs(delta / stepDelta))
  // A reversed scale has its labels in the opposite order along the pixels.
  if (scale.options.reverse) {
    delta = -delta
  }
  if (delta < -stepDelta) {
    max = Math.min(max + stepSize, lastLabelIndex)
    min = range === 1 ? max : max - range
  } else if (delta > stepDelta) {
    min = Math.max(0, min - stepSize)
    max = range === 1 ? min : min + range
  }

  if (min === scale.min && max === scale.max) {
    // Nothing to move. The range is not written to the options: that would pin
    // a scale that has not been zoomed or panned to the range it has now, and
    // it would stop following its labels. A delta that is short of a step is
    // kept for later, unless there is nowhere left to step to.
    return !hasLabelsLeft(scale, delta, limits)
  }

  return updateRange(scale, { min, max }, limits, false, true)
}

const OFFSETS: Record<TimeUnit, number> = {
  millisecond: 0,
  second: 500, // 500 ms
  minute: 30 * 1000, // 30 s
  hour: 30 * 60 * 1000, // 30 m
  day: 12 * 60 * 60 * 1000, // 12 h
  week: 3.5 * 24 * 60 * 60 * 1000, // 3.5 d
  month: 15 * 24 * 60 * 60 * 1000, // 15 d
  quarter: 60 * 24 * 60 * 60 * 1000, // 60 d
  year: 182 * 24 * 60 * 60 * 1000, // 182 d
}

function panOffset(scale: Scale) {
  if (isTimeScale(scale)) {
    const round = scale.options.time?.round
    return round ? OFFSETS[round] : 0
  }
  return 0
}

// Where a pan takes hold of a value.
const panPixel = (scale: Scale, value: number) => scale.getPixelForValue(value + panOffset(scale))

// The range a scale has when what it shows is moved by a number of pixels.
function pannedRange(scale: Scale, delta: number): ScaleRange {
  const move = (value: number) => scale.getValueForPixel(panPixel(scale, value) - delta) as number
  return { min: move(scale.min), max: move(scale.max) }
}

/**
 * A scale that is panned by zooming (see panNonLinearScale) cannot have its
 * range moved back inside a limit the way fixRange does it: that would change
 * what the scale shows. A pan that would cross a limit is made shorter
 * instead, so that it ends at the limit.
 */
function stopAtLimit(scale: Scale, range: ScaleRange, limits: LimitOptions): ScaleRange {
  const { minLimit, maxLimit } = resolveLimits(scale, limits)
  // The range when the given end of the scale is moved to a limit. An end that
  // is at the limit, give or take rounding, leaves the range as it is: computing
  // the other end again would not give the same number, and the difference would
  // count as a pan.
  const endAt = (end: number, limit: number): ScaleRange =>
    Math.abs(end - limit) <= roundingOf(scale)
      ? { min: scale.min, max: scale.max }
      : pannedRange(scale, panPixel(scale, end) - scale.getPixelForValue(limit))

  if (range.min < minLimit && scale.min >= minLimit) {
    return { min: minLimit, max: endAt(scale.min, minLimit).max }
  }
  if (range.max > maxLimit && scale.max <= maxLimit) {
    return { min: endAt(scale.max, maxLimit).min, max: maxLimit }
  }
  return range
}

function panNumericalScale(scale: Scale, delta: number, limits: LimitOptions, canZoom = false) {
  const range = pannedRange(scale, delta)
  if (isNotNumber(range.min) || isNotNumber(range.max)) {
    // NaN can happen for 0-dimension scales (either because they were configured
    // with min === max or because the chart has 0 plottable area).
    return true
  }
  return updateRange(scale, canZoom ? stopAtLimit(scale, range, limits) : range, limits, canZoom, true)
}

function panNonLinearScale(scale: Scale, delta: number, limits: LimitOptions) {
  return panNumericalScale(scale, delta, limits, true)
}

export const zoomFunctions: Record<string, ZoomFunction> = {
  category: zoomCategoryScale,
  default: zoomNumericalScale,
  logarithmic: zoomLogarithmicScale,
}

export const zoomRectFunctions: Record<string, ZoomRectFunction> = {
  default: zoomRectNumericalScale,
}

export const panFunctions: Record<string, PanFunction> = {
  category: panCategoryScale,
  default: panNumericalScale,
  logarithmic: panNonLinearScale,
  timeseries: panNonLinearScale,
}
