/* eslint-env mocha */
import { expect } from 'chai'
import sinon from 'sinon'
import { Tracker } from 'meteor/tracker'
import { renderTemplate } from '../../../tests/blazeHelpers.tests'
import '../../../components/icon/icon' // apps load it via TemplateLoader
import '../taskPageRenderer'

const template = 'taskPageRenderer'
const containerSelector = '.lea-unit-current-content-container'

const createData = (extra = {}) => ({
  color: 'primary',
  currentPageCount: 0,
  doc: {
    _id: 'unit01',
    pages: [{ content: [] }, { content: [] }, { content: [] }]
  },
  ...extra
})

const getContainer = root => root.querySelector(containerSelector)
const getCounterText = root => getContainer(root)
  .querySelector('.trapezoid').textContent.replace(/\s+/g, ' ').trim()
const getContainerTop = root => getContainer(root).getBoundingClientRect().top + window.scrollY
const getDocHeight = () => document.documentElement.scrollHeight
const hasHeightLock = root => [...root.querySelectorAll('*')]
  .some(el => el.style.minHeight !== '' || el.style.height !== '')
const clickNav = (root, action) => {
  root.querySelector(`.lea-pagenav-button[data-action="${action}"]`).click()
  Tracker.flush()
}
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const waitFor = async (condition, timeout = 1500) => {
  const start = Date.now()
  while (!condition()) {
    if (Date.now() - start > timeout) return false
    await wait(20)
  }
  return true
}
const createSpacer = height => {
  const spacer = document.createElement('div')
  spacer.style.height = `${height}px`
  return spacer
}

const realScrollTo = window.scrollTo.bind(window)
const jumpTo = top => realScrollTo({ top, behavior: 'instant' })
const getMaxScroll = () => getDocHeight() - window.innerHeight

// moves the window to the target in steps, like a slow smooth scroll
const animateScroll = duration => ({ top }) => {
  const from = window.scrollY
  const start = Date.now()
  const step = () => {
    const progress = Math.min(1, (Date.now() - start) / duration)
    jumpTo(from + (top - from) * progress)
    if (progress < 1) setTimeout(step, 16)
  }
  step()
}

// Safari before 26.2 (iOS 18) never fires scrollend
const suppressScrollEnd = () => {
  const block = event => event.stopImmediatePropagation()
  window.addEventListener('scrollend', block, true)
  return () => window.removeEventListener('scrollend', block, true)
}

// iOS changes innerHeight when the toolbar collapses or expands
const overrideInnerHeight = height => {
  let owner = window
  while (owner && !Object.hasOwn(owner, 'innerHeight')) {
    owner = Object.getPrototypeOf(owner)
  }
  const descriptor = Object.getOwnPropertyDescriptor(owner, 'innerHeight')
  Object.defineProperty(window, 'innerHeight', { value: height, configurable: true })
  return () => {
    if (owner === window) Object.defineProperty(window, 'innerHeight', descriptor)
    else Reflect.deleteProperty(window, 'innerHeight')
  }
}

describe('taskPageRenderer', function () {
  let rendered
  let scrollTo
  let spacers
  let restores

  // renders the page renderer between two spacers, so the document can
  // actually scroll; below=0 simulates a page near the end of the document
  const render = (data, { above = 2000, below = 3000 } = {}) => {
    const top = createSpacer(above)
    document.body.prepend(top)
    rendered = renderTemplate(template, data)
    // nothing else (e.g. the mocha html report) may follow the renderer
    document.body.appendChild(rendered.el)
    const bottom = createSpacer(below)
    document.body.appendChild(bottom)
    spacers = [top, bottom]
    return rendered
  }

  beforeEach(function () {
    scrollTo = sinon.stub(window, 'scrollTo')
    restores = []
  })

  afterEach(function () {
    restores.forEach(restore => { restore() })
    sinon.restore()
    jumpTo(0)
    rendered?.cleanup()
    rendered = null
    spacers?.forEach(spacer => { spacer.remove() })
    spacers = null
  })

  describe('page change scrolling', function () {
    it('does not scroll when the unit is first rendered', async function () {
      render(createData())
      await wait(400)

      expect(getCounterText(rendered.el)).to.equal('1 / 3')
      expect(scrollTo.called).to.equal(false)
    })

    it('smoothly scrolls the page counter card to the top after moving forward', async function () {
      render(createData())
      clickNav(rendered.el, 'next')

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      expect(getCounterText(rendered.el)).to.equal('2 / 3')
      expect(scrollTo.calledOnce).to.equal(true)

      const { top, behavior } = scrollTo.firstCall.args[0]
      expect(behavior).to.equal('smooth')
      expect(top).to.be.closeTo(getContainerTop(rendered.el), 1)
    })

    it('smoothly scrolls the page counter card to the top after moving back', async function () {
      render(createData({ isPreview: true, currentPageCount: 1 }))
      clickNav(rendered.el, 'back')

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      expect(getCounterText(rendered.el)).to.equal('1 / 3')

      const { top, behavior } = scrollTo.firstCall.args[0]
      expect(behavior).to.equal('smooth')
      expect(top).to.be.closeTo(getContainerTop(rendered.el), 1)
    })

    it('waits for onNewPage to complete before scrolling', async function () {
      let complete
      const onNewPage = sinon.spy((_, onComplete) => { complete = onComplete })
      render(createData({ onNewPage }))
      clickNav(rendered.el, 'next')

      expect(onNewPage.calledOnce).to.equal(true)
      expect(onNewPage.firstCall.args[0].action).to.equal('next')
      await wait(400)
      expect(scrollTo.called).to.equal(false)

      complete()
      Tracker.flush()

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      expect(getCounterText(rendered.el)).to.equal('2 / 3')
    })

    it('keeps the document from shrinking while onNewPage is pending', function () {
      let complete
      const onNewPage = (_, onComplete) => { complete = onComplete }
      render(createData({ onNewPage }))
      const docHeightBefore = getDocHeight()
      clickNav(rendered.el, 'next')

      // the page content is replaced by the loading state now
      expect(getContainer(rendered.el).querySelector('.lea-unit-current-content')).to.equal(null)
      expect(getDocHeight()).to.be.closeTo(docHeightBefore, 1)
      complete()
    })

    it('keeps the height locked until scrolling has finished', async function () {
      render(createData())
      clickNav(rendered.el, 'next')

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      expect(hasHeightLock(rendered.el)).to.equal(true)

      window.dispatchEvent(new Event('scrollend'))
      expect(hasHeightLock(rendered.el)).to.equal(false)
    })

    it('releases the height lock even if no scrollend event arrives', async function () {
      this.timeout(4000)
      render(createData())
      clickNav(rendered.el, 'next')

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      expect(await waitFor(() => !hasHeightLock(rendered.el), 2500)).to.equal(true)
    })

    it('never scrolls further than the document can scroll once the lock is released', async function () {
      let complete
      const onNewPage = (_, onComplete) => { complete = onComplete }
      render(createData({ onNewPage }), { below: 0 })
      // make the current page much taller than the next one; the content is
      // replaced while onNewPage is pending, so the filler is gone afterwards
      getContainer(rendered.el).querySelector('.lea-unit-current-content')
        .appendChild(createSpacer(1500))
      clickNav(rendered.el, 'next')
      complete()
      Tracker.flush()

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      const { top } = scrollTo.firstCall.args[0]
      window.dispatchEvent(new Event('scrollend'))

      const maxScroll = getDocHeight() - window.innerHeight
      expect(top).to.be.lessThan(getContainerTop(rendered.el))
      expect(top).to.be.closeTo(maxScroll, 1)
    })

    it('jumps without animation when the user prefers reduced motion', async function () {
      sinon.stub(window, 'matchMedia').callsFake(query => ({
        matches: query === '(prefers-reduced-motion: reduce)'
      }))
      render(createData())
      clickNav(rendered.el, 'next')

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      expect(scrollTo.firstCall.args[0].behavior).to.equal('auto')
    })
  })

  describe('browsers without scrollend (iOS Safari before 26.2)', function () {
    beforeEach(function () {
      restores.push(suppressScrollEnd())
    })

    it('keeps the height locked while a slow scroll is still moving', async function () {
      this.timeout(6000)
      scrollTo.callsFake(animateScroll(1600))
      render(createData())
      clickNav(rendered.el, 'next')

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      const { top } = scrollTo.firstCall.args[0]
      await wait(1200)
      expect(hasHeightLock(rendered.el)).to.equal(true)

      expect(await waitFor(() => !hasHeightLock(rendered.el), 2500)).to.equal(true)
      expect(window.scrollY).to.be.closeTo(top, 1)
    })

    it('releases the height lock soon after the scroll stops short of its target', async function () {
      render(createData())
      clickNav(rendered.el, 'next')

      expect(await waitFor(() => scrollTo.called)).to.equal(true)
      expect(await waitFor(() => !hasHeightLock(rendered.el), 700)).to.equal(true)
    })
  })

  describe('position correction after the lock is released', function () {
    it('does not scroll again when the scroll reached its target', async function () {
      scrollTo.callsFake(({ top }) => jumpTo(top))
      render(createData())
      clickNav(rendered.el, 'next')

      expect(await waitFor(() => !hasHeightLock(rendered.el))).to.equal(true)
      await wait(200)
      expect(scrollTo.calledOnce).to.equal(true)
    })

    it('scrolls again when the viewport height changed while scrolling', async function () {
      let complete
      const onNewPage = (_, onComplete) => { complete = onComplete }
      render(createData({ onNewPage }), { below: 0 })
      getContainer(rendered.el).querySelector('.lea-unit-current-content')
        .appendChild(createSpacer(1500))

      // the toolbar is collapsed when the scroll starts and expands meanwhile
      const restoreInnerHeight = overrideInnerHeight(window.innerHeight + 100)
      restores.push(restoreInnerHeight)
      scrollTo.callsFake(({ top }) => {
        restoreInnerHeight()
        jumpTo(top)
      })

      clickNav(rendered.el, 'next')
      complete()
      Tracker.flush()

      expect(await waitFor(() => scrollTo.calledTwice)).to.equal(true)
      expect(scrollTo.firstCall.args[0].top).to.be.closeTo(getMaxScroll() - 100, 1)
      const { top, behavior } = scrollTo.secondCall.args[0]
      expect(top).to.be.closeTo(getMaxScroll(), 1)
      expect(behavior).to.equal('smooth')
    })

    it('leaves the position alone when the user touched the page while scrolling', async function () {
      let complete
      const onNewPage = (_, onComplete) => { complete = onComplete }
      render(createData({ onNewPage }), { below: 0 })
      getContainer(rendered.el).querySelector('.lea-unit-current-content')
        .appendChild(createSpacer(1500))

      const restoreInnerHeight = overrideInnerHeight(window.innerHeight + 100)
      restores.push(restoreInnerHeight)
      scrollTo.callsFake(({ top }) => {
        restoreInnerHeight()
        window.dispatchEvent(new Event('touchstart'))
        jumpTo(top)
      })

      clickNav(rendered.el, 'next')
      complete()
      Tracker.flush()

      expect(await waitFor(() => !hasHeightLock(rendered.el))).to.equal(true)
      await wait(200)
      expect(scrollTo.calledOnce).to.equal(true)
    })
  })
})
