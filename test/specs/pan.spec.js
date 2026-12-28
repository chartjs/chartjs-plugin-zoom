import { acquireChart } from 'chartjs-test-utils'
import { dispatchPointer, simulatePan } from '../utils.js'

describe('pan', function () {
  const data = {
    labels: ['a', 'b', 'c', 'd', 'e'],
    datasets: [
      {
        data: [
          {
            x: 1,
            y: 3,
          },
          {
            x: 2,
            y: 2,
          },
          {
            x: 3,
            y: 1,
          },
        ],
      },
    ],
  }

  describe('delta', function () {
    it('should be applied cumulatively', function () {
      const chart = acquireChart({
        type: 'line',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'x',
              },
            },
          },
          scales: {
            x: {
              min: 1,
              max: 2,
            },
          },
        },
      })
      const scale = chart.scales.x
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(2)
      chart.pan(20)
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(2)
      chart.pan(20)
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(2)
      chart.pan(20)
      expect(scale.min).toBe(0)
      expect(scale.max).toBe(1)
    })

    it('should not give credit', function () {
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              limits: {
                x: {
                  max: 4,
                },
              },
              pan: {
                enabled: true,
                mode: 'x',
              },
            },
          },
          scales: {
            x: {
              min: 1,
              max: 3,
            },
          },
        },
      })
      const scale = chart.scales.x
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(3)
      chart.pan(-2000)
      expect(scale.min).toBe(2)
      expect(scale.max).toBe(4)
      chart.pan(-2000)
      expect(scale.min).toBe(2)
      expect(scale.max).toBe(4)
      chart.pan(50)
      expect(scale.min).toBeLessThan(2)
      expect(scale.max).toBe(scale.min + 2)
    })

    it('should not pin a category scale that has nowhere to pan to', function () {
      const chart = acquireChart({
        type: 'bar',
        data: { labels: ['a', 'b', 'c', 'd'], datasets: [{ data: [1, 2, 3, 4] }] },
        options: { plugins: { zoom: { pan: { enabled: true, mode: 'x' } } } },
      })

      // Shorter than a step, and then against both ends.
      chart.pan({ x: 3 })
      chart.pan({ x: 500 })
      chart.pan({ x: -500 })

      expect(chart.options.scales.x.min).toBeUndefined()
      expect(chart.options.scales.x.max).toBeUndefined()
      expect(chart.isZoomedOrPanned()).toBe(false)

      // So it still follows its labels.
      chart.data.labels.push('e')
      chart.data.datasets[0].data.push(5)
      chart.update()

      expect(chart.scales.x.max).toBe(4)
    })

    it('should not pin a category scale that its limits keep where it is', function () {
      const chart = acquireChart({
        type: 'bar',
        data: { labels: ['a', 'b', 'c', 'd'], datasets: [{ data: [1, 2, 3, 4] }] },
        options: {
          plugins: { zoom: { pan: { enabled: true, mode: 'x' }, limits: { x: { min: 'original', max: 'original' } } } },
        },
      })
      chart.data.labels.push('e')
      chart.data.datasets[0].data.push(5)

      // The chart has not been updated, so the scale and its limits still end
      // at 'd' while there is a label to step to.
      chart.pan({ x: -500 })

      expect(chart.options.scales.x.min).toBeUndefined()
      expect(chart.options.scales.x.max).toBeUndefined()
    })

    describe('past a limit', function () {
      const points = (k = 1) => Array.from({ length: 101 }, (_, i) => ({ x: i * k, y: i }))

      function createChart(type, zoom, k = 1) {
        return acquireChart({
          type: 'line',
          data: { datasets: [{ data: points(k) }] },
          options: {
            parsing: false,
            scales: { x: { type } },
            plugins: {
              zoom: {
                pan: { enabled: true, mode: 'x' },
                limits: { x: { min: 'original', max: 'original' }, y: { min: 'original', max: 'original' } },
                ...zoom,
              },
            },
          },
        })
      }

      it('should stop at the limit on a linear scale', function () {
        const chart = createChart('linear')
        chart.zoomScale('x', { min: 10, max: 60 })

        // Much further than the distance to the start of the data.
        chart.pan({ x: 2000 })

        expect(chart.scales.x.min).toBe(0)
        expect(chart.scales.x.max).toBe(50)
      })

      it('should stop at the limit on a time scale', function () {
        const hour = 3600e3
        const chart = createChart('time', {}, hour)
        chart.zoomScale('x', { min: 40 * hour, max: 90 * hour })

        chart.pan({ x: -2000 })

        expect(chart.scales.x.min).toBe(50 * hour)
        expect(chart.scales.x.max).toBe(100 * hour)
      })

      it('should keep the size of the range when it stops', function () {
        const chart = createChart('linear', { limits: { x: { min: 5, max: 95 } } })
        chart.zoomScale('x', { min: 10, max: 60 })

        chart.pan({ x: 2000 })

        expect(chart.scales.x.min).toBe(5)
        expect(chart.scales.x.max).toBe(55)
      })

      it('should not pin a scale that shows its whole range', function () {
        const chart = createChart('linear', { pan: { enabled: true, mode: 'xy' } })

        chart.pan({ x: 50, y: 50 })
        chart.pan({ x: -50, y: -50 })

        expect(chart.options.scales.x.min).toBeUndefined()
        expect(chart.options.scales.x.max).toBeUndefined()
        expect(chart.options.scales.y.min).toBeUndefined()
        expect(chart.options.scales.y.max).toBeUndefined()
        expect(chart.isZoomedOrPanned()).toBe(false)

        // So it still follows its data.
        chart.data.datasets[0].data = points().concat([{ x: 200, y: 300 }])
        chart.update()

        expect(chart.scales.x.max).toBe(200)
        expect(chart.scales.y.max).toBe(300)
      })

      it('should not pin the scale across when only one is zoomed', function () {
        const chart = createChart('linear', { pan: { enabled: true, mode: 'xy' } })
        // The same y range in every part of x, so that zooming x leaves y
        // showing its whole range, with nowhere to pan to.
        chart.data.datasets[0].data = points().map(({ x }, i) => ({ x, y: (i % 2) * 100 }))
        chart.update()
        chart.zoomScale('x', { min: 10, max: 60 })

        chart.pan({ x: -40, y: 40 })

        expect(chart.scales.x.min).toBeGreaterThan(10)
        expect(chart.options.scales.y.min).toBeUndefined()
        expect(chart.options.scales.y.max).toBeUndefined()
      })

      describe('when computing the other end changes its last digits', function () {
        const original = { min: 'original', max: 'original' }

        function createScatter(xs, x, limits = original) {
          return acquireChart({
            type: 'scatter',
            data: { datasets: [{ data: xs.map((value, i) => ({ x: value, y: i % 2 })) }] },
            options: {
              scales: { x },
              plugins: { zoom: { pan: { enabled: true, mode: 'x' }, limits: { x: limits } } },
            },
          })
        }

        const range = ({ min, max }) => ({ min, max })

        function expectNotPinned(chart, direction) {
          const x = range(chart.scales.x)
          const y = range(chart.scales.y)

          chart.pan({ x: direction })

          expect(chart.options.scales.x.min).toBeUndefined()
          expect(chart.options.scales.x.max).toBeUndefined()
          expect(range(chart.scales.x)).toEqual(x)
          expect(range(chart.scales.y)).toEqual(y)
          expect(chart.isZoomedOrPanned()).toBe(false)
        }

        for (const direction of [500, -500]) {
          describe(`panned by ${direction} px`, function () {
            it('should not pin a scale with tick bounds', function () {
              const chart = createScatter([-0.036, 1.046], {})

              expectNotPinned(chart, direction)

              chart.data.datasets[0].data.push({ x: 3, y: 0 })
              chart.update()
              expect(chart.scales.x.max).toBeGreaterThanOrEqual(3)
            })

            it('should not pin a scale with data bounds', function () {
              const chart = createScatter([-3.24, 17.346], { bounds: 'data' })

              expectNotPinned(chart, direction)

              chart.data.datasets[0].data.push({ x: 30, y: 0 })
              chart.update()
              expect(chart.scales.x.max).toBe(30)
            })
          })
        }

        it('should not pin a scale whose end differs from the limit by rounding', function () {
          // The data starts at 0.30000000000000004.
          const chart = createScatter([0.1 + 0.2, 5], { bounds: 'data' }, { min: 0.3 })

          expectNotPinned(chart, 500)
        })

        // Logarithmic and timeseries scales are panned by another path. Each of
        // these views ends at a data point, with a limit a rounding past it.
        for (const [name, type, xs, view, limits, direction] of [
          ['logarithmic', 'logarithmic', [0.1 + 0.2, 0.7, 1.3, 5], [0, 2], { min: 0.3 }, 500],
          [
            'timeseries',
            'timeseries',
            [1700000000000.131, 1700000003000, 1700000008000, 1700000020000],
            [0, 2],
            { min: 1700000000000.13 },
            500,
          ],
          // Here the far end of the view moves many times as far as the near one.
          [
            'unevenly spaced timeseries',
            'timeseries',
            [1700000000000.131, 1700000001000, 1700000011000, 1700000020000],
            [0, 2],
            { min: 1700000000000.13 },
            500,
          ],
          // Here the limit is moved back to the original end of the scale.
          [
            'logarithmic, at its upper end,',
            'logarithmic',
            [0.478, 1.469662712275423, 4.270585673156635, 10.504738893915109],
            [1, 3],
            { max: 10.50473889391511 },
            -500,
          ],
        ]) {
          it(`should not change a zoomed ${name} scale that a limit keeps where it is`, function () {
            const chart = acquireChart({
              type: 'scatter',
              data: { datasets: [{ data: xs.map((value, i) => ({ x: value, y: [1, 2, 9, 3][i] })) }] },
              options: {
                scales: { x: { type, bounds: 'data' } },
                plugins: { zoom: { pan: { enabled: true, mode: 'x' }, limits: { x: limits } } },
              },
            })
            chart.zoomScale('x', { min: xs[view[0]], max: xs[view[1]] })
            const x = range(chart.scales.x)
            const y = range(chart.scales.y)

            chart.pan({ x: direction })

            expect(range(chart.scales.x)).toEqual(x)
            expect(range(chart.scales.y)).toEqual(y)
          })
        }

        it('should not pin a short range between large ends', function () {
          // The rounding follows the size of the ends, not the range between them.
          const chart = createScatter([1000.1 + 0.2, 1000.4], { bounds: 'data' }, { min: 1000.3 })

          expectNotPinned(chart, 500)
        })

        it('should not pin a scale with negative ends', function () {
          const chart = createScatter([-17.346, -3.24], { bounds: 'data' })

          expectNotPinned(chart, 500)
          expectNotPinned(chart, -500)
        })

        it('should not move the far end of a zoomed scale', function () {
          const chart = createScatter([-3.24, 40], { bounds: 'data' })
          chart.zoomScale('x', { min: -3.24, max: 17.346 })

          for (let i = 0; i < 20; i++) {
            chart.pan({ x: 500 })
          }

          expect(chart.options.scales.x.min).toBe(-3.24)
          expect(chart.options.scales.x.max).toBe(17.346)
        })
      })

      describe('by very little', function () {
        // A timestamp in 2023. The next number up is a quarter of a microsecond away.
        const start = 1.7e12

        for (const [name, type, from, size] of [
          ['time scale that shows milliseconds', 'time', start, 10],
          ['deeply zoomed linear scale', 'linear', 1000, 1e-8],
        ]) {
          describe(`on a ${name}`, function () {
            function createZoomed(zoom) {
              const chart = acquireChart({
                type: 'line',
                data: {
                  datasets: [
                    {
                      data: [
                        { x: from, y: 0 },
                        { x: from + 10 * size, y: 1 },
                      ],
                    },
                  ],
                },
                options: { parsing: false, scales: { x: { type } }, plugins: { zoom } },
              })
              chart.zoomScale('x', { min: from + size / 10, max: from + size + size / 10 })
              return chart
            }

            const pan = { enabled: true, mode: 'x' }

            it('should pan up to the limit', function () {
              const chart = createZoomed({ pan, limits: { x: { min: from, max: from + 10 * size } } })

              chart.pan({ x: 5000 })

              expect(chart.scales.x.min).toBe(from)
              expect(chart.scales.x.max).toBeLessThan(from + size + size / 20)
            })

            it('should add up small pans', function () {
              const chart = createZoomed({ pan })
              const { min } = chart.scales.x

              for (let i = 0; i < 10; i++) {
                chart.pan({ x: 1 })
              }

              const moved = (10 * size) / chart.scales.x.width
              expect((min - chart.scales.x.min) / moved).toBeCloseTo(1, 1)
            })
          })
        }

        it('should pan to a limit just past the data on a time scale', function () {
          const chart = acquireChart({
            type: 'line',
            data: {
              datasets: [
                {
                  data: [
                    { x: start, y: 0 },
                    { x: start + 10, y: 1 },
                  ],
                },
              ],
            },
            options: {
              parsing: false,
              scales: { x: { type: 'time' } },
              plugins: { zoom: { pan: { enabled: true }, limits: { x: { min: start - 0.01 } } } },
            },
          })

          chart.pan({ x: 500 })

          expect(chart.scales.x.min - start).toBeCloseTo(-0.01, 3)
        })

        it('should not lose a pan the size of rounding that reaches no limit', function () {
          const chart = acquireChart({
            type: 'line',
            data: {
              datasets: [
                {
                  data: [
                    { x: start, y: 0 },
                    { x: start + 1, y: 1 },
                  ],
                },
              ],
            },
            options: { parsing: false, scales: { x: { type: 'time' } }, plugins: { zoom: { pan: { enabled: true } } } },
          })
          const { min } = chart.scales.x

          // Two steps of the numbers there are at this size.
          chart.pan({ x: chart.scales.x.width / 2048 })

          expect(chart.scales.x.min).toBeLessThan(min)
        })
      })

      it('should stop at the limit on a timeseries scale', function () {
        const hour = 3600e3
        const chart = createChart('timeseries', {}, hour)
        chart.zoomScale('x', { min: 40 * hour, max: 90 * hour })

        chart.pan({ x: -2000 })

        expect(chart.scales.x.min).toBeCloseTo(50 * hour, 3)
        expect(chart.scales.x.max).toBe(100 * hour)

        chart.pan({ x: 5000 })

        expect(chart.scales.x.min).toBe(0)
        expect(chart.scales.x.max).toBeCloseTo(50 * hour, 3)
      })

      it('should reach the limit of a timeseries scale in steps that do not end on it', function () {
        const hour = 3600e3
        const chart = createChart('timeseries', { limits: { x: { min: 0, max: 100 * hour } } }, hour)
        chart.zoomScale('x', { min: 40 * hour, max: 60 * hour })

        for (let i = 0; i < 50; i++) {
          chart.pan({ x: -37 })
        }
        expect(chart.scales.x.max).toBe(100 * hour)

        for (let i = 0; i < 100; i++) {
          chart.pan({ x: 37 })
        }
        expect(chart.scales.x.min).toBe(0)
      })

      it('should stop at the limit on a timeseries scale with uneven data', function () {
        const chart = acquireChart({
          type: 'line',
          data: { datasets: [{ data: [0, 1, 2, 4, 8, 16, 32, 64, 128, 256].map((x) => ({ x: x * 1000, y: x })) }] },
          options: {
            parsing: false,
            scales: { x: { type: 'timeseries' } },
            plugins: {
              zoom: { pan: { enabled: true, mode: 'x' }, limits: { x: { min: 'original', max: 'original' } } },
            },
          },
        })
        chart.zoomScale('x', { min: 2000, max: 32000 })
        const width = chart.scales.x.getPixelForValue(32000) - chart.scales.x.getPixelForValue(2000)

        chart.pan({ x: -5000 })

        expect(chart.scales.x.max).toBe(256000)
        // What is shown is as wide as it was: the pan did not zoom.
        expect(
          chart.scales.x.getPixelForValue(256000) - chart.scales.x.getPixelForValue(chart.scales.x.min)
        ).toBeCloseTo(width, 3)
      })

      it('should not pin a timeseries or logarithmic scale that shows its whole range', function () {
        const chart = acquireChart({
          type: 'line',
          data: {
            datasets: [{ data: [1, 3, 7, 20, 50, 130, 700, 3000].map((v, i) => ({ x: v * 977 + i, y: v * 1.3 })) }],
          },
          options: {
            parsing: false,
            scales: { x: { type: 'timeseries' }, y: { type: 'logarithmic' } },
            plugins: {
              zoom: {
                pan: { enabled: true, mode: 'xy' },
                limits: { x: { min: 'original', max: 'original' }, y: { min: 'original', max: 'original' } },
              },
            },
          },
        })

        for (const delta of [37, -37, 13.7, -211.3, 5000, -5000]) {
          chart.pan({ x: delta, y: delta })
        }

        expect(chart.options.scales.x.min).toBeUndefined()
        expect(chart.options.scales.x.max).toBeUndefined()
        expect(chart.options.scales.y.min).toBeUndefined()
        expect(chart.options.scales.y.max).toBeUndefined()
        expect(chart.isZoomedOrPanned()).toBe(false)
      })

      it('should stop at the limit on a logarithmic scale', function () {
        const chart = acquireChart({
          type: 'line',
          data: { datasets: [{ data: [1, 10, 100, 1000, 10000] }] },
          options: {
            scales: { y: { type: 'logarithmic' } },
            plugins: {
              zoom: { pan: { enabled: true, mode: 'y' }, limits: { y: { min: 'original', max: 'original' } } },
            },
          },
        })
        chart.zoomScale('y', { min: 10, max: 1000 })

        chart.pan({ y: -5000 })

        expect(chart.scales.y.min).toBe(1)
        expect(chart.scales.y.max).toBeCloseTo(100, 6)

        chart.pan({ y: 5000 })

        expect(chart.scales.y.max).toBe(10000)
        expect(chart.scales.y.min).toBeCloseTo(100, 6)
      })
    })

    it('should handle zero-dimension scales', function () {
      const chart = acquireChart({
        type: 'line',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'y',
              },
            },
          },
          scales: {
            y: {
              type: 'linear',
              min: 2,
              max: 2,
            },
          },
        },
      })
      const scale = chart.scales.y
      expect(scale.min).toBe(2)
      expect(scale.max).toBe(2)
      chart.pan(50)
      expect(scale.min).toBe(2)
      expect(scale.max).toBe(2)
      expect(scale.options.min).toBe(2)
      expect(scale.options.max).toBe(2)
    })

    it('should respect original limits', function () {
      const chart = acquireChart({
        type: 'line',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'x',
              },
              limits: {
                x: {
                  min: 'original',
                  max: 'original',
                },
              },
            },
          },
          scales: {
            x: {
              min: 1,
              max: 2,
            },
          },
        },
      })
      const scale = chart.scales.x
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(2)
      chart.pan(100)
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(2)
    })

    it('should respect original limits for nonlinear scales', function () {
      const chart = acquireChart({
        type: 'line',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'x',
              },
              limits: {
                x: {
                  min: 'original',
                  max: 'original',
                },
              },
            },
          },
          scales: {
            x: {
              type: 'logarithmic',
              min: 1,
              max: 10,
            },
          },
        },
      })
      const scale = chart.scales.x
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(10)
      chart.pan(100)
      expect(scale.min).toBe(1)
      expect(scale.max).toBe(10)
    })
  })

  describe('events', function () {
    it('should call onPanStart', function () {
      const startSpy = vi.fn()
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'xy',
                onPanStart: startSpy,
              },
            },
          },
        },
      })

      simulatePan(chart, { deltaX: -350, deltaY: 0 })
      expect(startSpy).toHaveBeenCalled()
      expect(chart.scales.x.min).not.toBe(1)
    })

    it('should call onPanRejected when onStartPan returns false', function () {
      const rejectSpy = vi.fn()
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'xy',
                onPanStart: () => false,
                onPanRejected: rejectSpy,
              },
            },
          },
        },
      })

      simulatePan(chart, { deltaX: -350, deltaY: 0 })
      // The rejection must not be repeated for every move of the same gesture.
      expect(rejectSpy).toHaveBeenCalledTimes(1)
      expect(chart.scales.x.min).toBe(1)
    })

    it('should call onPanRejected when the modifier key is not pressed', function () {
      const rejectSpy = vi.fn()
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'xy',
                modifierKey: 'ctrl',
                onPanRejected: rejectSpy,
              },
            },
          },
        },
      })

      simulatePan(chart, { deltaX: -350, deltaY: 0, pointerType: 'mouse' })
      expect(rejectSpy).toHaveBeenCalled()
      expect(chart.scales.x.min).toBe(1)

      simulatePan(chart, { deltaX: -350, deltaY: 0, pointerType: 'mouse', ctrlKey: true })
      expect(chart.scales.x.min).not.toBe(1)
    })

    it('should not pan with a non-primary mouse button', function () {
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'xy',
              },
            },
          },
        },
      })

      simulatePan(chart, { deltaX: -350, deltaY: 0, pointerType: 'mouse', button: 2 })
      expect(chart.scales.x.min).toBe(1)
    })

    it('should call onPanComplete', async function () {
      // Records the scale minimum at the time the callback runs.
      const completeSpy = vi.fn((ctx) => ctx.chart.scales.x.min)
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'xy',
                onPanComplete: completeSpy,
              },
            },
          },
        },
      })
      simulatePan(chart, { deltaX: -350, deltaY: 0 })

      await vi.waitFor(() => expect(completeSpy).toHaveBeenCalled())
      expect(completeSpy).not.toHaveReturnedWith(1)
    })

    it('should end the pan when a second pointer goes down', function () {
      const completeSpy = vi.fn()
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'xy',
                onPanComplete: completeSpy,
              },
            },
          },
        },
      })

      const node = chart.canvas
      const rect = node.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const y = rect.top + rect.height / 2
      const dispatch = dispatchPointer

      dispatch(node, 'pointerdown', 1, x, y)
      dispatch(node, 'pointermove', 1, x - 50, y)
      expect(chart.scales.x.min).not.toBe(1)

      // The pan ends even though pinch is disabled and no zoom takes over.
      dispatch(node, 'pointerdown', 2, x + 200, y)
      expect(completeSpy).toHaveBeenCalledTimes(1)

      // Lifting the first pointer must not let the second one resume that pan
      // from the old start position, which would jump the chart.
      const min = chart.scales.x.min
      dispatch(node, 'pointerup', 1, x - 50, y)
      dispatch(node, 'pointermove', 2, x + 200, y)
      expect(chart.scales.x.min).toBe(min)

      dispatch(node, 'pointerup', 2, x + 200, y)
      expect(completeSpy).toHaveBeenCalledTimes(1)
    })

    it('should not complete the pan when the gesture is cancelled', function () {
      const completeSpy = vi.fn()
      const chart = acquireChart({
        type: 'scatter',
        data,
        options: {
          plugins: {
            zoom: {
              pan: {
                enabled: true,
                mode: 'xy',
                onPanComplete: completeSpy,
              },
            },
          },
        },
      })

      const node = chart.canvas
      const rect = node.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const y = rect.top + rect.height / 2
      const dispatch = dispatchPointer

      dispatch(node, 'pointerdown', 1, x, y)
      dispatch(node, 'pointermove', 1, x - 50, y)
      dispatch(node, 'pointercancel', 1, x - 50, y)
      expect(completeSpy).not.toHaveBeenCalled()

      // The aborted pan must not be resumed by the next one.
      const min = chart.scales.x.min
      dispatch(node, 'pointerdown', 1, x, y)
      dispatch(node, 'pointermove', 1, x - 5, y)
      expect(chart.scales.x.min).toBe(min)
    })
  })

  describe('option changes', function () {
    const createChart = (pan) =>
      acquireChart({
        type: 'scatter',
        data,
        options: { plugins: { zoom: { pan: { mode: 'xy', ...pan } } } },
      })

    it('should not pan when disabled', function () {
      const startSpy = vi.fn()
      const chart = createChart({ enabled: false, onPanStart: startSpy })

      simulatePan(chart, { deltaX: -350, deltaY: 0 })

      expect(startSpy).not.toHaveBeenCalled()
      expect(chart.scales.x.min).toBe(1)
      expect(chart.isZoomingOrPanning()).toBe(false)
    })

    it('should start panning when enabled in an update', function () {
      const chart = createChart({ enabled: false })

      chart.options.plugins.zoom.pan.enabled = true
      chart.update()
      simulatePan(chart, { deltaX: -350, deltaY: 0 })

      expect(chart.scales.x.min).not.toBe(1)
    })

    it('should stop panning when disabled in an update', function () {
      const chart = createChart({ enabled: true })

      chart.options.plugins.zoom.pan.enabled = false
      chart.update()
      simulatePan(chart, { deltaX: -350, deltaY: 0 })

      expect(chart.scales.x.min).toBe(1)
    })

    it('should apply a threshold changed in an update', function () {
      const chart = createChart({ enabled: true, threshold: 1000 })

      simulatePan(chart, { deltaX: -350, deltaY: 0 })

      expect(chart.scales.x.min).toBe(1)

      chart.options.plugins.zoom.pan.threshold = 10
      chart.update()
      simulatePan(chart, { deltaX: -350, deltaY: 0 })

      expect(chart.scales.x.min).not.toBe(1)
    })
  })

  describe('a category scale', function () {
    const labels = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']

    // Shows four of the ten labels, from the middle.
    function createChart(axis, reverse, limits) {
      return acquireChart({
        type: 'line',
        data: { labels, datasets: [{ data: labels.map((_, i) => i) }] },
        options: {
          indexAxis: axis,
          scales: { [axis]: { min: 3, max: 6, reverse } },
          plugins: { zoom: { pan: { enabled: true, mode: axis }, limits } },
        },
      })
    }

    const rangeOf = (scale) => [scale.min, scale.max]
    const lengthOf = (scale) => (scale.isHorizontal() ? scale.width : scale.height)
    // A scale moves in whole labels, by one for each tenth of its length here.
    const stepOf = (scale) => lengthOf(scale) / 10

    for (const axis of ['x', 'y']) {
      for (const reverse of [false, true]) {
        describe(`on the ${axis} axis${reverse ? ', reversed' : ''}`, function () {
          for (const sign of [1, -1]) {
            it(`should move a label ${sign > 0 ? 'forward' : 'back'} along the pixels with the pan`, function () {
              const chart = createChart(axis, reverse)
              const scale = chart.scales[axis]
              const before = scale.getPixelForValue(4)

              chart.pan({ [axis]: sign * 1.2 * stepOf(scale) })

              // The label is still shown, so its pixels can be compared.
              expect(scale.min).toBeLessThanOrEqual(4)
              expect(scale.max).toBeGreaterThanOrEqual(4)
              expect(Math.sign(scale.getPixelForValue(4) - before)).toBe(sign)
            })
          }
        })
      }

      describe(`on the reversed ${axis} axis`, function () {
        it('should stop at the first and the last label and keep the number of labels', function () {
          const chart = createChart(axis, true)
          const scale = chart.scales[axis]
          const far = 2 * lengthOf(scale)

          // Reversed, the labels after the shown ones are before them in pixels.
          for (const [delta, range] of [
            [far, [6, 9]],
            [-far, [0, 3]],
          ]) {
            chart.pan({ [axis]: delta })
            expect(rangeOf(scale)).toEqual(range)
            chart.pan({ [axis]: delta })
            expect(rangeOf(scale)).toEqual(range)
          }
        })

        it('should stop at the limits', function () {
          const chart = createChart(axis, true, { [axis]: { min: 2, max: 7 } })
          const scale = chart.scales[axis]
          const far = 2 * lengthOf(scale)

          chart.pan({ [axis]: far })
          expect(rangeOf(scale)).toEqual([4, 7])
          chart.pan({ [axis]: -far })
          expect(rangeOf(scale)).toEqual([2, 5])
        })

        it('should add up distances that are shorter than a step', function () {
          const chart = createChart(axis, true)
          const scale = chart.scales[axis]
          const delta = 0.4 * stepOf(scale)

          chart.pan({ [axis]: delta })
          chart.pan({ [axis]: delta })
          expect(rangeOf(scale)).toEqual([3, 6])
          chart.pan({ [axis]: delta })
          expect(rangeOf(scale)).toEqual([4, 7])
        })
      })
    }
  })
})
