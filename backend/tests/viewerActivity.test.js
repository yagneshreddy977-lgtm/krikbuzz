import assert from 'node:assert/strict'
import test from 'node:test'
import { createViewerActivity } from '../services/cricket/viewerActivity.js'

test('a visitor or a connected viewer keeps simulation active', () => {
  let time = 0
  const activity = createViewerActivity({ now: () => time })
  assert.equal(activity.isActive(), false)
  activity.noteVisit()
  time = 29_999
  assert.equal(activity.isActive(), true)
  time = 30_000
  assert.equal(activity.isActive(), false)

  const closeFirst = activity.connect()
  const closeSecond = activity.connect()
  time = 60_000
  closeFirst()
  assert.equal(activity.isActive(), true)
  closeSecond()
  assert.equal(activity.isActive(), false)
})
