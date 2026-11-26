import { Blaze } from 'meteor/blaze'
import { Template } from 'meteor/templating'
import { Tracker } from 'meteor/tracker'

const withDiv = function withDiv(callback) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  try {
    callback(el)
  } finally {
    document.body.removeChild(el)
  }
}

export const withRenderedTemplate = function withRenderedTemplate(
  template,
  data,
  callback,
) {
  withDiv((el) => {
    const ourTemplate =
      typeof template === 'string' ? Template[template] : template
    Blaze.renderWithData(ourTemplate, data, el)
    Tracker.flush()
    callback(el)
  })
}

/**
 * Renders a template into a detached-from-test container in the document body.
 * Unlike withRenderedTemplate, the view stays alive until cleanup() is called,
 * so tests can interact with it (clicks, reactive updates) across flushes.
 * @param template {string|Template}
 * @param data {object|function} data context, a function makes it reactive
 * @return {{el: HTMLElement, view: Blaze.View, cleanup: function}}
 */
export const renderTemplate = function renderTemplate(template, data) {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const ourTemplate =
    typeof template === 'string' ? Template[template] : template
  const view = Blaze.renderWithData(ourTemplate, data, el)
  Tracker.flush()

  const cleanup = () => {
    Blaze.remove(view)
    document.body.removeChild(el)
  }

  return { el, view, cleanup }
}
