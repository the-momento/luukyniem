import test from 'node:test'
import assert from 'node:assert/strict'
import { isGmailSecuritySatisfied, validateAccountInput } from './auth.js'

test('validateAccountInput enforces username, password, and optional gmail format', () => {
  assert.ok(validateAccountInput({ mode: 'register', displayName: '', username: 'minh', password: 'secret', gmail: '' }))
  assert.ok(validateAccountInput({ mode: 'register', displayName: 'Minh', username: 'ab', password: 'secret', gmail: '' }))
  assert.ok(validateAccountInput({ mode: 'register', displayName: 'Minh', username: 'minh26', password: '123', gmail: '' }))
  assert.ok(
    validateAccountInput({
      mode: 'register',
      displayName: 'Minh',
      username: 'minh26',
      password: 'password123',
      gmail: 'minh@yahoo.com',
    }),
  )
  assert.equal(
    validateAccountInput({
      mode: 'register',
      displayName: 'Minh',
      username: 'minh26',
      password: 'password123',
      gmail: 'minh@gmail.com',
    }),
    '',
  )
})

test('isGmailSecuritySatisfied requires verified gmail address', () => {
  assert.equal(isGmailSecuritySatisfied(null), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: '', gmailVerified: false }), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: 'user@gmail.com', gmailVerified: false }), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: 'user@outlook.com', gmailVerified: true }), false)
  assert.equal(isGmailSecuritySatisfied({ linkedGmail: 'user@gmail.com', gmailVerified: true }), true)
})
