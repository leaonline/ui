import { Meteor } from 'meteor/meteor'
import { Template } from 'meteor/templating'
import { Blaze } from 'meteor/blaze'

// The renderers rely on a few things the consuming apps provide
// (loading template, i18n helper, accounts). These are minimal stand-ins,
// only registered when the real thing is absent.

if (!Template.loading) {
  Template.loading = new Template('Template.loading', () => null)
}

if (!Blaze._getGlobalHelper('i18n')) {
  Template.registerHelper('i18n', key => key)
}

if (typeof Meteor.userId !== 'function') {
  Meteor.userId = () => null
}
