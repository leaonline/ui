/* eslint-env mocha */
import { expect } from 'chai'
import { renderTemplate } from '../../../../tests/blazeHelpers.tests'
import '../choiceItemRenderer'

const template = 'choiceItemRenderer'
const contentId = 'item01'

const createData = ({ selected, scores, readOnly = false } = {}) => ({
  contentId,
  color: 'primary',
  readOnly,
  scores,
  onInput: () => {},
  onLoad: typeof selected === 'number'
    ? () => ({ responses: [String(selected)] })
    : undefined,
  value: {
    flavor: 1, // single choice
    choices: [{ text: 'Apfel' }, { text: 'Birne' }, { text: 'Kirsche' }]
  }
})

const getEntries = root => [...root.querySelectorAll('div[data-index]')]
const has = (el, ...classes) => classes.every(cls => el.classList.contains(cls))

describe('choiceItemRenderer', function () {
  let rendered

  afterEach(function () {
    rendered?.cleanup()
    rendered = null
  })

  describe('borders', function () {
    it('renders every choice with a 2px border', function () {
      rendered = renderTemplate(template, createData())
      const entries = getEntries(rendered.el)

      expect(entries.length).to.equal(3)
      entries.forEach(entry => {
        expect(has(entry, 'border', 'border-2')).to.equal(true)
      })
    })

    it('renders selectable, unselected choices with a darker neutral border', function () {
      rendered = renderTemplate(template, createData())

      getEntries(rendered.el).forEach(entry => {
        expect(has(entry, 'border-dark', 'border-opacity-25')).to.equal(true)
        expect(has(entry, 'border-light')).to.equal(false)
      })
    })

    it('renders a selected choice without the neutral border', function () {
      rendered = renderTemplate(template, createData({ selected: 1 }))
      const [first, second, third] = getEntries(rendered.el)

      expect(has(second, 'border-secondary')).to.equal(true)
      expect(has(second, 'border-dark')).to.equal(false)
      expect(has(second, 'border-opacity-25')).to.equal(false)
      expect(has(first, 'border-dark', 'border-opacity-25')).to.equal(true)
      expect(has(third, 'border-dark', 'border-opacity-25')).to.equal(true)
    })

    it('keeps the light border on unselected choices after scoring', function () {
      const scores = [{ itemId: contentId, correctResponse: [0], score: false }]
      rendered = renderTemplate(template, createData({ selected: 1, scores, readOnly: true }))
      const [expected, wrong, other] = getEntries(rendered.el)

      expect(has(expected, 'border-2', 'border-secondary', 'item-border-expected')).to.equal(true)
      expect(has(wrong, 'border-2', 'border-danger')).to.equal(true)
      expect(has(other, 'border-2', 'border-light')).to.equal(true)
      ;[expected, wrong, other].forEach(entry => {
        expect(has(entry, 'border-opacity-25')).to.equal(false)
      })
    })

    it('keeps the light border on unselected choices when read-only', function () {
      rendered = renderTemplate(template, createData({ readOnly: true }))

      getEntries(rendered.el).forEach(entry => {
        expect(has(entry, 'border-light')).to.equal(true)
        expect(has(entry, 'border-opacity-25')).to.equal(false)
      })
    })
  })
})
