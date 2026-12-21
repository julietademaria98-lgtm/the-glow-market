import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'

function toSlug(value: string) {
  return value
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
}

export interface CotizacionEnvio {
  disponible: boolean
  precio: number
  zonaId: string | null
}

export async function cotizarEnvio(provincia: string, codigoPostal: string, subtotal: number): Promise<CotizacionEnvio> {
  const db = createAdminClient()
  const { data: zonas } = await db
    .from('envio_zonas')
    .select('id, precio, codigos_postales, provincias, tipo, envio_gratis, envio_gratis_desde')
    .eq('activo', true)

  if (!zonas || zonas.length === 0) return { disponible: false, precio: 0, zonaId: null }

  const provinciaSlug = toSlug(provincia || '')
  const cp = (codigoPostal || '').trim()

  // Prioridad: código postal específico > provincia exacta (ej. CABA) > resto de Buenos Aires > resto del país.
  const porCodigoPostal = zonas.find(
    (z) => z.codigos_postales && z.codigos_postales.length > 0 && z.codigos_postales.includes(cp)
  )
  const porProvincia = zonas.find(
    (z) => z.tipo === 'normal' && (z.provincias || []).includes(provinciaSlug) && (!z.codigos_postales || z.codigos_postales.length === 0)
  )
  const restoBsas = provinciaSlug === 'buenos-aires' ? zonas.find((z) => z.tipo === 'resto-bsas') : undefined
  const restoPais = zonas.find((z) => z.tipo === 'resto-pais')

  const zona = porCodigoPostal || porProvincia || restoBsas || restoPais
  if (!zona) return { disponible: false, precio: 0, zonaId: null }

  const precio = zona.envio_gratis && subtotal >= Number(zona.envio_gratis_desde)
    ? 0
    : Number(zona.precio)

  return { disponible: true, precio, zonaId: zona.id }
}
