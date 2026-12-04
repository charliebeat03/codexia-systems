import { createClient } from '@supabase/supabase-js'

const clean = (value, max = 500) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max)
const statusMap = {
  sent: 'sent_to_recipient_server',
  delivered: 'delivered',
  bounce: 'bounced',
  blocked: 'blocked',
  spam: 'spam',
  deferred: 'deferred',
}

function getAdminClient() {
  const url = clean(process.env.SUPABASE_URL, 300).replace(/\/$/, '')
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost') return null
    return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } })
  } catch { return null }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Method not allowed' }) }
  const expected = clean(process.env.MAILJET_EVENT_TOKEN, 200)
  const supplied = clean(req.query?.token || req.headers['x-mailjet-token'], 200)
  if (!expected || supplied.length !== expected.length || !supplied || supplied !== expected) {
    return res.status(401).json({ error: 'Unauthorized' })
  }
  const admin = getAdminClient()
  if (!admin) return res.status(503).json({ error: 'Webhook storage unavailable' })
  let events
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body
    events = Array.isArray(body) ? body : [body]
  } catch { return res.status(400).json({ error: 'Invalid JSON' }) }
  if (!events.length || events.length > 100 || events.some(event => !event || typeof event !== 'object' || Array.isArray(event))) {
    return res.status(400).json({ error: 'Invalid event batch' })
  }

  let processed = 0
  for (const event of events) {
    const eventType = clean(event.event, 30).toLowerCase()
    const status = statusMap[eventType]
    if (!status) continue
    const customId = clean(event.CustomID || event.custom_id, 120)
    const messageGuid = clean(event.Message_GUID || event.MessageUUID, 100)
    const messageId = clean(event.MessageID || event.mj_message_id, 80)
    const eventAt = Number(event.time)
    const detail = clean(event.error || event.smtp_reply || event.error_related_to || '', 500) || null
    const updateFor = prefix => ({
      [prefix + '_email_delivery_status']: status,
      [prefix + '_email_event_at']: Number.isFinite(eventAt) && eventAt > 0 ? new Date(eventAt * 1000).toISOString() : new Date().toISOString(),
      [prefix + '_email_delivery_detail']: detail,
    })

    let query = null
    const acceptance = customId.match(/^lead-acceptance:([0-9a-f-]{36})$/i)
    const reversal = customId.match(/^lead-reversal:([0-9a-f-]{36})$/i)
    const invitationMatch = customId.match(/^account-invitation:([0-9a-f-]{36})$/i)
    const discoveryFormMatch = customId.match(/^discovery-form:([0-9a-f-]{36})$/i)
    const quoteMatch = customId.match(/^quote:([0-9a-f-]{36}):v(\\d+)$/i)
    const legacyLeadId = customId.match(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)

    if (invitationMatch) {
      const result = await admin.from('account_invitations').update({ email_status: status, email_event_at: Number.isFinite(eventAt) && eventAt > 0 ? new Date(eventAt * 1000).toISOString() : new Date().toISOString(), email_detail: detail }).eq('id', invitationMatch[1])
      if (result.error) { console.error('[mailjet-events] Invitation event persistence failed:', result.error.code || 'unknown'); return res.status(500).json({ error: 'Could not persist event' }) }
      processed += 1; continue
    }
    if (quoteMatch) {
      const result = await admin.from('crm_quotes').update({
        email_status: status,
        email_event_at: Number.isFinite(eventAt) && eventAt > 0 ? new Date(eventAt * 1000).toISOString() : new Date().toISOString(),
        email_detail: detail,
      }).eq('id', quoteMatch[1]).eq('current_version', Number(quoteMatch[2])).eq('email_custom_id', customId)
      if (result.error) { console.error('[mailjet-events] Quote event persistence failed:', result.error.code || 'unknown'); return res.status(500).json({ error: 'Could not persist event' }) }
      processed += 1; continue
    }
    if (discoveryFormMatch) {
      const result = await admin.from('discovery_form_links').update({
        email_status: status,
        email_event_at: Number.isFinite(eventAt) && eventAt > 0 ? new Date(eventAt * 1000).toISOString() : new Date().toISOString(),
        email_detail: detail,
      }).eq('id', discoveryFormMatch[1])
      if (result.error) { console.error('[mailjet-events] Discovery form event persistence failed:', result.error.code || 'unknown'); return res.status(500).json({ error: 'Could not persist event' }) }
      processed += 1; continue
    }
    if (acceptance) query = admin.from('leads').update(updateFor('acceptance')).eq('id', acceptance[1])
    else if (reversal) query = admin.from('leads').update(updateFor('reversal')).eq('id', reversal[1])
    else if (legacyLeadId) query = admin.from('leads').update(updateFor('rejection')).eq('id', legacyLeadId[0])
    else if (messageGuid || messageId) {
      const candidates = [
        ['rejection','rejection_email_message_uuid','rejection_email_message_id'],
        ['acceptance','acceptance_email_message_uuid','acceptance_email_message_id'],
        ['reversal','reversal_email_message_uuid','reversal_email_message_id'],
      ]
      for (const [prefix,guidColumn,idColumn] of candidates) {
        if (messageGuid) {
          const result = await admin.from('leads').update(updateFor(prefix)).eq(guidColumn,messageGuid)
          if (result.error) { console.error('[mailjet-events] Could not persist event:', result.error.code || 'unknown'); return res.status(500).json({ error: 'Could not persist event' }) }
        }
        if (messageId) {
          const result = await admin.from('leads').update(updateFor(prefix)).eq(idColumn,messageId)
          if (result.error) { console.error('[mailjet-events] Could not persist event:', result.error.code || 'unknown'); return res.status(500).json({ error: 'Could not persist event' }) }
        }
      }
      processed += 1
      continue
    } else continue

    const { error } = await query
    if (error) {
      console.error('[mailjet-events] Could not persist event:', error.code || 'unknown')
      return res.status(500).json({ error: 'Could not persist event' })
    }
    processed += 1
  }
  return res.status(200).json({ ok: true, received: events.length, processed })
}
