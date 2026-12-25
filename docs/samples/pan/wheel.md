# Pan with the Wheel

In this example the mouse wheel or a touchpad moves through the categories, and the wheel with the ctrl key zooms. At the first and the last category the page scrolls on.

```js chart-editor
// <block:data:1>
const DATA_COUNT = 40
const NUMBER_CFG = {count: DATA_COUNT, min: 0, max: 100}
const data = {
  labels: Array.from({length: DATA_COUNT}, (_, i) => 'Item ' + (i + 1)),
  datasets: [{
    label: 'My First dataset',
    borderColor: Utils.randomColor(0.7),
    backgroundColor: Utils.randomColor(0.5),
    data: Utils.numbers(NUMBER_CFG),
  }]
}
// </block:data>

// <block:scales:2>
const scales = {
  x: {
    min: 0,
    max: 100,
  },
  y: {
    min: 0,
    max: 9,
  },
}
// </block:scales>

// <block:zoom:0>
const zoomOptions = {
  pan: {
    enabled: true,
    mode: 'y',
    wheel: {
      enabled: true,
    },
  },
  zoom: {
    wheel: {
      enabled: true,
      modifierKey: 'ctrl',
    },
    mode: 'y',
  }
}
// </block:zoom>

// <block:config:1>
const config = {
  type: 'bar',
  data: data,
  options: {
    indexAxis: 'y',
    scales: scales,
    plugins: {
      zoom: zoomOptions,
    },
  },
}
// </block:config>

const actions = [
  {
    name: 'Reset zoom',
    handler(chart) {
      chart.resetZoom('zoom')
    }
  }
]

module.exports = {
  actions,
  config,
}
```
