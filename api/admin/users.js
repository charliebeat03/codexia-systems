import { createClient } from '@supabase/supabase-js'

const allowedRoles = new Set(['client', 'team', 'admin'])
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const clean = (value, max = 160) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max)

export function isProtectedOwnerAccount(user) {
  return user?.app_metadata?.role === 'owner'
}

export function canModifyUserRole(actorRole, targetRole) {
  if (targetRole === 'owner') return false
  return actorRole === 'owner' || targetRole !== 'admin'
}

export function canDeactivateUser(actorRole, targetRole) {
  if (targetRole === 'owner') return false
  if (targetRole === 'admin' || targetRole === 'team') return actorRole === 'owner'
  return actorRole === 'owner' || actorRole === 'admin'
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

function response(res, status, payload) {
  return res.status(status).json(payload)
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Vary', 'Authorization')
  if (req.method !== 'POST' && req.method !== 'PATCH' && req.method !== 'DELETE') {
    res.setHeader('Allow', 'POST, PATCH, DELETE')
    return response(res, 405, { error: 'Método no permitido.' })
  }

  const authorization = String(req.headers?.authorization || '')
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1]
  if (!token) return response(res, 401, { error: 'Debes iniciar sesión para realizar esta operación.' })

  const admin = getAdminClient()
  if (!admin) return response(res, 503, { error: 'El servicio de administración todavía no está configurado.' })

  const { data: authData, error: authError } = await admin.auth.getUser(token)
  if (authError || !authData.user) return response(res, 401, { error: 'La sesión no es válida o ha caducado.' })
  const actor = authData.user
  const { data: actorProfile, error: actorProfileError } = await admin.from('profiles').select('is_active').eq('id', actor.id).maybeSingle()
  if (actorProfileError || actorProfile?.is_active !== true) return response(res, 403, { error: 'La cuenta no está activa.' })
  const actorRole = actor.app_metadata?.role
  const isOwner = actorRole === 'owner'
  const isAdmin = actorRole === 'admin' || isOwner
  if (!isAdmin) return response(res, 403, { error: 'No tienes permisos para administrar cuentas.' })

  let body
  if (typeof req.body === 'string' && Buffer.byteLength(req.body, 'utf8') > 8 * 1024) {
    return response(res, 413, { error: 'La solicitud supera el tamaño permitido.' })
  }
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body ?? {}) }
  catch { return response(res, 400, { error: 'Solicitud no válida.' }) }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return response(res, 400, { error: 'Solicitud no válida.' })
  }
  if (Buffer.byteLength(JSON.stringify(body), 'utf8') > 8 * 1024) {
    return response(res, 413, { error: 'La solicitud supera el tamaño permitido.' })
  }

  if (req.method === 'POST') {
    if (clean(body.action, 30) !== 'reactivate') {
      return response(res, 410, { error: 'El sistema de invitaciones anterior fue desactivado. Usa el flujo de invitación segura.' })
    }
    if (!isOwner) return response(res, 403, { error: 'Solo el propietario puede reactivar cuentas.' })
    const userId = clean(body.userId, 64)
    if (!/^[0-9a-f-]{36}$/i.test(userId) || userId === actor.id) return response(res, 400, { error: 'Usuario no válido.' })
    const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(userId)
    if (targetError || !targetData.user) return response(res, 404, { error: 'No se encontró la cuenta. Si fue eliminada anteriormente, será necesario invitarla de nuevo.' })
    const target = targetData.user
    const role = target.app_metadata?.role || 'client'
    if (!allowedRoles.has(role)) return response(res, 403, { error: 'Esta cuenta no puede reactivarse desde el panel.' })
    const { error: profileError } = await admin.from('profiles').update({
      is_active: true, deactivated_at: null, deactivated_by: null,
    }).eq('id', userId)
    if (profileError) return response(res, 502, { error: 'No se pudo reactivar el perfil.' })
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(userId, {
      app_metadata: { ...(target.app_metadata || {}), account_status: 'active' },
      ban_duration: 'none',
    })
    if (authUpdateError) {
      await admin.from('profiles').update({ is_active: false, deactivated_at: new Date().toISOString(), deactivated_by: actor.id }).eq('id', userId)
      return response(res, 502, { error: 'No se pudo restaurar el acceso. El perfil permanece desactivado.' })
    }
    await admin.auth.admin.signOut(userId, 'global')
    await admin.from('activity_log').insert({
      actor_id: actor.id, entity_type: 'profile', entity_id: userId,
      action: 'reactivated', summary: `Acceso reactivado: ${clean(target.email, 160)} (rol ${role}).`,
    })
    return response(res, 200, { ok: true, message: 'Cuenta reactivada. La persona debe iniciar sesión nuevamente.' })
  }

  if (req.method === 'DELETE') {
    const userId = clean(body.userId, 64)
    if (!/^[0-9a-f-]{36}$/i.test(userId)) return response(res, 400, { error: 'Usuario no válido.' })
    if (userId === actor.id) return response(res, 400, { error: 'No puedes eliminar tu propia cuenta desde esta pantalla.' })

    const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(userId)
    if (targetError || !targetData.user) return response(res, 404, { error: 'No se encontró la cuenta.' })
    const target = targetData.user
    const targetRole = target.app_metadata?.role || 'client'
    if (!canDeactivateUser(actorRole, targetRole)) {
      return response(res, 403, { error: targetRole === 'owner' ? 'La cuenta propietaria está protegida.' : 'Solo el propietario puede retirar a un administrador o miembro del equipo.' })
    }
    if (!['client', 'team', 'admin'].includes(targetRole)) return response(res, 403, { error: 'Este tipo de cuenta no puede desactivarse desde el panel.' })

    const { data: profile } = await admin.from('profiles').select('is_active').eq('id', userId).maybeSingle()
    if (profile?.is_active === false) return response(res, 200, { ok: true, message: 'La cuenta ya estaba desactivada.' })

    const { count: activeTaskCount, error: taskError } = await admin
      .from('crm_tasks').select('id', { count: 'exact', head: true })
      .eq('assigned_to', userId).in('status', ['pending', 'in_progress'])
    if (taskError) return response(res, 502, { error: 'No se pudo comprobar las tareas asignadas.' })
    if ((activeTaskCount || 0) > 0) {
      if (body.reassignTasks !== true) {
        return response(res, 409, { error: `Esta persona tiene ${activeTaskCount} tarea(s) pendiente(s). Confirma si deseas reasignarlas a tu cuenta antes de retirar su acceso.`, activeTaskCount })
      }
      const { error: reassignError } = await admin.from('crm_tasks')
        .update({ assigned_to: actor.id })
        .eq('assigned_to', userId)
        .in('status', ['pending', 'in_progress'])
      if (reassignError) return response(res, 502, { error: 'No se pudieron reasignar las tareas. No se retiró el acceso.' })
    }

    const nextMetadata = { ...(target.app_metadata || {}), account_status: 'inactive' }
    const { error: banError } = await admin.auth.admin.updateUserById(userId, {
      app_metadata: nextMetadata,
      ban_duration: '876000h',
    })
    if (banError) return response(res, 502, { error: 'No se pudo bloquear el acceso de la cuenta.' })

    const { error: profileError } = await admin.from('profiles').update({
      is_active: false, deactivated_at: new Date().toISOString(), deactivated_by: actor.id,
    }).eq('id', userId)
    if (profileError) {
      await admin.auth.admin.updateUserById(userId, { app_metadata: target.app_metadata || {}, ban_duration: 'none' })
      return response(res, 502, { error: 'No se pudo registrar la baja. Se restauró el acceso de la cuenta.' })
    }

    const { error: signOutError } = await admin.auth.admin.signOut(userId, 'global')
    await admin.from('activity_log').insert({
      actor_id: actor.id, entity_type: 'profile', entity_id: userId,
      action: 'deactivated',
      summary: `Acceso retirado: ${clean(target.email, 160)} (rol ${targetRole}). Se conservaron sus registros y autoría.`,
    })
    return response(res, 200, {
      ok: true,
      message: signOutError
        ? 'La cuenta fue desactivada y bloqueada. Las sesiones existentes terminarán al renovar el token.'
        : 'Acceso retirado correctamente. Se conservaron documentos, proyectos, tareas e historial.',
    })
  }

  const userId = clean(body.userId, 64)
  const role = clean(body.role, 20)
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !allowedRoles.has(role)) {
    return response(res, 400, { error: 'Usuario o rol no válido.' })
  }
  if (role === 'admin' && !isOwner) return response(res, 403, { error: 'Solo el propietario puede asignar administradores.' })
  if (!isOwner && role !== 'client' && role !== 'team') return response(res, 403, { error: 'No puedes asignar ese rol.' })
  if (userId === actor.id && role !== 'owner') return response(res, 400, { error: 'No puedes cambiar tu propio rol desde esta pantalla.' })

  const { data: targetData, error: targetError } = await admin.auth.admin.getUserById(userId)
  if (targetError || !targetData.user) return response(res, 404, { error: 'No se encontró la cuenta.' })
  if (isProtectedOwnerAccount(targetData.user)) return response(res, 403, { error: 'Las cuentas de propietario están protegidas y no pueden modificarse desde este endpoint.' })
  if (!canModifyUserRole(actorRole, targetData.user.app_metadata?.role)) return response(res, 403, { error: 'Solo el propietario puede modificar el rol de otro administrador.' })

  const { error: updateError } = await admin.auth.admin.updateUserById(userId, {
    app_metadata: { ...(targetData.user.app_metadata || {}), role },
  })
  if (updateError) return response(res, 502, { error: 'No se pudo actualizar el rol.' })
  const { error: profileError } = await admin.from('profiles').upsert({ id: userId, email: targetData.user.email || '', display_name: targetData.user.user_metadata?.full_name || targetData.user.email || '', role }, { onConflict: 'id' })
  if (profileError) {
    await admin.auth.admin.updateUserById(userId, { app_metadata: targetData.user.app_metadata || {} })
    return response(res, 502, { error: 'No se pudo sincronizar el perfil. Se revirtió el cambio de rol.' })
  }
  await admin.from('activity_log').insert({ actor_id: actor.id, entity_type: 'profile', entity_id: userId, action: 'role_changed', summary: `Rol actualizado a ${role}` })
  return response(res, 200, { ok: true, message: 'Rol actualizado. La cuenta deberá renovar su sesión para recibir los permisos nuevos.' })
}
