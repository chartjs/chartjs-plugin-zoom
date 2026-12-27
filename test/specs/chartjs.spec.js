import { animator } from 'chart.js'
import { acquireChart } from 'chartjs-test-utils'
import { nextFrame, simulatePan, triggerWheelEvent } from '../utils.js'

// Regression specs for bugs in Chart.js that were reported here, so they depend
// on the Chart.js version: #710 and #728 are fixed in 4.6.2, #656 and #942 in
// 4.6.4. The plugin itself still works with any version in its peer range.
describe('fixed in Chart.js', function () {
  // Fixed by https://github.com/chartjs/Chart.js/pull/12666
  describe('pan during an animation', function () {
    let chart

    const settled = () => expect.poll(() => animator.running(chart), { timeout: 3000 }).toBe(false)

    async function midAnimation() {
      await nextFrame()
      await nextFrame()
      expect(animator.running(chart)).toBe(true)
    }

    // How far the farthest point element is from where the scales put its value.
    function distanceFromScales() {
      const { x, y } = chart.scales
      const elements = chart.getDatasetMeta(0).data

      return Math.max(
        ...chart.data.datasets[0].data.map((point, i) =>
          Math.hypot(elements[i].x - x.getPixelForValue(point.x), elements[i].y - y.getPixelForValue(point.y))
        )
      )
    }

    beforeEach(async function () {
      chart = acquireChart({
        type: 'line',
        data: { datasets: [{ data: Array.from({ length: 11 }, (_, i) => ({ x: i, y: i * 10 })) }] },
        options: {
          animation: { duration: 500 },
          scales: { x: { type: 'linear' }, y: { type: 'linear', min: -100, max: 200 } },
          plugins: {
            zoom: { pan: { enabled: true, mode: 'xy' }, zoom: { mode: 'xy', wheel: { enabled: true } } },
          },
        },
      })
      await settled()
    })

    it('should move the points with the scales during a data animation (#656)', async function () {
      chart.data.datasets[0].data[5].y = 150
      chart.update()
      await midAnimation()

      const { min } = chart.scales.x
      chart.pan({ x: -30, y: 40 })
      expect(chart.scales.x.min).toBeGreaterThan(min)
      await settled()

      expect(distanceFromScales()).toBeLessThan(1)
    })

    it('should move the points with the scales during a wheel zoom animation (#942)', async function () {
      triggerWheelEvent(chart, {
        x: (chart.chartArea.left + chart.chartArea.right) / 2,
        y: (chart.chartArea.top + chart.chartArea.bottom) / 2,
        deltaY: -100,
      })
      await midAnimation()

      const { min } = chart.scales.x
      simulatePan(chart, { deltaX: -60 })
      expect(chart.scales.x.min).toBeGreaterThan(min)
      await settled()

      expect(distanceFromScales()).toBeLessThan(1)
    })

    it('should move the points with the scales during a reset animation (#942)', async function () {
      chart.zoom(1.5, 'none')
      chart.resetZoom()
      await midAnimation()

      const { min } = chart.scales.x
      simulatePan(chart, { deltaX: -60 })
      expect(chart.scales.x.min).toBeGreaterThan(min)
      await settled()

      expect(distanceFromScales()).toBeLessThan(1)
    })
  })

  it('should return to the original range after zooming in and out on a scale with grace (#710)', function () {
    const chart = acquireChart({
      type: 'line',
      data: { labels: ['a', 'b'], datasets: [{ data: [50, 100] }] },
      options: { scales: { y: { grace: '20%' } }, plugins: { zoom: { zoom: { mode: 'y' } } } },
    })
    expect(chart.scales.y.min).toBe(40)
    expect(chart.scales.y.max).toBe(110)

    for (let i = 0; i < 8; i++) {
      chart.zoom(1.2)
    }
    expect(chart.scales.y.max - chart.scales.y.min).toBeLessThan(60)
    // zoom(1.2) keeps 0.8 of the range, so zoom(0.75) is its inverse: 1.25 of it.
    for (let i = 0; i < 8; i++) {
      chart.zoom(0.75)
    }

    expect(chart.scales.y.min).toBeCloseTo(40)
    expect(chart.scales.y.max).toBeCloseTo(110)
  })

  it('should zoom a category scale that takes its labels from object data (#728)', function () {
    const data = Array.from({ length: 20 }, (_, i) => ({ x: `L${i}`, y: i }))
    const chart = acquireChart({
      type: 'line',
      data: { datasets: [{ data }] },
      options: { plugins: { zoom: { zoom: { mode: 'x' } } } },
    })
    expect(chart.scales.x.max).toBe(19)

    chart.zoom(1.3)

    expect(chart.scales.x.min).toBe(3)
    expect(chart.scales.x.max).toBe(16)
  })
})
