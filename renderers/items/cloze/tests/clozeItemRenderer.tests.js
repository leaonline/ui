/* eslint-env mocha */
import { expect } from 'chai'
import { renderTemplate, withRenderedTemplate } from '../../../../tests/blazeHelpers.tests'
import '../clozeItemRenderer'

const template = 'clozeItemRenderer'
const contentId = 'item01'
const longWord = 'Donaudampfschifffahrtsgesellschaftskapitänsmützenabzeichen'

const createData = ({ text, scores } = {}) => ({
  contentId,
  color: 'primary',
  onInput: () => {},
  readOnly: !!scores,
  scores,
  value: { text }
})

const blankText = `Ich sehe das {{blanks$[${longWord}]$}} dort.`
const selectText = 'Ich sehe den {{select$[Hund|Gartenzaunpfahl]$}} dort.'
const wrongBlank = { itemId: contentId, target: 0, score: false }

describe('clozeItemRenderer', function () {
  let rendered

  afterEach(function () {
    rendered?.cleanup()
    rendered = null
  })

  it('renders text without any item', function (done) {
    const data = {
      value: { text: 'Hello, world!' },
      color: 'primary'
    }

    withRenderedTemplate(template, data, root => {
      expect(root.querySelectorAll('.cloze-input-group').length).to.equal(0)
      expect(root.querySelectorAll('.cloze-token').length).to.equal(1)
      expect(root.querySelector('.cloze-token').textContent).to.equal('Hello, world!')
      done()
    })
  })

  describe('suggested correct response', function () {
    it('keeps an input group on one line before scoring', function () {
      rendered = renderTemplate(template, createData({ text: blankText }))
      const group = rendered.el.querySelector('.cloze-input-group')

      expect(group.classList.contains('text-nowrap')).to.equal(true)
      expect(group.classList.contains('text-wrap')).to.equal(false)
      expect(rendered.el.querySelector('.item-border-expected')).to.equal(null)
    })

    it('lets a scored input group wrap, so the suggestion can move to the next line', function () {
      rendered = renderTemplate(template, createData({ text: blankText, scores: [wrongBlank] }))
      const group = rendered.el.querySelector('.cloze-input-group')

      expect(group.classList.contains('text-wrap')).to.equal(true)
      expect(group.classList.contains('text-nowrap')).to.equal(false)
    })

    it('renders the suggestion of a wrong blank so it wraps within its container', function () {
      rendered = renderTemplate(template, createData({ text: blankText, scores: [wrongBlank] }))
      const suggestion = rendered.el.querySelector('.item-border-expected')

      expect(suggestion.textContent.trim()).to.equal(longWord)
      for (const cls of ['d-inline-block', 'mw-100', 'text-wrap', 'text-break']) {
        expect(suggestion.classList.contains(cls), cls).to.equal(true)
      }
    })

    it('renders the suggestion of a wrong select so it wraps within its container', function () {
      const wrongSelect = { ...wrongBlank, correctResponse: 1 }
      rendered = renderTemplate(template, createData({ text: selectText, scores: [wrongSelect] }))
      const suggestion = rendered.el.querySelector('.item-border-expected')

      expect(suggestion.textContent.trim()).to.equal('Gartenzaunpfahl')
      for (const cls of ['d-inline-block', 'mw-100', 'text-wrap', 'text-break']) {
        expect(suggestion.classList.contains(cls), cls).to.equal(true)
      }
    })

    it('renders no suggestion for a correct blank', function () {
      const correctBlank = { ...wrongBlank, score: true }
      rendered = renderTemplate(template, createData({ text: blankText, scores: [correctBlank] }))

      expect(rendered.el.querySelector('.item-border-expected')).to.equal(null)
    })
  })
})
