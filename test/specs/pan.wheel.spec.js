import { Chart } from 'chart.js'
import { acquireChart } from 'chartjs-test-utils'
import { nextFrame, simulatePan, triggerWheelEvent, withFakeTimers } from '../utils.js'

const LINES = 1
const PAGES = 2

const points = [
  { x: 0, y: 0 },
  { x: 100, y: 100 },
]

function createChart({ pan = {}, zoom, limits, scales, fixture } = {}) {
  const config = {
    type: 'scatter',
    data: { datasets: [{ data: points }] },
    options: {
      scales: scales ?? { x: { min: 40, max: 60 }, y: { min: 40, max: 60 } },
      plugins: {
        zoom: {
          pan: { enabled: true, mode: 'xy', wheel: { enabled: true }, ...pan },
          zoom,
          limits,
        },
      },
    },
  }
  return acquireChart(config, fixture)
}

const labels = Array.from({ length: 20 }, (_, i) => `label ${i}`)

function createCategoryChart({ min, max, pan = {}, limits }) {
  return acquireChart({
    type: 'line',
    data: { labels, datasets: [{ data: labels.map((_, i) => i) }] },
    options: {
      scales: { x: { min, max } },
      plugins: { zoom: { pan: { enabled: true, mode: 'x', wheel: { enabled: true }, ...pan }, limits } },
    },
  })
}

// A wheel event in the middle of the chart area, unless a position is given.
function wheel(chart, init) {
  const { left, right, top, bottom } = chart.chartArea
  return triggerWheelEvent(chart, { x: (left + right) / 2, y: (top + bottom) / 2, ...init })
}

async function wheelThenFrame(chart, init) {
  const event = wheel(chart, init)
  await nextFrame()
  return event
}

const expectRange = (chart, id, min, max) => {
  expect(chart.scales[id].min).toBeCloseTo(min, 8)
  expect(chart.scales[id].max).toBeCloseTo(max, 8)
}

// What a scrolled distance in pixels is on a scale that shows 20 units.
const onX = (chart, pixels) => (pixels * 20) / chart.scales.x.width
const onY = (chart, pixels) => (pixels * 20) / chart.scales.y.height

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

describe('pan with wheel', function () {
  describe('off by default', function () {
    for (const [name, pan] of [
      ['without the option', { wheel: undefined }],
      ['when pan is disabled', { enabled: false }],
    ]) {
      it(`should leave the event to the page ${name}`, function () {
        const onZoomRejected = vi.fn()
        const chart = createChart({ pan, zoom: { onZoomRejected } })

        const event = wheel(chart, { deltaX: 100, deltaY: 100 })

        expect(event.defaultPrevented).toBe(false)
        expectRange(chart, 'x', 40, 60)
        expectRange(chart, 'y', 40, 60)
        expect(onZoomRejected).not.toHaveBeenCalled()
      })

      it(`should not change wheel zoom ${name}`, function () {
        const onZoomRejected = vi.fn()
        const chart = createChart({
          pan,
          zoom: { wheel: { enabled: true, modifierKey: 'alt' }, onZoomRejected },
        })

        const event = wheel(chart, { deltaY: 100 })

        expect(event.defaultPrevented).toBe(false)
        expect(onZoomRejected).toHaveBeenCalledTimes(1)
        expectRange(chart, 'x', 40, 60)
      })
    }
  })

  describe('direction and distance', function () {
    it('should move a horizontal scale by deltaX, in the scrolled direction', function () {
      const chart = createChart()
      const moved = onX(chart, 30)

      wheel(chart, { deltaX: 30 })

      expectRange(chart, 'x', 40 + moved, 60 + moved)
      expectRange(chart, 'y', 40, 60)
    })

    it('should move a vertical scale by deltaY, showing what is below', function () {
      const chart = createChart()
      const moved = onY(chart, 30)

      wheel(chart, { deltaY: 30 })

      expectRange(chart, 'x', 40, 60)
      expectRange(chart, 'y', 40 - moved, 60 - moved)
    })

    it('should move both ways at once without a cap on the distance', function () {
      const chart = createChart()
      const movedX = onX(chart, -200)
      const movedY = onY(chart, -150)

      wheel(chart, { deltaX: -200, deltaY: -150 })

      expectRange(chart, 'x', 40 + movedX, 60 + movedX)
      expectRange(chart, 'y', 40 - movedY, 60 - movedY)
    })

    it('should treat a line as 16 pixels', function () {
      const chart = createChart()
      const movedX = onX(chart, 32)
      const movedY = onY(chart, 48)

      wheel(chart, { deltaX: 2, deltaY: 3, deltaMode: LINES })

      expectRange(chart, 'x', 40 + movedX, 60 + movedX)
      expectRange(chart, 'y', 40 - movedY, 60 - movedY)
    })

    it('should treat a page as the size of the canvas', function () {
      const chart = createChart({ fixture: { canvas: { width: 600, height: 300 } } })
      const { width, height } = chart.canvas.getBoundingClientRect()
      const movedX = onX(chart, width)
      const movedY = onY(chart, height)

      wheel(chart, { deltaX: 1, deltaY: 1, deltaMode: PAGES })

      expectRange(chart, 'x', 40 + movedX, 60 + movedX)
      expectRange(chart, 'y', 40 - movedY, 60 - movedY)
    })

    for (const [mode, moved, other, delta] of [
      ['x', 'x', 'y', { deltaY: 100 }],
      ['y', 'y', 'x', { deltaX: 100 }],
    ]) {
      it(`should leave the other direction to the page with mode ${mode}`, function () {
        const onPan = vi.fn()
        const chart = createChart({ pan: { mode, onPan } })

        const event = wheel(chart, delta)

        expect(event.defaultPrevented).toBe(false)
        expect(onPan).not.toHaveBeenCalled()
        expectRange(chart, moved, 40, 60)
        expectRange(chart, other, 40, 60)

        const both = wheel(chart, { deltaX: 100, deltaY: 100 })

        expect(both.defaultPrevented).toBe(true)
        expect(chart.scales[moved].min).not.toBeCloseTo(40)
        expectRange(chart, other, 40, 60)
      })
    }

    it('should find the scale under the pointer on a canvas away from the corner of the page', function () {
      const chart = createChart({
        pan: { scaleMode: 'y' },
        fixture: { wrapper: { style: 'margin: 100px 0 0 200px' } },
      })
      const { y } = chart.scales

      wheel(chart, { x: (y.left + y.right) / 2, y: (y.top + y.bottom) / 2, deltaX: 50, deltaY: 50 })

      expectRange(chart, 'x', 40, 60)
      expect(y.min).toBeLessThan(40)
    })

    it('should move only the scale under the pointer with scaleMode', function () {
      const chart = createChart({
        pan: { scaleMode: 'y' },
        scales: {
          x: { min: 40, max: 60 },
          y: { min: 40, max: 60 },
          y2: { axis: 'y', position: 'right', min: 40, max: 60 },
        },
      })
      const { y } = chart.scales

      wheel(chart, { x: (y.left + y.right) / 2, y: (y.top + y.bottom) / 2, deltaY: 50 })

      expect(y.min).toBeLessThan(40)
      expectRange(chart, 'y2', 40, 60)
    })

    for (const [mode, delta] of [
      ['x', { deltaX: 3, deltaY: 100 }],
      ['y', { deltaX: -100, deltaY: -3 }],
    ]) {
      it(`should leave an event that mostly goes across mode ${mode} to the page`, function () {
        const chart = createChart({ pan: { mode } })

        expect(wheel(chart, delta).defaultPrevented).toBe(false)
        expectRange(chart, 'x', 40, 60)
        expectRange(chart, 'y', 40, 60)
      })
    }

    for (const option of ['scaleMode', 'overScaleMode']) {
      it(`should follow ${option}`, async function () {
        const chart = createChart({ pan: { [option]: 'y' } })
        const { x, y } = chart.scales

        await wheelThenFrame(chart, { x: (y.left + y.right) / 2, y: (y.top + y.bottom) / 2, deltaX: 50, deltaY: 50 })

        expectRange(chart, 'x', 40, 60)
        expect(y.min).toBeLessThan(40)

        chart.resetZoom('none')
        wheel(chart, { x: (x.left + x.right) / 2, y: chart.chartArea.top + 10, deltaX: 50, deltaY: 50 })

        expect(x.min).toBeGreaterThan(40)
        // Elsewhere in the chart, overScaleMode takes y out and scaleMode does not.
        if (option === 'overScaleMode') {
          expectRange(chart, 'y', 40, 60)
        } else {
          expect(y.min).toBeLessThan(40)
        }
      })
    }
  })

  describe('which gesture an event is', function () {
    // zoom modifier, pan modifier, keys held, expected gesture
    const table = [
      [undefined, null, [], 'pan'],
      [undefined, 'shift', [], 'none'],
      [undefined, 'shift', ['shift'], 'pan'],
      [undefined, null, ['ctrl'], 'none'],
      [undefined, 'shift', ['shift', 'ctrl'], 'none'],
      [undefined, 'ctrl', ['ctrl'], 'pan'],
      [null, null, [], 'zoom'],
      [null, null, ['ctrl'], 'zoom'],
      [null, 'shift', [], 'zoom'],
      [null, 'shift', ['shift'], 'pan'],
      [null, 'ctrl', ['ctrl'], 'pan'],
      ['ctrl', null, [], 'pan'],
      ['ctrl', null, ['ctrl'], 'zoom'],
      ['ctrl', null, ['shift'], 'pan'],
      ['alt', 'shift', [], 'rejected'],
      ['alt', 'shift', ['shift'], 'pan'],
      ['alt', 'shift', ['alt'], 'zoom'],
      ['alt', 'shift', ['alt', 'shift'], 'pan'],
      ['shift', null, ['ctrl'], 'rejected'],
    ]

    for (const [zoomKey, panKey, held, expected] of table) {
      const zoomName = zoomKey === undefined ? 'no wheel zoom' : `zoom with ${zoomKey ?? 'no key'}`
      it(`should be ${expected}: ${zoomName}, pan with ${panKey ?? 'no key'}, holding ${held.join('+') || 'nothing'}`, function () {
        const onPan = vi.fn()
        const onZoom = vi.fn()
        const onZoomRejected = vi.fn()
        const onZoomStart = vi.fn()
        const chart = createChart({
          pan: { wheel: { enabled: true, modifierKey: panKey }, onPan },
          zoom: {
            wheel: { enabled: zoomKey !== undefined, modifierKey: zoomKey },
            onZoom,
            onZoomRejected,
            onZoomStart,
          },
        })
        const init = { deltaY: 30 }
        for (const key of held) {
          init[`${key}Key`] = true
        }

        const event = wheel(chart, init)

        expect(onPan).toHaveBeenCalledTimes(expected === 'pan' ? 1 : 0)
        expect(onZoom).toHaveBeenCalledTimes(expected === 'zoom' ? 1 : 0)
        expect(onZoomStart).toHaveBeenCalledTimes(expected === 'zoom' ? 1 : 0)
        expect(onZoomRejected).toHaveBeenCalledTimes(expected === 'rejected' ? 1 : 0)
        expect(event.defaultPrevented).toBe(expected === 'pan' || expected === 'zoom')
      })
    }

    it('should not reject a zoom for a pan that the page gets', function () {
      const onZoomRejected = vi.fn()
      const chart = createChart({
        pan: { wheel: { enabled: true, modifierKey: 'shift' }, mode: 'y' },
        zoom: { wheel: { enabled: true, modifierKey: 'ctrl' }, onZoomRejected },
        limits: { y: { min: 40, max: 60 } },
      })

      const event = wheel(chart, { deltaY: 30, shiftKey: true })

      expect(event.defaultPrevented).toBe(false)
      expect(onZoomRejected).not.toHaveBeenCalled()
    })
  })

  describe('with the shift modifier', function () {
    const pan = { wheel: { enabled: true, modifierKey: 'shift' } }

    for (const delta of ['deltaX', 'deltaY']) {
      it(`should pan x when it is the only direction and the browser reports ${delta}`, function () {
        const chart = createChart({ pan: { ...pan, mode: 'x' } })
        const moved = onX(chart, 30)

        const event = wheel(chart, { [delta]: 30, shiftKey: true })

        expect(event.defaultPrevented).toBe(true)
        expectRange(chart, 'x', 40 + moved, 60 + moved)
        expectRange(chart, 'y', 40, 60)
      })

      it(`should pan y when it is the only direction and the browser reports ${delta}`, function () {
        const chart = createChart({ pan: { ...pan, mode: 'y' } })
        const moved = onY(chart, 30)

        wheel(chart, { [delta]: 30, shiftKey: true })

        expectRange(chart, 'x', 40, 60)
        expectRange(chart, 'y', 40 - moved, 60 - moved)
      })
    }

    for (const delta of [
      { deltaX: 10, deltaY: 100 },
      { deltaX: 100, deltaY: 10 },
    ]) {
      it(`should move by the larger of ${delta.deltaX} and ${delta.deltaY} when there is one direction`, function () {
        const chart = createChart({ pan: { ...pan, mode: 'x' } })
        const moved = onX(chart, 100)

        wheel(chart, { ...delta, shiftKey: true })

        expectRange(chart, 'x', 40 + moved, 60 + moved)
      })
    }

    it('should pan back when shift and the wheel report a negative deltaY', function () {
      const chart = createChart({ pan: { ...pan, mode: 'x' } })
      const moved = onX(chart, -100)

      const event = wheel(chart, { deltaY: -100, shiftKey: true })

      expect(event.defaultPrevented).toBe(true)
      expectRange(chart, 'x', 40 + moved, 60 + moved)
    })

    it('should keep the reported direction when both can be panned', function () {
      const chart = createChart({ pan })

      wheel(chart, { deltaY: 30, shiftKey: true })

      expectRange(chart, 'x', 40, 60)
      expect(chart.scales.y.min).toBeLessThan(40)
    })

    it('should not turn the directions around with another modifier', function () {
      const chart = createChart({ pan: { mode: 'x', wheel: { enabled: true, modifierKey: 'alt' } } })

      const event = wheel(chart, { deltaY: 30, altKey: true })

      expect(event.defaultPrevented).toBe(false)
      expectRange(chart, 'x', 40, 60)
    })

    it('should not turn the directions around without the shift modifier', function () {
      const chart = createChart({ pan: { mode: 'x' } })

      const event = wheel(chart, { deltaY: 30, shiftKey: true })

      expect(event.defaultPrevented).toBe(false)
      expectRange(chart, 'x', 40, 60)
    })
  })

  describe('leaving the event to the page', function () {
    const limits = { x: { min: 0, max: 100 }, y: { min: 0, max: 100 } }

    it('should not pan for an event that cannot be cancelled', function () {
      const chart = createChart()
      const { left, top } = chart.canvas.getBoundingClientRect()
      chart.canvas.dispatchEvent(
        new WheelEvent('wheel', { clientX: left + 100, clientY: top + 100, deltaY: 30, cancelable: false })
      )

      expectRange(chart, 'y', 40, 60)
    })

    for (const [name, at, delta] of [
      ['the right end', { min: 80, max: 100 }, { deltaX: 100 }],
      ['the left end', { min: 0, max: 20 }, { deltaX: -100 }],
    ]) {
      it(`should take the event until ${name}, and leave it there`, async function () {
        const onPan = vi.fn()
        const chart = createChart({ pan: { onPan }, limits, scales: { x: at, y: { min: 40, max: 60 } } })

        const event = await wheelThenFrame(chart, delta)

        expect(event.defaultPrevented).toBe(false)
        expect(onPan).not.toHaveBeenCalled()
        expectRange(chart, 'x', at.min, at.max)
      })
    }

    it('should prevent the event that reaches a limit and not the next one', async function () {
      const chart = createChart({ limits, scales: { x: { min: 40, max: 60 }, y: { min: 1, max: 21 } } })

      const toLimit = await wheelThenFrame(chart, { deltaY: 300 })
      expect(toLimit.defaultPrevented).toBe(true)
      expectRange(chart, 'y', 0, 20)

      const past = await wheelThenFrame(chart, { deltaY: 300 })
      expect(past.defaultPrevented).toBe(false)

      const back = await wheelThenFrame(chart, { deltaY: -30 })
      expect(back.defaultPrevented).toBe(true)
      expect(chart.scales.y.min).toBeGreaterThan(0)
    })

    it('should let the page go at a limit where rounding changes the other end', function () {
      // 0.2 + (0.9 - 0.2) is not 0.9
      const chart = createChart({
        pan: { mode: 'x' },
        limits: { x: { min: 0.2 } },
        scales: { x: { min: 0.2, max: 0.9 }, y: {} },
      })

      expect(wheel(chart, { deltaX: -30 }).defaultPrevented).toBe(false)
    })

    for (const [name, range, limit, deltaX] of [
      ['lower', { min: -100, max: 0.1 }, { min: -100 }, -30],
      ['upper', { min: 0.1, max: 100 }, { max: 100 }, 30],
    ]) {
      it(`should let the page go at the ${name} limit when the other end is close to zero`, function () {
        const onPan = vi.fn()
        const chart = createChart({ pan: { mode: 'x', onPan }, limits: { x: limit }, scales: { x: range, y: {} } })
        const { min, max } = chart.scales.x

        expect(wheel(chart, { deltaX }).defaultPrevented).toBe(false)
        expect(chart.getZoomedScaleBounds().x).toBeUndefined()
        expect(onPan).not.toHaveBeenCalled()
        expectRange(chart, 'x', min, max)
      })
    }

    it('should take an event while one of its directions is still adding up', function () {
      const chart = createCategoryChart({ min: 5, max: 11, pan: { mode: 'xy' }, limits: { y: { min: 0, max: 19 } } })
      chart.options.scales.y = { min: 0, max: 19 }
      chart.update()

      expect(wheel(chart, { deltaX: 5, deltaY: 5 }).defaultPrevented).toBe(true)
    })

    it('should not let a waiting step in one direction take an event for the other', async function () {
      const chart = createCategoryChart({ min: 5, max: 11, pan: { mode: 'xy' }, limits: { y: { min: 0, max: 19 } } })
      chart.options.scales.y = { min: 0, max: 19 }
      chart.update()

      await wheelThenFrame(chart, { deltaX: 5 })
      const event = await wheelThenFrame(chart, { deltaY: 50 })

      expect(event.defaultPrevented).toBe(false)
    })

    it('should take an event that one of the directions can use', function () {
      const chart = createChart({ limits, scales: { x: { min: 80, max: 100 }, y: { min: 40, max: 60 } } })

      const event = wheel(chart, { deltaX: 30, deltaY: 30 })

      expect(event.defaultPrevented).toBe(true)
      expectRange(chart, 'x', 80, 100)
      expect(chart.scales.y.min).toBeLessThan(40)
    })

    it('should let the page go at the end of a logarithmic scale', async function () {
      const chart = createChart({
        pan: { mode: 'y' },
        limits: { y: { min: 1, max: 1000 } },
        scales: { x: {}, y: { type: 'logarithmic', min: 10, max: 1000 } },
      })

      const event = await wheelThenFrame(chart, { deltaY: -30 })

      expect(event.defaultPrevented).toBe(false)
      expectRange(chart, 'y', 10, 1000)
    })

    it('should not take events for long for a pan function that never says it is done', async function () {
      const ZoomPlugin = Chart.registry.getPlugin('zoom')
      const original = ZoomPlugin.panFunctions.linear
      ZoomPlugin.panFunctions.linear = () => false
      try {
        const chart = createChart({ pan: { mode: 'y' } })
        const prevented = []
        for (let i = 0; i < 20; i++) {
          const event = await wheelThenFrame(chart, { deltaY: 100 })
          prevented.push(event.defaultPrevented)
        }

        expect(prevented[0]).toBe(true)
        expect(prevented.at(-1)).toBe(false)
      } finally {
        if (original) {
          ZoomPlugin.panFunctions.linear = original
        } else {
          delete ZoomPlugin.panFunctions.linear
        }
      }
    })
  })

  describe('with a category scale', function () {
    it('should prevent and add up distances shorter than a label', async function () {
      const onPan = vi.fn()
      const chart = createCategoryChart({ min: 5, max: 11, pan: { onPan } })
      const step = chart.scales.x.width / 10
      const delta = step / 4

      for (let i = 0; i < 4; i++) {
        const event = await wheelThenFrame(chart, { deltaX: delta })
        expect(event.defaultPrevented).toBe(true)
      }
      expectRange(chart, 'x', 5, 11)
      expect(onPan).not.toHaveBeenCalled()

      const event = await wheelThenFrame(chart, { deltaX: delta })

      expect(event.defaultPrevented).toBe(true)
      expectRange(chart, 'x', 6, 12)
      expect(onPan).toHaveBeenCalledTimes(1)
    })

    for (const [name, at, sign, limits] of [
      ['the last label', { min: 13, max: 19 }, 1],
      ['the first label', { min: 0, max: 6 }, -1],
      ['the upper limit', { min: 5, max: 11 }, 1, { x: { min: 2, max: 11 } }],
      ['the lower limit', { min: 2, max: 8 }, -1, { x: { min: 2, max: 11 } }],
    ]) {
      it(`should leave short and long distances to the page at ${name}`, async function () {
        const chart = createCategoryChart({ ...at, limits })
        const short = chart.scales.x.width / 100

        for (let i = 0; i < 30; i++) {
          const event = await wheelThenFrame(chart, { deltaX: sign * short })
          expect(event.defaultPrevented).toBe(false)
        }
        const long = await wheelThenFrame(chart, { deltaX: sign * 300 })

        expect(long.defaultPrevented).toBe(false)
        expectRange(chart, 'x', at.min, at.max)

        // And the way back is still there.
        const back = await wheelThenFrame(chart, { deltaX: -sign * 100 })
        expect(back.defaultPrevented).toBe(true)
        expect(chart.scales.x.min).not.toBe(at.min)
      })
    }
  })

  describe('with large values', function () {
    it('should see a pan of a fraction of a millisecond', function () {
      const onPan = vi.fn()
      const start = 1.7e12
      const chart = createChart({
        pan: { mode: 'x', onPan },
        scales: { x: { type: 'linear', min: start, max: start + 100 }, y: {} },
      })

      const event = wheel(chart, { deltaX: 2 })

      expect(chart.scales.x.min).toBeGreaterThan(start)
      expect(event.defaultPrevented).toBe(true)
      expect(onPan).toHaveBeenCalledTimes(1)
    })
  })

  describe('with a reversed category scale', function () {
    for (const [name, deltaX, min, max] of [
      ['right', 1, 2, 8],
      ['left', -1, 8, 14],
    ]) {
      it(`should show what is to the ${name} of the view`, async function () {
        const chart = createCategoryChart({ min: 5, max: 11 })
        chart.options.scales.x.reverse = true
        chart.update()
        // Three labels.
        const distance = (chart.scales.x.width / 10) * 3

        const event = await wheelThenFrame(chart, { deltaX: deltaX * distance })

        expect(event.defaultPrevented).toBe(true)
        expectRange(chart, 'x', min, max)
      })
    }

    for (const [name, at, sign] of [
      ['the last label, on the left', { min: 13, max: 19 }, -1],
      ['the first label, on the right', { min: 0, max: 6 }, 1],
    ]) {
      it(`should leave short and long distances to the page at ${name}`, async function () {
        const chart = createCategoryChart(at)
        chart.options.scales.x.reverse = true
        chart.update()

        for (const distance of [chart.scales.x.width / 100, 300]) {
          const event = await wheelThenFrame(chart, { deltaX: sign * distance })
          expect(event.defaultPrevented).toBe(false)
        }
        expectRange(chart, 'x', at.min, at.max)

        const back = await wheelThenFrame(chart, { deltaX: -sign * 100 })
        expect(back.defaultPrevented).toBe(true)
        expect(chart.scales.x.min).not.toBe(at.min)
      })
    }
  })

  describe('with other scales that move in steps', function () {
    it('should move along a vertical category scale and stop at its end', async function () {
      const chart = acquireChart({
        type: 'bar',
        data: { labels, datasets: [{ data: labels.map((_, i) => i) }] },
        options: {
          indexAxis: 'y',
          scales: { y: { min: 10, max: 16 } },
          plugins: { zoom: { pan: { enabled: true, mode: 'y', wheel: { enabled: true } } } },
        },
      })

      const down = await wheelThenFrame(chart, { deltaY: 1000 })
      expect(down.defaultPrevented).toBe(true)
      expectRange(chart, 'y', 13, 19)

      const past = await wheelThenFrame(chart, { deltaY: 1 })
      expect(past.defaultPrevented).toBe(false)
    })

    it('should add up distances shorter than the rounding of a time scale', async function () {
      const chart = createChart({
        pan: { mode: 'x' },
        scales: { x: { type: 'time', min: '2024-01-10', max: '2024-01-20', time: { unit: 'day', round: 'day' } } },
      })
      const min = chart.scales.x.min
      const delta = chart.scales.x.width / 100

      for (let i = 0; i < 12; i++) {
        const event = await wheelThenFrame(chart, { deltaX: delta })
        expect(event.defaultPrevented).toBe(true)
      }

      expect(chart.scales.x.min).toBeGreaterThan(min)
    })
  })

  describe('events that arrive faster than frames', function () {
    it('should pan for the first one at once and for the others together', async function () {
      const onPan = vi.fn()
      const chart = createChart({ pan: { onPan } })
      const moved = onY(chart, 10)

      const events = [1, 2, 3, 4].map(() => wheel(chart, { deltaY: 10 }))

      expect(events.map((event) => event.defaultPrevented)).toEqual([true, true, true, true])
      expectRange(chart, 'y', 40 - moved, 60 - moved)
      expect(onPan).toHaveBeenCalledTimes(1)

      await nextFrame()

      expect(chart.scales.y.min).toBeCloseTo(40 - 4 * moved, 1)
      expect(onPan).toHaveBeenCalledTimes(2)
    })

    it('should pan what is under the pointer of the last event that waits', async function () {
      const chart = createChart({
        pan: { scaleMode: 'y' },
        scales: { x: { min: 40, max: 60 }, y: { min: 40, max: 60 }, y2: { position: 'right', min: 40, max: 60 } },
      })
      const { y, y2 } = chart.scales
      const over = (scale) => ({ x: (scale.left + scale.right) / 2, y: (scale.top + scale.bottom) / 2, deltaY: 10 })
      const moved = onY(chart, 10)

      for (const scale of [y, y, y2]) {
        wheel(chart, over(scale))
      }
      await nextFrame()

      expectRange(chart, 'y', 40 - moved, 60 - moved)
      expectRange(chart, 'y2', 40 - 2 * moved, 60 - 2 * moved)
    })

    it('should update the chart once per frame', async function () {
      const chart = createChart()
      const update = vi.spyOn(chart, 'update')

      for (let i = 0; i < 3; i++) {
        wheel(chart, { deltaY: 10 })
      }
      expect(update).toHaveBeenCalledTimes(1)
      await nextFrame()
      wheel(chart, { deltaY: 10 })

      expect(update).toHaveBeenCalledTimes(2)
    })

    it('should add up what is waiting in both directions', async function () {
      const chart = createChart()
      const moved = onX(chart, 10)

      for (let i = 0; i < 4; i++) {
        wheel(chart, { deltaX: 10 })
      }
      await nextFrame()

      expect(chart.scales.x.min).toBeCloseTo(40 + 4 * moved, 1)
    })

    it('should not keep what was waiting when turned off and on again', async function () {
      const onPan = vi.fn()
      const chart = createChart({ pan: { onPan } })

      wheel(chart, { deltaY: 10 })
      wheel(chart, { deltaY: 10 })
      for (const enabled of [false, true]) {
        chart.options.plugins.zoom.pan.wheel.enabled = enabled
        chart.update()
      }
      wheel(chart, { deltaY: 10 })
      await nextFrame()

      expect(onPan).toHaveBeenCalledTimes(2)
    })

    it('should decide afresh after a frame that moved nothing', async function () {
      const chart = createChart({ limits: { y: { min: 0, max: 100 } }, scales: { y: { min: 1, max: 21 } } })

      wheel(chart, { deltaY: 300 })
      const queued = wheel(chart, { deltaY: 300 })
      await nextFrame()
      await nextFrame()
      const next = wheel(chart, { deltaY: 300 })

      expect(queued.defaultPrevented).toBe(true)
      expect(next.defaultPrevented).toBe(false)
    })

    it('should keep a waiting zoom and a waiting pan apart', async function () {
      const onPan = vi.fn()
      const onZoom = vi.fn()
      const chart = createChart({
        pan: { onPan },
        zoom: { wheel: { enabled: true, modifierKey: 'ctrl' }, mode: 'x', onZoom },
      })
      const moved = onY(chart, 10)

      for (let i = 0; i < 2; i++) {
        wheel(chart, { deltaY: -100, ctrlKey: true })
        wheel(chart, { deltaY: 10 })
      }
      await nextFrame()

      expect(onZoom).toHaveBeenCalledTimes(2)
      expect(onPan).toHaveBeenCalledTimes(2)
      expect(chart.scales.x.max - chart.scales.x.min).toBeCloseTo(20 * 0.9 ** 2, 8)
      expect(chart.scales.y.min).toBeCloseTo(40 - 2 * moved, 1)
    })

    for (const [name, turnOff] of [
      ['the wheel pan is turned off', (chart) => (chart.options.plugins.zoom.pan.wheel.enabled = false)],
      ['pan is turned off', (chart) => (chart.options.plugins.zoom.pan.enabled = false)],
    ]) {
      it(`should drop what is waiting when ${name}`, async function () {
        const onPan = vi.fn()
        const chart = createChart({ pan: { onPan } })

        wheel(chart, { deltaY: 10 })
        wheel(chart, { deltaY: 10 })
        turnOff(chart)
        chart.update()
        await nextFrame()

        expect(onPan).toHaveBeenCalledTimes(1)
        expect(wheel(chart, { deltaY: 10 }).defaultPrevented).toBe(false)
      })
    }

    it('should drop what is waiting when the chart is destroyed', async function () {
      const onPan = vi.fn()
      const onPanComplete = vi.fn()
      const chart = createChart({ pan: { onPan, onPanComplete } })

      wheel(chart, { deltaY: 10 })
      wheel(chart, { deltaY: 10 })
      chart.destroy()
      await delay(350)

      expect(onPan).toHaveBeenCalledTimes(1)
      expect(onPanComplete).not.toHaveBeenCalled()
    })
  })

  describe('turned on at runtime', function () {
    it('should start and stop listening', function () {
      const chart = createChart({ pan: { wheel: { enabled: false } } })
      expect(wheel(chart, { deltaY: 30 }).defaultPrevented).toBe(false)

      chart.options.plugins.zoom.pan.wheel.enabled = true
      chart.update()

      expect(wheel(chart, { deltaY: 30 }).defaultPrevented).toBe(true)
      expect(chart.scales.y.min).toBeLessThan(40)
    })

    it('should keep panning when wheel zoom is turned off', function () {
      const chart = createChart({ zoom: { wheel: { enabled: true, modifierKey: 'ctrl' } } })

      chart.options.plugins.zoom.zoom.wheel.enabled = false
      chart.update()

      expect(wheel(chart, { deltaY: 30 }).defaultPrevented).toBe(true)
      expect(wheel(chart, { deltaY: -100, ctrlKey: true }).defaultPrevented).toBe(false)
    })
  })

  describe('callbacks', function () {
    it('should call onPanComplete once, after the last pan', async function () {
      const onPanComplete = vi.fn()
      const chart = createChart({ pan: { onPanComplete } })

      await withFakeTimers(async () => {
        for (let i = 0; i < 4; i++) {
          await wheelThenFrame(chart, { deltaY: 10 })
          vi.advanceTimersByTime(200)
        }
        expect(onPanComplete).not.toHaveBeenCalled()
        vi.advanceTimersByTime(200)
      })

      expect(onPanComplete).toHaveBeenCalledTimes(1)
      expect(onPanComplete).toHaveBeenCalledWith({ chart })
    })

    it('should not call onPanComplete while a category scale is still being scrolled', async function () {
      const onPanComplete = vi.fn()
      const chart = createCategoryChart({ min: 0, max: 6, pan: { onPanComplete } })
      const step = chart.scales.x.width / 10

      await withFakeTimers(async () => {
        await wheelThenFrame(chart, { deltaX: step * 1.2 })
        for (let i = 0; i < 4; i++) {
          vi.advanceTimersByTime(100)
          await wheelThenFrame(chart, { deltaX: step / 20 })
        }
        expect(onPanComplete).not.toHaveBeenCalled()
        vi.advanceTimersByTime(250)
        expect(onPanComplete).toHaveBeenCalledTimes(1)

        // A later scroll that moves nothing is not another pan.
        await wheelThenFrame(chart, { deltaX: step / 20 })
        vi.advanceTimersByTime(250)
        expect(onPanComplete).toHaveBeenCalledTimes(1)
      })
    })

    it('should not call onPanComplete when nothing was panned', async function () {
      const onPanComplete = vi.fn()
      const chart = createCategoryChart({ min: 5, max: 11, pan: { onPanComplete } })

      wheel(chart, { deltaX: 2 })
      await delay(350)

      expect(onPanComplete).not.toHaveBeenCalled()
    })

    describe('onPanComplete', function () {
      // Longer than the delay of onPanComplete, so that a late call is seen.
      const settle = () => delay(400)

      // Events that follow each other sooner than the delay, each with a
      // frame of its own, so that each updates the chart. The timers are faked.
      async function burst(chart) {
        for (let i = 0; i < 5; i++) {
          await wheelThenFrame(chart, { deltaY: 10 })
          vi.advanceTimersByTime(200)
        }
      }

      it('should be called once, after the last of several wheel events', async function () {
        const onPan = vi.fn()
        const pansBeforeComplete = []
        const onPanComplete = vi.fn(() => pansBeforeComplete.push(onPan.mock.calls.length))
        const chart = createChart({ pan: { onPan, onPanComplete } })

        await withFakeTimers(async () => {
          await burst(chart)
          vi.advanceTimersByTime(200)
        })

        expect(onPan).toHaveBeenCalledTimes(5)
        expect(pansBeforeComplete).toEqual([5])
      })

      it('should be called once for each of two bursts of wheel events', async function () {
        const onPanComplete = vi.fn()
        const chart = createChart({ pan: { onPanComplete } })

        await withFakeTimers(async () => {
          await burst(chart)
          vi.advanceTimersByTime(200)
          await burst(chart)
          vi.advanceTimersByTime(200)
        })

        expect(onPanComplete).toHaveBeenCalledTimes(2)
      })

      it('should call the callback that an options update has set in the meantime', async function () {
        const oldSpy = vi.fn()
        const newSpy = vi.fn()
        const chart = createChart({ pan: { onPanComplete: oldSpy } })

        wheel(chart, { deltaY: 10 })
        chart.options.plugins.zoom.pan.onPanComplete = newSpy
        chart.update()
        await settle()

        expect(newSpy).toHaveBeenCalledTimes(1)
        expect(oldSpy).not.toHaveBeenCalled()
      })

      it('should be called after the completeDelay', async function () {
        const onPanComplete = vi.fn()
        const chart = createChart({ pan: { wheel: { enabled: true, completeDelay: 600 }, onPanComplete } })

        await withFakeTimers(async () => {
          wheel(chart, { deltaY: 10 })
          vi.advanceTimersByTime(599)
          expect(onPanComplete).not.toHaveBeenCalled()
          vi.advanceTimersByTime(1)
          expect(onPanComplete).toHaveBeenCalledTimes(1)
        })
      })

      it('should use a completeDelay that an options update has set', async function () {
        const onPanComplete = vi.fn()
        const chart = createChart({ pan: { onPanComplete } })

        chart.options.plugins.zoom.pan.wheel.completeDelay = 600
        chart.update()
        await withFakeTimers(async () => {
          wheel(chart, { deltaY: 10 })
          vi.advanceTimersByTime(599)
          expect(onPanComplete).not.toHaveBeenCalled()
          vi.advanceTimersByTime(1)
          expect(onPanComplete).toHaveBeenCalledTimes(1)
        })
      })

      it('should be called without waiting when the completeDelay is 0, after the last pan too', async function () {
        const onPan = vi.fn()
        const pansBeforeComplete = []
        const onPanComplete = vi.fn(() => pansBeforeComplete.push(onPan.mock.calls.length))
        const chart = createChart({ pan: { wheel: { enabled: true, completeDelay: 0 }, onPan, onPanComplete } })
        // Faked so that the timer is sure to run before the next frame.
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })

        try {
          for (let i = 0; i < 3; i++) {
            wheel(chart, { deltaY: 10 })
          }
          expect(onPanComplete).not.toHaveBeenCalled()
          vi.advanceTimersByTime(1)
          // One pan at once, and one in the frame for the two events that wait.
          await nextFrame()
          vi.advanceTimersByTime(1)

          expect(pansBeforeComplete).toEqual([1, 2])
        } finally {
          vi.useRealTimers()
        }
      })

      it('should count the completeDelay from the end of a slow pan', async function () {
        let panned, completed
        const chart = createChart({
          pan: {
            wheel: { enabled: true, completeDelay: 50 },
            onPan() {
              const start = performance.now()
              while (performance.now() - start < 100) {
                // Busy, as the update of a large chart would be.
              }
              panned = performance.now()
            },
            onPanComplete() {
              completed = performance.now()
            },
          },
        })

        wheel(chart, { deltaY: 10 })
        await settle()

        expect(completed - panned).toBeGreaterThanOrEqual(40)
      })

      it('should not be called for a chart that was destroyed in the meantime', async function () {
        const onPanComplete = vi.fn()
        const chart = createChart({ pan: { onPanComplete } })

        wheel(chart, { deltaY: 10 })
        chart.destroy()
        await settle()

        expect(onPanComplete).not.toHaveBeenCalled()
      })
    })

    it('should update the chart without animation', function () {
      const chart = createChart()
      const update = vi.spyOn(chart, 'update')

      wheel(chart, { deltaY: 30 })

      expect(update).toHaveBeenCalledWith('none')
    })

    it('should not call onPanStart or onPanRejected, or count as panning', function () {
      const onPanStart = vi.fn()
      const onPanRejected = vi.fn()
      const chart = createChart({ pan: { onPanStart, onPanRejected, modifierKey: 'alt' } })

      wheel(chart, { deltaY: 30 })

      expect(chart.scales.y.min).toBeLessThan(40)
      expect(onPanStart).not.toHaveBeenCalled()
      expect(onPanRejected).not.toHaveBeenCalled()
      expect(chart.isZoomingOrPanning()).toBe(false)
    })
  })
  describe('what onPan is told', function () {
    const rangeOf = (chart, id) => ({ min: chart.scales[id].min, max: chart.scales[id].max })

    it('should name the wheel, and give the distance and the resulting ranges', function () {
      const onPan = vi.fn()
      const chart = createChart({ pan: { onPan } })

      wheel(chart, { deltaX: 30 })

      expect(onPan).toHaveBeenCalledTimes(1)
      expect(onPan).toHaveBeenCalledWith({
        chart,
        trigger: 'wheel',
        delta: { x: -30, y: 0 },
        ranges: { x: rangeOf(chart, 'x') },
      })
    })

    it('should give the distance in the direction a drag gives it', function () {
      const dragged = vi.fn()
      const wheeled = vi.fn()
      const byDrag = createChart({ pan: { mode: 'x', threshold: 0, onPan: dragged } })
      const byWheel = createChart({ pan: { mode: 'x', onPan: wheeled } })

      simulatePan(byDrag, { deltaX: -100, deltaY: 0, steps: 1 })
      wheel(byWheel, { deltaX: 100 })

      expect(wheeled.mock.calls[0][0].delta).toEqual(dragged.mock.calls[0][0].delta)
      expect(wheeled.mock.calls[0][0].ranges.x.min).toBeCloseTo(dragged.mock.calls[0][0].ranges.x.min, 8)
      expect(wheeled.mock.calls[0][0].ranges.x.max).toBeCloseTo(dragged.mock.calls[0][0].ranges.x.max, 8)
    })

    it('should add up the distance of the events that are applied together', async function () {
      const onPan = vi.fn()
      const chart = createChart({ pan: { onPan } })

      for (const deltaY of [10, 20, 30]) {
        wheel(chart, { deltaY })
      }
      await nextFrame()

      expect(onPan.mock.calls.map(([context]) => context.delta)).toEqual([
        { x: 0, y: -10 },
        { x: 0, y: -50 },
      ])
      expect(onPan.mock.calls[1][0].ranges).toEqual({ y: rangeOf(chart, 'y') })
    })

    it('should give the ranges with the limits applied', function () {
      const onPan = vi.fn()
      const chart = createChart({ pan: { mode: 'x', onPan }, limits: { x: { min: 0, max: 65 } } })

      wheel(chart, { deltaX: 1000 })

      const context = onPan.mock.calls[0][0]
      expect(context.delta).toEqual({ x: -1000, y: 0 })
      expect(context.ranges).toEqual({ x: { min: 45, max: 65 } })
    })

    it('should not list a scale at its limit along with one that moved, as pan() does not', function () {
      const onPan = vi.fn()
      const chart = createChart({ pan: { onPan }, limits: { x: { min: 40, max: 60 } } })

      wheel(chart, { deltaX: 30, deltaY: 30 })

      const { ranges } = onPan.mock.calls[0][0]
      expect(ranges).toEqual({ y: rangeOf(chart, 'y') })
    })

    // Two charts, of which the second repeats what the wheel does to the first,
    // with the handler of the guide.
    function createSynced({ ends, x, limits, pan = {} }) {
      const charts = []
      const sync = ({ chart, trigger, ranges }) => {
        if (trigger === 'api') {
          return
        }
        for (const other of charts) {
          if (other !== chart) {
            for (const [scaleId, range] of Object.entries(ranges)) {
              other.zoomScale(scaleId, range)
            }
          }
        }
      }
      for (let i = 0; i < 2; i++) {
        charts.push(
          acquireChart({
            type: 'scatter',
            data: { datasets: [{ data: ends.map((value, y) => ({ x: value, y })) }] },
            options: {
              scales: { x },
              plugins: {
                zoom: { limits, pan: { enabled: true, mode: 'x', wheel: { enabled: true }, onPan: sync, ...pan } },
              },
            },
          })
        )
      }
      return charts
    }

    const isPinned = (chart) => chart.getZoomedScaleBounds().x !== undefined

    it('should pin neither chart when rounding is all that a pan at a limit changes', async function () {
      const onPanComplete = vi.fn()
      const [first, second] = createSynced({
        ends: [-0.036, 1.046],
        x: {},
        limits: { x: { min: 'original', max: 'original' } },
        pan: { onPanComplete },
      })
      const { min, max } = first.scales.x

      const event = wheel(first, { deltaX: 100 })

      expect(event.defaultPrevented).toBe(false)
      expectRange(first, 'x', min, max)
      expect(isPinned(first)).toBe(false)
      expect(isPinned(second)).toBe(false)
      await delay(350)
      expect(onPanComplete).not.toHaveBeenCalled()
    })

    it('should tell of a range that is set while nothing moves, and leave the event to the page', async function () {
      const onPan = vi.fn()
      const onPanComplete = vi.fn()
      const chart = createChart({ pan: { mode: 'y', onPan, onPanComplete } })
      const ZoomPlugin = Chart.registry.getPlugin('zoom')
      const original = ZoomPlugin.panFunctions.linear
      // Sets the range the scale has, one end off by what rounding can change.
      ZoomPlugin.panFunctions.linear = (scale) => {
        scale.options.min = scale.min
        scale.options.max = scale.max * (1 + Number.EPSILON * 4)
        return true
      }
      try {
        const event = wheel(chart, { deltaY: 100 })

        expect(event.defaultPrevented).toBe(false)
        expect(onPan).toHaveBeenCalledTimes(1)
        expect(Object.keys(onPan.mock.calls[0][0].ranges)).toEqual(['y'])
        await vi.waitFor(() => expect(onPanComplete).toHaveBeenCalledTimes(1))
      } finally {
        if (original) {
          ZoomPlugin.panFunctions.linear = original
        } else {
          delete ZoomPlugin.panFunctions.linear
        }
      }
    })

    it('should pin the other chart while distance adds up on a time scale that rounds', async function () {
      const onPanComplete = vi.fn()
      const [first, second] = createSynced({
        ends: [Date.parse('2024-01-10'), Date.parse('2024-01-20')],
        x: { type: 'time', time: { unit: 'day', round: 'day' } },
        pan: { onPanComplete },
      })
      const { min, max } = first.scales.x

      const event = wheel(first, { deltaX: first.scales.x.width / 100 })

      expect(event.defaultPrevented).toBe(true)
      expectRange(first, 'x', min, max)
      expect(isPinned(first)).toBe(true)
      expect(isPinned(second)).toBe(true)
      await vi.waitFor(() => expect(onPanComplete).toHaveBeenCalledTimes(1))
    })

    it('should keep two charts in step without them answering each other', async function () {
      const charts = []
      const calls = []
      // The handler of the documentation.
      function sync({ chart, trigger, ranges }) {
        calls.push([charts.indexOf(chart), trigger])
        if (trigger === 'api') {
          return
        }
        for (const other of charts) {
          if (other !== chart) {
            for (const [scaleId, range] of Object.entries(ranges)) {
              other.zoomScale(scaleId, range)
            }
          }
        }
      }
      const options = { pan: { onPan: sync }, zoom: { onZoom: sync } }
      charts.push(createChart(options), createChart(options))
      const [first, second] = charts
      const expectInStep = () => {
        for (const id of ['x', 'y']) {
          expectRange(second, id, first.scales[id].min, first.scales[id].max)
        }
      }

      wheel(first, { deltaX: 30, deltaY: 20 })
      wheel(first, { deltaX: 30 })
      await nextFrame()
      await nextFrame()

      expect(first.scales.x.min).toBeGreaterThan(40)
      expectInStep()
      // Each pan of the first chart, and the zoom it made on the second for
      // each scale of it.
      expect(calls).toEqual([
        [0, 'wheel'],
        [1, 'api'],
        [1, 'api'],
        [0, 'wheel'],
        [1, 'api'],
      ])

      calls.length = 0
      wheel(second, { deltaY: -40 })
      await nextFrame()

      expectInStep()
      expect(calls).toEqual([
        [1, 'wheel'],
        [0, 'api'],
      ])
    })
  })
})
