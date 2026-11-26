import { Template } from 'meteor/templating'
import { dataTarget } from '../../../utils/eventUtils'
import { createSubmitResponses } from '../utils/createSubmitResponses'
import { getExplanations } from '../utils/getExplanations'
import '../explanation/itemExplanations'
import '../../../components/image/image'
import '../../../components/soundbutton/soundbutton'
import './connectItemRenderer.css'
import './connectItemRenderer.html'

Template.connectItemRenderer.onCreated(function () {
  const instance = this
  instance.drag = null
  instance.state.setDefault({
    target: null,
    hover: null,
    selected: null,
    connections: null,
    dragging: false,
    dragOver: null,
    readOnly: null
  })

  instance.state.setDefault('responseCache', null)
  instance.state.setDefault('readOnly', false)
  instance.submitResponse = createSubmitResponses({
    onInput: instance.data.onInput,
    responseCache: {
      get: () => instance.state.get('responseCache'),
      set: val => instance.state.set('responseCache', val)
    }
  })

  instance.getResponse = () => {
    const connections = instance.state.get('connections') ?? []
    // solution lines are only shown as feedback and must never
    // be submitted as if the user had connected them
    const responses = connections
      .filter(c => !c.isSolution)
      .map(c => `${c.from},${c.to}`)

    // fallback for non-interaction
    if (responses.length === 0) {
      responses.push('__undefined__')
    }

    return responses
  }

  instance.createLine = ({ from, to, source, target, color }) => {
    // get the root position
    const root = instance.root
    if (!root) { return null }
    const rootRect = root.getBoundingClientRect()

    const rx = rootRect.left
    const ry = rootRect.top

    // get the source position
    const x1 = (source.left - rx) + source.width + 10
    const y1 = (source.top - ry) + source.height / 2

    // get the dropzone position
    const x2 = (target.left - rx)
    const y2 = (target.top - ry) + target.height / 2

    // center remove button on the middle of the line
    const cx = (x1 + x2) / 2
    const cy = ((y1 + y2) / 2) - 10

    // measure width and height of the svg container
    const width = rootRect.width
    const height = rootRect.height

    return { from, to, x1, y1, x2, y2, cx, cy, color, width, height }
  }

  instance.findEndpoint = (selector, index) =>
    instance.root?.querySelector(`${selector}[data-index="${index}"]`)

  instance.updateLinePositions = () => {
    const connections = instance.state.get('connections') ?? []
    let changed = false
    const positioned = connections.map(connection => {
      const source = instance.findEndpoint('.connect-source', connection.from)
      const target = instance.findEndpoint('.connect-dropzone', connection.to)
      if (!source || !target) { return connection }

      changed = true
      return {
        ...connection,
        ...instance.createLine({
          ...connection,
          source: source.getBoundingClientRect(),
          target: target.getBoundingClientRect()
        })
      }
    })

    if (changed) { instance.state.set('connections', positioned) }
  }

  instance.clearSelection = () => {
    instance.hidePreview()
    instance.state.set({ selected: null, dragging: false, dragOver: null })
  }

  // The preview line follows the pointer on every pointermove, so we
  // update the SVG attributes directly (throttled to one write per frame)
  // instead of going through reactive state, which would re-render the
  // template on each move. Elements are assigned in onRendered.
  instance.updatePreview = (x, y, dropzone) => {
    instance.previewPoint = { x, y, dropzone }
    if (instance.previewFrame) { return }

    instance.previewFrame = requestAnimationFrame(() => {
      instance.previewFrame = null
      const { previewPoint: point, previewSvg: svg, previewLine: line, root, drag } = instance
      if (!point || !svg || !line || !root || !drag?.element) { return }

      const rootRect = root.getBoundingClientRect()
      const source = drag.element.getBoundingClientRect()
      let x2 = point.x - rootRect.left
      let y2 = point.y - rootRect.top

      // snap to the same anchor the final line will use
      if (point.dropzone) {
        const target = point.dropzone.getBoundingClientRect()
        x2 = target.left - rootRect.left
        y2 = (target.top - rootRect.top) + target.height / 2
      }

      line.setAttribute('x1', (source.right - rootRect.left) + 10)
      line.setAttribute('y1', (source.top - rootRect.top) + source.height / 2)
      line.setAttribute('x2', x2)
      line.setAttribute('y2', y2)
      svg.classList.add('connect-preview-visible')
    })
  }

  instance.hidePreview = () => {
    cancelAnimationFrame(instance.previewFrame)
    instance.previewFrame = null
    instance.previewPoint = null
    instance.previewSvg?.classList.remove('connect-preview-visible')
  }

  // returns the dropzone under the given viewport coordinates, if any;
  // we need this because during a pointer-drag the events are captured
  // by the source element and never target the dropzone directly
  instance.dropzoneAt = (x, y) => {
    const element = document.elementFromPoint(x, y)
    const dropzone = element?.closest?.('.connect-dropzone')
    return dropzone && instance.root?.contains(dropzone)
      ? dropzone
      : null
  }

  instance.addConnection = (from, to) => {
    instance.clearSelection()
    if (from === null || from === undefined || to === null || to === undefined) {
      return
    }

    const connections = instance.state.get('connections') ?? []
    const existing = connections.find(c => c.from == from && c.to == to)
    if (existing) { return }

    const source = instance.findEndpoint('.connect-source', from)
    const target = instance.findEndpoint('.connect-dropzone', to)
    if (!source || !target) { return }

    const line = instance.createLine({
      from,
      to,
      source: source.getBoundingClientRect(),
      target: target.getBoundingClientRect(),
      color: `var(--bs-${instance.data.color})`
    })
    connections.push(line)
    instance.state.set({ connections })

    instance.submitResponse({
      responses: instance.getResponse(),
      data: instance.data
    })
  }

  // autorun to initialize connections from response
  instance.autorun(function () {
    const data = Template.currentData()
    const { value, color, readOnly, scores, contentId } = data
    if (scores) {
      const connections = instance.state.get('connections') ?? []
      const explanations = getExplanations({ value, scores })

      // step 1 - check status of made connections
      connections.forEach((connection) => {
        if (connection.validated) { return }
        const { from, to } = connection
        const valid = scores.some(({ itemId, correctResponse }) => {
          if (itemId === contentId && typeof correctResponse[0] === 'object') {
            return correctResponse.some(({ left, right }) => left == from && right == to)
          }
        })
        connection.validated = true
        connection.color = valid ? `var(--bs-success)` : 'var(--bs-danger)'
      })

      // step 2 - add potentially missed connections

      scores.forEach(({ itemId, correctResponse }) => {
        // scoring entries may contain only a single pair each,
        // so we only skip entries that have no pairs at all
        if (itemId !== contentId || !correctResponse?.length) { return }
        const evaluate = (left, right) => {
          const hasConnection = connections.find(c => c.from == left && c.to == right)

          // if it does not have a connection, then we get the elements by their index
          // and calculate the line coordinates
          if (!hasConnection) {
            const source = instance.findEndpoint('.connect-source', left)
            const target = instance.findEndpoint('.connect-dropzone', right)

            if (source && target) {
              const line = instance.createLine({
                from: left,
                to: right,
                source: source.getBoundingClientRect(),
                target: target.getBoundingClientRect(),
                color: `var(--bs-secondary)`
              })
              line.validated = true
              line.isSolution = true
              connections.push(line)
            }
          }
        }
        if (typeof correctResponse[0] === 'object') {
          correctResponse.forEach(({ left, right }) => {
            evaluate(left, right)
          })
        }
        else {
          console.warn('Unexpected correctResponse format', correctResponse)
        }
      })

      instance.state.set({ connections, explanations })
    } else {
      instance.state.set({ explanations: null })
    }
    instance.state.set({ color, readOnly })

    // drop any pending selection once the item becomes read-only
    if (readOnly) {
      instance.drag = null
      instance.clearSelection()
    }
  })
})

Template.connectItemRenderer.onRendered(function () {
  const instance = this
  instance.root = instance.find('.connect-root')
  instance.previewSvg = instance.find('.connect-preview')
  instance.previewLine = instance.find('.connect-preview-line')

  instance.scheduleLineUpdate = () => {
    cancelAnimationFrame(instance.resizeFrame)
    instance.resizeFrame = requestAnimationFrame(() => instance.updateLinePositions())
  }

  if (window.ResizeObserver) {
    instance.resizeObserver = new window.ResizeObserver(instance.scheduleLineUpdate)
    instance.resizeObserver.observe(instance.root)
    instance.root.querySelectorAll('.connect-source, .connect-dropzone')
      .forEach(element => instance.resizeObserver.observe(element))
  }
  window.addEventListener('resize', instance.scheduleLineUpdate)

  instance.autorun(() => {
    const data = Template.currentData()

    // if we have any values cached we need to restore them here, because
    // the choices need to be drawn first, in order to access them
    if (typeof data.onLoad === 'function') {
      const cachedData = data.onLoad(data) ?? {}

      if (cachedData) {
        const connections = Tracker.nonreactive(() => instance.state.get('connections') ?? [])
        const { responses = [] } = cachedData
        responses.forEach(response => {
          const [from, to] = response.split(',')
          const source = instance.findEndpoint('.connect-source', from)
          const target = instance.findEndpoint('.connect-dropzone', to)

          if (source && target) {
            const line = instance.createLine({
              from,
              to,
              source: source.getBoundingClientRect(),
              target: target.getBoundingClientRect(),
              color: `var(--bs-${data.color})`
            })
            connections.push(line)
          }
          instance.state.set({ connections })
        })
      }
    }
  })
})

Template.connectItemRenderer.onDestroyed(function () {
  const instance = this
  window.removeEventListener('resize', instance.scheduleLineUpdate)
  instance.resizeObserver?.disconnect()
  cancelAnimationFrame(instance.resizeFrame)
  cancelAnimationFrame(instance.previewFrame)
  instance.drag = null
  instance.submitResponse({
    responses: instance.getResponse(),
    data: instance.data
  })
  instance.state.clear()
})

Template.connectItemRenderer.helpers({
  hover (side, index) {
    const data = Template.getState('hover') ?? {}
    return data.side === side && data.index == index
  },
  isSelected (index) {
    const selected = Template.getState('selected')
    return selected !== null && selected !== undefined && selected == index
  },
  color () {
    return Template.currentData().color
  },
  dragging () {
    return Template.getState('dragging')
  },
  dragOver (index) {
    const data = Template.getState('dragOver') ?? {}
    return data.index == index
  },
  connections () {
    return Template.getState('connections')
  },
  explanations () {
    return Template.instance().state.get('explanations')
  }
})

// minimum distance in px before a pointer gesture counts as drag
// instead of a tap, so small finger jitter still selects the source
const DRAG_THRESHOLD = 6

// jQuery wraps the native event, so we read pointer data from the original
const nativeEvent = event => event.originalEvent ?? event

/*
 * We use Pointer Events instead of the HTML5 Drag and Drop API, because the
 * latter does not work with touch on iOS Safari (and is unreliable on other
 * mobile browsers). Pointer Events cover mouse, touch and pen with one code
 * path. Users can either drag a source onto a dropzone or tap a source and
 * then tap a dropzone.
 */
Template.connectItemRenderer.events({
  'pointerenter .connect-draggable' (event, templateInstance) {
    // touch has no real hover and would leave a sticky highlight behind
    if (nativeEvent(event).pointerType === 'touch') { return }
    const side = dataTarget(event, 'side')
    const index = dataTarget(event, 'index')
    templateInstance.state.set('hover', { side, index })
  },
  'pointerleave .connect-draggable' (event, templateInstance) {
    templateInstance.state.set('hover', null)
  },
  'dragstart .connect-container' (event) {
    // prevent native drag of images/text, which would cancel the pointer
    event.preventDefault()
  },
  'pointerdown .connect-draggable' (event, templateInstance) {
    const e = nativeEvent(event)
    if (templateInstance.state.get('readOnly')) { return }
    if (e.pointerType === 'mouse' && e.button !== 0) { return }

    event.preventDefault()
    const element = event.currentTarget
    const index = element.dataset.index
    element.setPointerCapture?.(e.pointerId)

    templateInstance.drag = {
      pointerId: e.pointerId,
      element,
      index,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
      wasSelected: templateInstance.state.get('selected') == index
    }
    templateInstance.state.set({ selected: index, dragging: true, dragOver: null })
  },
  'pointermove .connect-draggable' (event, templateInstance) {
    const e = nativeEvent(event)
    const drag = templateInstance.drag
    if (!drag || drag.pointerId !== e.pointerId) { return }

    if (!drag.moved) {
      const distance = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY)
      if (distance < DRAG_THRESHOLD) { return }
      drag.moved = true
    }

    const dropzone = templateInstance.dropzoneAt(e.clientX, e.clientY)
    templateInstance.updatePreview(e.clientX, e.clientY, dropzone)

    const index = dropzone?.dataset.index
    const current = templateInstance.state.get('dragOver')
    if (current?.index !== index) {
      templateInstance.state.set('dragOver', index === undefined ? null : { index })
    }
  },
  'pointerup .connect-draggable' (event, templateInstance) {
    const e = nativeEvent(event)
    const drag = templateInstance.drag
    if (!drag || drag.pointerId !== e.pointerId) { return }
    templateInstance.drag = null
    event.currentTarget.releasePointerCapture?.(e.pointerId)

    const dropzone = templateInstance.dropzoneAt(e.clientX, e.clientY)
    if (dropzone) {
      return templateInstance.addConnection(drag.index, dropzone.dataset.index)
    }

    // a plain tap keeps the source selected (tap-tap mode),
    // unless it was already selected, then it toggles off
    if (!drag.moved && !drag.wasSelected) {
      templateInstance.state.set('dragOver', null)
      return
    }

    templateInstance.clearSelection()
  },
  'pointercancel .connect-draggable' (event, templateInstance) {
    templateInstance.drag = null
    templateInstance.clearSelection()
  },
  'click .connect-dropzone' (event, templateInstance) {
    // second step of tap-tap mode
    if (templateInstance.state.get('readOnly')) { return }
    const selected = templateInstance.state.get('selected')
    if (selected === null || selected === undefined) { return }

    event.preventDefault()
    templateInstance.addConnection(selected, dataTarget(event, 'index'))
  },
  'click .connect-remove-btn' (event, templateInstance) {
    event.preventDefault()
    const from = dataTarget(event, 'from')
    const to = dataTarget(event, 'to')
    const connections = templateInstance.state.get('connections') ?? []
    const newConnections = connections.filter(c => !(c.from == from && c.to == to))
    templateInstance.state.set('connections', newConnections)
    templateInstance.submitResponse({
      responses: templateInstance.getResponse(),
      data: templateInstance.data
    })
  }
})
