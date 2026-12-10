/**
 * Texto legible de un error. Supabase devuelve objetos { message, code, details } que no son
 * `Error`, y `String()` los convierte en «[object Object]».
 */
export function errorText(e: unknown): string {
  if (e == null) return 'Error desconocido';
  if (typeof e === 'string') return e;
  const o = e as { message?: unknown; code?: unknown; details?: unknown; error?: unknown };
  const message = typeof o.message === 'string' ? o.message : typeof o.error === 'string' ? o.error : '';
  const code = typeof o.code === 'string' ? o.code : '';

  // La app es más nueva que la base de datos: falta ejecutar una migración.
  if (code === 'PGRST204' || code === '42703' || code === 'PGRST202' || /schema cache|does not exist/i.test(message)) {
    return 'La base de datos necesita una actualización (falta una migración de Supabase, ver README). Detalle: ' + message;
  }
  if (code === '42501' || /row-level security|permission denied/i.test(message)) {
    return 'No hay permiso para guardar esto. Prueba a salir y volver a entrar.';
  }
  if (/failed to fetch|network request failed/i.test(message)) {
    return 'No hay conexión con el servidor. Revisa internet y vuelve a probar.';
  }
  if (message) return message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}
