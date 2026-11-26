import { Meteor } from 'meteor/meteor'
import './renderers/items/utils/submitResponses.tests'
import './renderers/items/cloze/tests/ClozeItemTokenizer.tests'

if (Meteor.isClient) {
  require('./tests/appStubs.tests')
  require('./renderers/items/cloze/tests/clozeItemRenderer.tests')
  require('./renderers/items/choice/tests/choiceItemRenderer.tests')
  require('./renderers/page/tests/taskPageRenderer.tests')
}
