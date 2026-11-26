import { Template } from 'meteor/templating'
import { Meteor } from 'meteor/meteor'
import { Tracker } from 'meteor/tracker'
import '../factory/TaskRendererFactory'
import '../../components/actionButton/actionButton'
import './taskPageRenderer.html'

Template.taskPageRenderer.onCreated(function () {
  const instance = this

  const parseData = data => {
    const unitDoc = data.doc
    const color = data.color || 'secondary'
    let currentPageCount = data.currentPageCount || 0
    if (currentPageCount >= unitDoc.pages?.length) {
      currentPageCount = 0
    }
    const showScoring = data.isLearning && !data.isStory && !!data.onEvaluate
    const showCorrectResponse = data.isLearning && !data.isStory  && !!data.onEvaluate

    instance.state.set({
      isPreview: data.isPreview,
      isStory: data.isStory,
      sessionId: data.sessionId,
      showScoring,
      showCorrectResponse,
      scoring: null,
      feedback: null,
      wasScored: false,
      unitDoc
    })

    if (unitDoc.pages) {
      const currentPage = unitDoc.pages[currentPageCount]
      const userId = Meteor.userId()
      const hasItems = currentPage?.content?.some(entry => entry.type === 'item')

      currentPage.content = currentPage.content.map(entry => {
        //entry.unitDoc = unitDoc
        entry.unitId = unitDoc._id
        entry.page = currentPageCount
        entry.sessionId = data.sessionId
        entry.userId = userId
        entry.color = color
        return entry
      })

      instance.state.set({
        hasItems,
        currentPage,
        currentPageCount,
        maxPages: unitDoc.pages.length,
        hasNext: unitDoc.pages.length > currentPageCount + 1,
      })

    }

    instance.state.set('color', color)

    /**
     * determine whether to show the "forward" button
     * @return {boolean}
     */
    instance.showNext = () => {
      const hasNext = instance.state.get('hasNext')
      if (!hasNext) return false

      const hasItems = instance.state.get('hasItems')
      if (!hasItems) return true

      const showScoring = instance.state.get('showScoring')
      const showCorrectResponse = instance.state.get('showCorrectResponse')
      const wasScored = instance.state.get('wasScored')

      return wasScored || (!showScoring && !showCorrectResponse)
    }

    /**
     * determine whether to show the "check for feedback" button
     * @return {boolean}
     */
    instance.showFeedback = () => {
      const hasItems = instance.state.get('hasItems')
      if (!hasItems) return false

      const showScoring = instance.state.get('showScoring')
      const showCorrectResponse = instance.state.get('showCorrectResponse')
      const wasScored = instance.state.get('wasScored')
      return (showScoring || showCorrectResponse) && !wasScored
    }
  }

  instance.autorun(() => {
    const data = Template.currentData()
    parseData(data)
  })

  parseData(instance.data)

  /**
   * Locks the current height of the page, so the document does not shrink
   * while the next page loads. Otherwise the browser clamps the scroll
   * position and the view jumps up.
   * @return {number} id of this page change
   */
  instance.lockPageHeight = () => {
    instance.pageChangeId = (instance.pageChangeId || 0) + 1
    const lock = instance.find('.lea-unit-page-lock')
    if (lock) {
      lock.style.minHeight = `${lock.offsetHeight}px`
    }
    return instance.pageChangeId
  }

  /**
   * Runs once the new page has been rendered. Content of the new page
   * (items, images) often arrives a few frames later, so we wait until its
   * height settles, scroll smoothly while the height is still locked and only
   * release the lock when scrolling is done. The scroll target never exceeds
   * what the document can scroll after the release, so releasing never jumps.
   */
  instance.completePageChange = () => {
    const pageChangeId = instance.pageChangeId
    const isCurrent = () => !instance.view.isDestroyed && pageChangeId === instance.pageChangeId

    Tracker.afterFlush(() => {
      if (!isCurrent()) return

      // query after the flush, parts may have been re-rendered
      const lock = instance.find('.lea-unit-page-lock')
      const container = instance.find('.lea-unit-current-content-container')
      if (!lock || !container) return

      const release = () => {
        if (pageChangeId === instance.pageChangeId) {
          lock.style.minHeight = ''
        }
      }

      whenHeightSettled(lock, () => {
        if (!isCurrent()) return
        scrollToPageCounter({ lock, container, release })
      })
    })
  }
})

// how long the new page's height must stay unchanged to count as rendered
const SETTLE_MS = 100
// stop waiting for content after this, e.g. on slow images
const SETTLE_MAX_MS = 1500
// release the height lock, in case the browser never fires scrollend
const SCROLL_END_FALLBACK_MS = 1000

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

// height of the lock's content regardless of its min-height; the card is its
// only child and carries no margins (they are on the lock), so this is exact
const getContentHeight = lock =>
  lock.querySelector('.lea-unit-current-content-container').offsetHeight

const whenHeightSettled = (lock, callback) => {
  const start = performance.now()
  let lastHeight = getContentHeight(lock)
  let lastChange = start

  const check = now => {
    const height = getContentHeight(lock)
    if (height !== lastHeight) {
      lastHeight = height
      lastChange = now
    }

    if (now - lastChange >= SETTLE_MS || now - start >= SETTLE_MAX_MS) {
      return callback()
    }

    requestAnimationFrame(check)
  }

  requestAnimationFrame(check)
}

const scrollToPageCounter = ({ lock, container, release }) => {
  // the document shrinks by this amount once the lock is released
  const shrinkBy = Math.max(0, lock.offsetHeight - getContentHeight(lock))
  const docHeight = document.documentElement.scrollHeight - shrinkBy
  const maxScroll = Math.max(0, docHeight - window.innerHeight)
  const containerTop = container.getBoundingClientRect().top + window.scrollY
  const top = Math.round(Math.min(containerTop, maxScroll))

  if (Math.abs(top - window.scrollY) < 1) {
    return release()
  }

  let released = false
  const releaseOnce = () => {
    if (released) return
    released = true
    window.removeEventListener('scrollend', releaseOnce)
    release()
  }

  window.addEventListener('scrollend', releaseOnce)
  setTimeout(releaseOnce, SCROLL_END_FALLBACK_MS)
  window.scrollTo({ top, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
}

Template.taskPageRenderer.helpers({
  loadComplete () {
    const instance = Template.instance()
    return instance.state.get('unitDoc')
  },
  unitDoc () {
    return Template.getState('unitDoc')
  },
  currentType () {
    return Template.getState('color')
  },
  dimension () {
    return Template.getState('dimension')
  },
  currentPage () {
    return Template.getState('currentPage')
  },
  hasPages () {
    const unitDoc = Template.getState('unitDoc')
    return unitDoc?.pages?.length > 0
  },
  currentStimuli (unitDoc) {
    if (!unitDoc) return

    return unitDoc.story || unitDoc.stimuli
  },
  currentInstructions (unitDoc) {
    const instance = Template.instance()
    const currentPage = instance.state.get('currentPage')
    if (currentPage && currentPage?.instructions) {
      return currentPage.instructions
    }

    return unitDoc.instructions
  },
  currentPageCount () {
    return Template.getState('currentPageCount') + 1
  },
  maxPages () {
    return Template.getState('maxPages')
  },
  showNext () {
    return Template.instance().showNext()
  },
  showScoring () {
    return Template.getState('showScoring')
  },
  showCorrectResponse () {
    return Template.getState('showCorrectResponse')
  },
  showFeedback () {
    return Template.instance().showFeedback()
  },
  waitForSubmit () {
    return Template.getState('waitForSubmit')
  },
  hasPrev () {
    return Template.getState('isPreview') && Template.getState('currentPageCount') > 0
  },
  itemData (content) {
    const instance = Template.instance()
    const { onInput, onLoad, onEvaluate } = instance.data
    return Object.assign({}, content, {
      onInput,
      onLoad,
      onEvaluate,
      scores: instance.state.get('scoring'),
      readOnly: instance.state.get('wasScored')
    })
  },
  showFinishButton () {
    const instance = Template.instance()
    return !instance.state.get('hasNext') && !instance.state.get('isStory')
  },
  updating () {
    return Template.getState('updating')
  },
  finishing () {
    return Template.getState('finishing')
  }
})

Template.taskPageRenderer.events({
  'click .lea-pagenav-button' (event, templateInstance) {
    event.preventDefault()
    const action = templateInstance.$(event.currentTarget).data('action')
    const unitDoc = templateInstance.state.get('unitDoc')
    const currentPageCount = templateInstance.state.get('currentPageCount')
    const newPage = {}

    if (action === 'next') {
      newPage.currentPageCount = currentPageCount + 1
      newPage.currentPage = unitDoc.pages[newPage.currentPageCount]
      newPage.hasNext = (newPage.currentPageCount + 1) < unitDoc.pages.length
    }

    if (action === 'back') {
      newPage.currentPageCount = currentPageCount - 1
      newPage.currentPage = unitDoc.pages[newPage.currentPageCount]
      newPage.hasNext = (newPage.currentPageCount + 1) < unitDoc.pages.length
    }

    if (!newPage.currentPage) {
      throw new Error(`Undefined page for current index ${newPage.currentPageCount}`)
    }

    templateInstance.lockPageHeight()

    if (typeof templateInstance.data.onNewPage === 'function') {
      templateInstance.state.set('waitForSubmit', true)
      templateInstance.data.onNewPage({ action, newPage }, () => {
        templateInstance.state.set(newPage)
        templateInstance.state.set('waitForSubmit', false)
        templateInstance.completePageChange()
      })
    } else {
      templateInstance.state.set(newPage)
      templateInstance.completePageChange()
    }
  },
  'click .lea-pagenav-finish-button' (event, templateInstance) {
    event.preventDefault()

    if (!templateInstance.state.get('finishing') && templateInstance.onFinish) {
      templateInstance.state.set('finishing', true)
      templateInstance.onFinish()
    }
  },
  'click .lea-evaluate-btn': async function (event, templateInstance) {
    event.preventDefault()
    if (templateInstance.data.onEvaluate) {
      const internal = templateInstance.state.all()
      const scoring = await templateInstance.data.onEvaluate(internal)
      templateInstance.state.set({ scoring })
    }

    templateInstance.state.set({ wasScored: true })
  }
})
