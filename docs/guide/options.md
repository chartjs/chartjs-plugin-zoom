# Options

The options for chartjs-plugin-zoom should be placed in `options.plugins.zoom` in chart.js configuration.

The options are split in three sub-objects, [limits](#limits), [pan](#pan) and [zoom](#zoom).

```js
export const chart = new Chart('id', {
  type: 'bar',
  data: {},
  options: {
    plugins: {
      zoom: {
        pan: {
          // pan options and/or events
        },
        limits: {
          // axis limits
        },
        zoom: {
          // zoom options and/or events
        }
      }
    }
  }
})
```

## Pan

### Pan Options

| Name | Type | Default | Description
| ---- | ---- | ------- | ----------
| `enabled` | `boolean` | `false` | Enable panning
| `mode` | `'x'`\|`'y'`\|`'xy'` | `'xy'` | Allowed panning directions
| `modifierKey` | `'ctrl'`\|`'alt'`\|`'shift'`\|`'meta'` | `null` |  Modifier key required for dragging to pan with the mouse
| `button` | `'left'`\|`'middle'`\|`'right'` | `'left'` | Mouse button that pans. Touch and pen input always pan. With `'right'` the context menu of the canvas is turned off, and with `'middle'` the browser's autoscroll
| `scaleMode` | `'x'`\|`'y'`\|`'xy'` | `undefined` | Enable panning over a scale for that axis (regardless of mode)
| `overScaleMode` | `'x'`\|`'y'`\|`'xy'` | `undefined` | Enable panning over a scale for that axis (but only if mode is also enabled), and disables panning along that axis otherwise. Deprecated.
| `threshold` | `number` | `10` | Minimal pan distance required before actually applying pan
| `wheel` | [`PanWheelOptions`](#pan-wheel-options) | | Options of panning with the mouse wheel or a touchpad

#### Pan wheel options

| Name | Type | Default | Description
| ---- | -----| ------- | -----------
| `enabled` | `boolean` | `false` | Enable panning with the mouse wheel or a touchpad. Requires `pan.enabled`
| `modifierKey` | `'ctrl'`\|`'alt'`\|`'shift'`\|`'meta'` | `null` |  Modifier key required for panning with the wheel
| `completeDelay` | `number` | `250` | Time in milliseconds without panning by the wheel after which `onPanComplete` is called. With `0` there is no waiting: it is called as soon as an update is done, and updates that follow each other without a pause can share one call

See [panning with the wheel](#panning-with-the-wheel).

### Pan Events

| Name | Arguments | Description
| ---- | --------- | -----------
| `onPan` | `{chart,trigger,delta,ranges}` | Called while the chart is being panned. See [what the callbacks are told](#what-onzoom-and-onpan-are-told)
| `onPanComplete` | `{chart}` | Called once panning is completed
| `onPanRejected` | `{chart,event}` | Called when panning is rejected due to missing modifier key. `event` is the normalized gesture event that failed
| `onPanStart` | `{chart,event,point}` | Called when panning is about to start. If this callback returns false, panning is aborted and `onPanRejected` is invoked

### Panning with the wheel

With `pan.wheel.enabled`, a horizontal scroll (`deltaX`) pans the horizontal scales and a vertical one (`deltaY`) the vertical scales, by the scrolled distance: scrolling down shows what is below. `pan.mode` and `pan.scaleMode` apply at the position of the pointer, as for a drag. `pan.modifierKey`, `pan.button` and `pan.threshold` do not apply to the wheel; the [Pan with the Wheel](../samples/pan/wheel.md) sample shows it.

```js
const zoomPluginOptions = {
  pan: {enabled: true, mode: 'y', wheel: {enabled: true}},
  zoom: {wheel: {enabled: true, modifierKey: 'ctrl'}, mode: 'y'},
  limits: {y: {min: 'original', max: 'original'}}
}
```

When [wheel zoom](#wheel-options) is enabled too, each event does one of the two:

1. If `pan.wheel.modifierKey` is set and held, it pans.
2. Otherwise, if wheel zoom is enabled and its modifier key, if any, is held, it zooms.
3. Otherwise, if `pan.wheel` has no modifier key, it pans.
4. Otherwise nothing happens, and `onZoomRejected` is called if wheel zoom is enabled.

With the ctrl key down, the wheel zooms the page in a browser, and a pinch on a touchpad arrives as such an event too. So a ctrl event does not pan unless `pan.wheel.modifierKey` is `'ctrl'`.

Some browsers report shift and the wheel as a horizontal scroll and others as a vertical one. With `modifierKey: 'shift'` and only one direction that can be panned, both move the chart in that direction.

An event cannot be split between the chart and the page. One whose larger part is along a direction that cannot be panned is left to the page, so a slightly slanted swipe still scrolls it. Otherwise the chart takes the whole event if any scale can use it.

**Scrolling the page.** The chart takes an event away from the page only when it can move that way. At the end of a category scale or at a [limit](#limits), and for a direction that cannot be panned, the page scrolls as usual. A scale without limits has no end unless it is a category scale, so set `limits` to let the page scroll on past the data; where `min` and `max` are set in the scale options, `'original'` is that initial window, and the wheel has nowhere to pan until the chart is zoomed in. An event that can no longer be cancelled, because the page is already scrolling, does not pan.

**Callbacks.** As with wheel zoom, the first event is applied at once and the ones that follow before the next animation frame together in that frame, so for the events the chart takes, `onPan` is called at most once per frame, with the trigger `'wheel'`. It is called when a range was set on a scale or a scale moved. A range can be set while nothing moves on screen yet, as on a time scale with `time.round` while the distance adds up. `onPan` is told of those too, so that `ranges` can be repeated on other charts. After `onPan`, `onPanComplete` is called once the wheel has not panned for `completeDelay` milliseconds. Distance that is still adding up counts as panning. `onPanStart` and `onPanRejected` are not called for the wheel, and `chart.isZoomingOrPanning()` stays `false`.

## Zoom

### Zoom Options

| Name | Type | Default | Description
| ---- | ---- | ------- | ----------
| `wheel` | [`WheelOptions`](#wheel-options) | | Options of the mouse wheel behavior
| `drag` | [`DragOptions`](#drag-options) | | Options of the drag-to-zoom behavior
| `pinch` | [`PinchOptions`](#pinch-options) | | Options of the pinch behavior
| `mode` | `'x'`\|`'y'`\|`'xy'` | `'xy'` | Allowed zoom directions
| `scaleMode` | `'x'`\|`'y'`\|`'xy'` | `undefined` | Which of the enabled zooming directions should only be available when the mouse cursor is over a scale for that axis
| `overScaleMode` | `'x'`\|`'y'`\|`'xy'` | `undefined` | Allowed zoom directions when the mouse cursor is over a scale for that axis (but only if mode is also enabled), and disables zooming along that axis otherwise. Deprecated; use `scaleMode` instead.

#### Wheel options

| Name | Type | Default | Description
| ---- | -----| ------- | -----------
| `enabled` | `boolean` | `false` | Enable zooming via mouse wheel
| `speed` | `number` | `0.1` | Factor of zoom speed applied per notch of a mouse wheel
| `modifierKey` | `'ctrl'`\|`'alt'`\|`'shift'`\|`'meta'` | `null` |  Modifier key required for zooming via mouse wheel
| `completeDelay` | `number` | `250` | Time in milliseconds without a zoom by the wheel after which `onZoomComplete` is called. With `0` there is no waiting: it is called as soon as an update is done, and updates that follow each other without a pause can share one call

The first wheel event zooms at once. The events that follow it before the next animation frame are applied together in that frame, around the position of the latest one, so a stream of events updates the chart, and calls `onZoom`, once per frame. `onZoomComplete` is called once no update has followed for `completeDelay` milliseconds.

#### Drag options

| Name | Type | Default | Description
| ---- | -----| ------- | -----------
| `enabled` | `boolean` | `false` | Enable drag-to-zoom
| `backgroundColor` | `Color` | `'rgba(225,225,225,0.3)'` | Fill color
| `borderColor` | `Color` | `'rgba(225,225,225)'` | Stroke color
| `borderWidth` | `number` | `0` | Stroke width
| [`drawTime`](#draw-time) | `string` | `beforeDatasetsDraw` | When the dragging box is drawn on the chart
| `threshold` | `number` | `0` | Minimal zoom distance required before actually applying zoom
| `modifierKey` | `'ctrl'`\|`'alt'`\|`'shift'`\|`'meta'` | `null` |  Modifier key required for drag-to-zoom
| `maintainAspectRatio` | `boolean` | `undefined` | Maintain aspect ratio of the chart

## Draw Time

The `drawTime` option for zooming determines where in the chart lifecycle the drag box drawing occurs. Four potential options are available:

| Option | Notes
| ---- | ----
| `'beforeDraw'` | Occurs before any drawing takes place
| `'beforeDatasetsDraw'` | Occurs after drawing of axes, but before datasets
| `'afterDatasetsDraw'` | Occurs after drawing of datasets but before items such as the tooltip
| `'afterDraw'` | After other drawing is completed

#### Pinch options

| Name | Type | Default | Description
| ---- | -----| ------- | -----------
| `enabled` | `boolean` | `false` | Enable zooming via pinch

### Zoom Events

| Name | Arguments | Description
| ---- | --------- | -----------
| `onZoom` | `{chart,trigger,ranges,amount}` | Called while the chart is being zoomed. See [what the callbacks are told](#what-onzoom-and-onpan-are-told)
| `onZoomComplete` | `{chart}` | Called once zooming is completed
| `onZoomRejected` | `{chart,event}` | Called when zoom is rejected due to missing modifier key. `event` is the native event that failed
| `onZoomStart` | `{chart,event,point}` | Called when zooming is about to start. If this callback returns false, zooming is aborted and `onZoomRejected` is invoked

### What `onZoom` and `onPan` are told

| Name | Type | In | Description
| ---- | ---- | -- | -----------
| `chart` | `Chart` | both | The chart
| `trigger` | `string` | both | What caused it. For a zoom `'wheel'`, `'drag'`, `'pinch'` or `'api'`, for a pan `'drag'`, `'wheel'` or `'api'`. `'api'` is a call from code, such as `chart.zoom()` or `chart.pan()`
| `ranges` | `{[scaleId]: {min, max}}` | both | The scales the zoom or pan set a range on, each with the range it has afterwards. Limits have been applied.
| `amount` | `{x, y, focalPoint}` | `onZoom` | The zoom factors that were asked for. Only present when zooming by a factor, which is with the wheel, a pinch or `chart.zoom()`; a drag zoom and `chart.zoomScale()` zoom to a range instead
| `delta` | `{x, y}` | `onPan` | The distance in pixels the pan was asked for, positive to the right and down, the way the content moves. For the [wheel](#panning-with-the-wheel), the events applied together in one frame are added up

`amount` and `delta` are the request, before limits. They only mean the same on another chart if that chart has the same size and the same scales, so to repeat what the user did on other charts, use `ranges`:

```js
function sync({chart, trigger, ranges}) {
  if (trigger === 'api') {
    // Came from the loop below, on another chart.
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

const options = {
  plugins: {
    zoom: {
      pan: {enabled: true, onPan: sync},
      zoom: {wheel: {enabled: true}, onZoom: sync},
    }
  }
}
```

## Touch devices

When panning or pinch zooming is enabled, the plugin sets the [`touch-action`](https://developer.mozilla.org/en-US/docs/Web/CSS/touch-action) style of the canvas so that touch gestures reach the chart instead of scrolling or zooming the page. It claims only the directions those gestures use:

| Directions used | `touch-action` | On the chart
| ---- | ---- | ----
| `x` only | `pan-y` | A vertical swipe scrolls the page
| `y` only | `pan-x` | A horizontal swipe scrolls the page
| both | `none` | The page does not scroll

The directions used are those of `pan.mode` and `pan.scaleMode` when panning is enabled, and of `zoom.mode` when pinch zooming is enabled. A `modifierKey` only applies to the mouse, so it does not free a direction for scrolling. The value is recomputed on every chart update.

To keep a page scrollable on a phone when the chart fills most of the screen, limit these to one axis. The browser's own pinch zoom is always turned off over the chart, in all three cases.

## Limits

Limits options define the limits per axis for pan and zoom.

### Limit options

| Name | Type | Description
| ---- | -----| -----------
| `x` | [`ScaleLimits`](#scale-limits) | Limits for x-axis
| `y` | [`ScaleLimits`](#scale-limits) | Limits for y-axis

If you're using multiple or custom axes (scales), you can define limits for those, too.

```js
export const chart = new Chart('id', {
  type: 'line',
  data: {},
  options: {
    scales: {
      y: {
        min: 20,
        max: 80,
      },
      y2: {
        position: 'right',
        min: -5,
        max: 5
      }
    },
    plugins: {
      zoom: {
        limits: {
          y: {min: 0, max: 100},
          y2: {min: -5, max: 5}
        },
      }
    }
  }
})
```

#### Scale Limits

| Name | Type | Description
| ---- | -----| -----------
| `min` | `number | 'original'` | Minimum allowed value for scale.min
| `max` | `number | 'original'` | Maximum allowed value for scale.max
| `minRange` | `number` | Minimum allowed range (max - min). This defines the max zoom level.
| `maxRange` | `number` | Maximum allowed range (max - min) when zooming out. Defaults to no limit.

For example, set `limits.x` to `{ minRange: 10, maxRange: 1000 }` to keep the visible x-axis range between 10 and 1000 units when zooming. You can still pan across the data at either zoom limit. Use `min` and `max` to restrict how far you can pan.

You may use the keyword `'original'` in place of a numeric limit to instruct chartjs-plugin-zoom to use the limits the scale would have without any zooming or panning. A bound set in the scale options stays as it is; one the scale derives from the data follows the data, so data that arrives while the chart is zoomed can be reached.
