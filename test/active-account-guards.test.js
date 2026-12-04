import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const guardedHandlers = [
  ['api/admin/users.js', 'actor.id'],
  ['api/admin/projects.js', 'actor.id'],
  ['api/crm/lead-decision.js', 'authData.user.id'],
  ['api/crm/reply.js', 'authData.user.id'],
  ['api/invitations.js', 'actor.id'],
  ['api-handlers/quote.js', 'auth.user.id'],
  ['api-handlers/crm/quote-decision.js', 'authData.user.id'],
  ['api-handlers/crm/quote-payment.js', 'auth.user.id'],
  ['api-handlers/discovery/forms.js', 'actor.id'],
  ['api-handlers/discovery/review.js', 'auth.user.id'],
  ['api/github/sync-deliverables.js', 'auth.user.id'],
]

for (const [path, actorId] of guardedHandlers) {
  test(`${path} rejects privileged actions from inactive accounts`, () => {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
    assert.match(source, /select\(['"]is_active['"]\)/)
    assert.ok(source.includes(`eq('id', ${actorId})`) || source.includes(`eq('id',${actorId})`))
    assert.match(source, /is_active\s*!==\s*true/)
  })
}
