import { NextResponse } from 'next/server'
import { z } from 'zod'
import { cotizarEnvio } from '@/lib/envios'

const schema = z.object({
  provincia: z.string().min(1),
  codigo_postal: z.string().min(1),
  subtotal: z.number().min(0),
})

export async function POST(request: Request) {
  try {
    const parsed = schema.safeParse(await request.json())
    if (!parsed.success) return NextResponse.json({ error: 'Completá provincia y código postal.' }, { status: 400 })
    const { provincia, codigo_postal, subtotal } = parsed.data
    const resultado = await cotizarEnvio(provincia, codigo_postal, subtotal)
    if (!resultado.disponible) {
      return NextResponse.json({ error: 'No hay envío disponible para esa dirección todavía.' }, { status: 400 })
    }
    return NextResponse.json(resultado)
  } catch {
    return NextResponse.json({ error: 'No pudimos calcular el envío.' }, { status: 500 })
  }
}
