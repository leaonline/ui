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

describe('taskPageRenderer', function () {
  let rendered
  let scrollTo
  let spacers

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
  })

  afterEach(function () {
    sinon.restore()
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
})
