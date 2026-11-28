import { createClient } from '@supabase/supabase-js'

const clean = (value, max = 500) => String(value ?? '').replace(/[\\u0000-\\u001f\\u007f]/g, '').trim().slice(0, max)
const statusMap = {
  sent: 'sent_to_recipient_server',
  bounce: 'bounced',
  blocked: 'blocked',
  spam: 'spam',
  deferred: 'deferred',
}

function getAdminClient() {
  const url = clean(process.env.SUPABASE_URL, 300).replace(/\\/$/, '')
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
    const customId = clean(event.CustomID || event.custom_id, 64)
    const messageGuid = clean(event.Message_GUID || event.MessageUUID, 100)
    const messageId = clean(event.MessageID || event.mj_message_id, 80)
    const eventAt = Number(event.time)
    const update = {
      rejection_email_delivery_status: status,
      rejection_email_event_at: Number.isFinite(eventAt) && eventAt > 0 ? new Date(eventAt * 1000).toISOString() : new Date().toISOString(),
      rejection_email_delivery_detail: clean(event.error || event.smtp_reply || event.error_related_to || '', 500) || null,
    }
    let query = admin.from('leads').update(update)
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(customId)) {
      query = query.eq('id', customId)
    } else if (messageGuid) {
      query = query.eq('rejection_email_message_uuid', messageGuid)
    } else if (messageId) {
      query = query.eq('rejection_email_message_id', messageId)
    } else {
      continue
    }
    const { error } = await query
    if (error) {
      console.error('[mailjet-events] Could not persist event:', error.code || 'unknown')
      return res.status(500).json({ error: 'Could not persist event' })
    }
    processed += 1
  }
  return res.status(200).json({ ok: true, received: events.length, processed })
}
