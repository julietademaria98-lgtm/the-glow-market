'use client'

import '@/components/checkout/checkout-glow.css'

import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { useCartStore } from '@/store/cartStore'
import { formatPrice } from '@/lib/utils'
import Image from 'next/image'
import Link from 'next/link'
import StarIcon from '@/components/ui/StarIcon'
import Button from '@/components/ui/Button'
import CrossSellProducts from '@/components/checkout/CrossSellProducts'

const baseSchema = {
  nombre: z.string().min(2, 'Requerido'),
  apellido: z.string().min(2, 'Requerido'),
  email: z.string().email('Email inválido'),
  telefono: z.string().min(8, 'Teléfono inválido'),
}

const checkoutSchema = z.object({
  ...baseSchema,
  provincia: z.string().optional(),
  ciudad: z.string().optional(),
  direccion: z.string().optional(),
  codigo_postal: z.string().optional(),
  notas: z.string().optional(),
})

const checkoutSchemaFisico = z.object({
  ...baseSchema,
  tipo_entrega: z.enum(['envio', 'retiro']),
  provincia: z.string().optional(),
  ciudad: z.string().optional(),
  direccion: z.string().optional(),
  codigo_postal: z.string().optional(),
  lugar_retiro: z.enum(['nordelta', 'nunez']).optional(),
  notas: z.string().optional(),
}).superRefine((data, ctx) => {
  if (data.tipo_entrega === 'retiro') {
    if (!data.lugar_retiro) {
      ctx.addIssue({ code: 'custom', path: ['lugar_retiro'], message: 'Elegí un local para retirar' })
    }
    return
  }
  if (!data.provincia || data.provincia.length < 2) {
    ctx.addIssue({ code: 'custom', path: ['provincia'], message: 'Requerido' })
  }
  if (!data.ciudad || data.ciudad.length < 2) {
    ctx.addIssue({ code: 'custom', path: ['ciudad'], message: 'Requerido' })
  }
  if (!data.direccion || data.direccion.length < 5) {
    ctx.addIssue({ code: 'custom', path: ['direccion'], message: 'Dirección inválida' })
  }
  if (!data.codigo_postal || data.codigo_postal.length < 4) {
    ctx.addIssue({ code: 'custom', path: ['codigo_postal'], message: 'Código postal inválido' })
  }
})

const LUGARES_RETIRO: { value: 'nordelta' | 'nunez'; label: string }[] = [
  { value: 'nordelta', label: 'Nordelta' },
  { value: 'nunez', label: 'Núñez' },
]

type CheckoutForm = z.infer<typeof checkoutSchemaFisico>

const PROVINCIAS = [
  'Buenos Aires', 'CABA', 'Catamarca', 'Chaco', 'Chubut', 'Córdoba',
  'Corrientes', 'Entre Ríos', 'Formosa', 'Jujuy', 'La Pampa', 'La Rioja',
  'Mendoza', 'Misiones', 'Neuquén', 'Río Negro', 'Salta', 'San Juan',
  'San Luis', 'Santa Cruz', 'Santa Fe', 'Santiago del Estero',
  'Tierra del Fuego', 'Tucumán',
]

const INPUT_CLASS =
  'border border-glow-navy/20 focus:border-glow-navy outline-none px-4 py-3 font-montserrat text-sm text-glow-navy bg-transparent transition-colors duration-300 placeholder:text-glow-navy/30 w-full'

export default function CheckoutPage() {
  const { items, total } = useCartStore()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [cuponInput, setCuponInput] = useState('')
  const [cuponCodigo, setCuponCodigo] = useState<string | null>(null)
  const [cuponDescuento, setCuponDescuento] = useState(0)
  const [cuponError, setCuponError] = useState<string | null>(null)
  const [cuponLoading, setCuponLoading] = useState(false)
  const [costoEnvio, setCostoEnvio] = useState<number | null>(null)
  const [cotizandoEnvio, setCotizandoEnvio] = useState(false)
  const [envioError, setEnvioError] = useState<string | null>(null)
  const soloDigital = items.length > 0 && items.every((i) => i.tipo === 'curso')
  const soloProductos = items.length > 0 && items.every((i) => i.tipo !== 'curso')

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<CheckoutForm>({
    resolver: zodResolver(soloDigital ? checkoutSchema : checkoutSchemaFisico),
    defaultValues: { tipo_entrega: 'envio' },
  })

  const provinciaWatch = watch('provincia')
  const codigoPostalWatch = watch('codigo_postal')
  const tipoEntregaWatch = watch('tipo_entrega')
  const subtotalCarrito = total()

  useEffect(() => {
    if (soloDigital || tipoEntregaWatch === 'retiro') {
      setCostoEnvio(tipoEntregaWatch === 'retiro' ? 0 : null)
      setEnvioError(null)
      setCotizandoEnvio(false)
      return
    }
    if (!provinciaWatch || !codigoPostalWatch || codigoPostalWatch.trim().length < 4) {
      setCostoEnvio(null)
      setEnvioError(null)
      return
    }
    setCotizandoEnvio(true)
    setEnvioError(null)
    const timeout = setTimeout(async () => {
      try {
        const res = await fetch('/api/envio/cotizar', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ provincia: provinciaWatch, codigo_postal: codigoPostalWatch, subtotal: subtotalCarrito }),
        })
        const data = await res.json()
        if (!res.ok) {
          setCostoEnvio(null)
          setEnvioError(data.error || 'No hay envío disponible para esa dirección.')
        } else {
          setCostoEnvio(data.precio)
        }
      } catch {
        setCostoEnvio(null)
        setEnvioError('No pudimos calcular el envío.')
      } finally {
        setCotizandoEnvio(false)
      }
    }, 600)
    return () => clearTimeout(timeout)
  }, [provinciaWatch, codigoPostalWatch, soloDigital, tipoEntregaWatch, subtotalCarrito])

  if (items.length === 0) {
    return (
      <main className="glow-checkout-page min-h-screen bg-glow-cream pt-24 flex items-center justify-center">
        <div className="text-center flex flex-col items-center gap-6 px-6">
          <StarIcon size={40} className="text-glow-navy/20" />
          <p className="font-cormorant text-3xl text-glow-navy/40">
            No hay productos en tu carrito
          </p>
          <Link href="/productos">
            <Button variant="primary" size="md">Ver Tienda</Button>
          </Link>
        </div>
      </main>
    )
  }

  const aplicarCupon = async () => {
    const codigo = cuponInput.trim().toUpperCase()
    if (!codigo) return
    setCuponLoading(true)
    setCuponError(null)
    try {
      const res = await fetch('/api/cupones/validar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ codigo }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Código inválido')
      if (!soloProductos) throw new Error('Este cupón es válido solo para neceseres (sin cursos)')
      setCuponCodigo(data.codigo)
      setCuponDescuento(data.descuento)
    } catch (err: unknown) {
      setCuponError(err instanceof Error ? err.message : 'Código inválido')
      setCuponCodigo(null)
      setCuponDescuento(0)
    } finally {
      setCuponLoading(false)
    }
  }

  const onSubmit = async (datosEnvio: CheckoutForm) => {
    setLoading(true)
    setError(null)

    try {
      const res = await fetch('/api/mercadopago/create-preference', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, datosEnvio, cuponCodigo }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al procesar el pago')

      window.location.href = data.init_point
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error inesperado')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="glow-checkout-page min-h-screen bg-glow-cream pt-24">
      <div className="max-w-[1200px] mx-auto px-6 py-12">
        <div className="flex items-center gap-3 mb-10">
          <StarIcon size={12} className="text-glow-navy" />
          <h1 className="font-cormorant text-4xl md:text-5xl text-glow-navy font-light tracking-wide">
            Checkout
          </h1>
        </div>

        <form
          onSubmit={handleSubmit(onSubmit)}
          className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-12"
        >
          <div className="flex flex-col gap-8">
            <div>
              <h2 className="font-cormorant text-2xl text-glow-navy font-light mb-5">
                Datos de Contacto
              </h2>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { name: 'nombre' as const, label: 'Nombre', placeholder: 'María' },
                  { name: 'apellido' as const, label: 'Apellido', placeholder: 'García' },
                ].map(({ name, label, placeholder }) => (
                  <div key={name} className="flex flex-col gap-1.5">
                    <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                      {label}
                    </label>
                    <input {...register(name)} placeholder={placeholder} className={INPUT_CLASS} />
                    {errors[name] && (
                      <p className="font-montserrat text-[10px] text-red-400">{errors[name]?.message}</p>
                    )}
                  </div>
                ))}
                <div className="flex flex-col gap-1.5 col-span-2 md:col-span-1">
                  <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                    Email
                  </label>
                  <input {...register('email')} type="email" placeholder="tu@email.com" className={INPUT_CLASS} />
                  <p className="font-montserrat text-xs text-glow-navy/70">Cuando se confirme el pago, te enviaremos la confirmación y tu enlace de acceso a este mail. No necesitás registrarte.</p>
                  {errors.email && (
                    <p className="font-montserrat text-[10px] text-red-400">{errors.email.message}</p>
                  )}
                </div>
                <div className="flex flex-col gap-1.5 col-span-2 md:col-span-1">
                  <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                    Teléfono
                  </label>
                  <input {...register('telefono')} placeholder="+54 11 1234-5678" className={INPUT_CLASS} />
                  {errors.telefono && (
                    <p className="font-montserrat text-[10px] text-red-400">{errors.telefono.message}</p>
                  )}
                </div>
              </div>
            </div>

            <CrossSellProducts />

            {!soloDigital && (
              <div>
                <h2 className="font-cormorant text-2xl text-glow-navy font-light mb-5">
                  Entrega
                </h2>

                <div className="flex gap-3 mb-5">
                  {[
                    { value: 'envio' as const, label: 'Envío a domicilio' },
                    { value: 'retiro' as const, label: 'Retiro en persona' },
                  ].map(({ value, label }) => (
                    <label
                      key={value}
                      className={`flex-1 flex items-center justify-center gap-2 px-4 py-3 border cursor-pointer font-montserrat text-xs tracking-wide transition-colors ${
                        tipoEntregaWatch === value
                          ? 'border-glow-navy bg-glow-navy text-white'
                          : 'border-glow-navy/20 text-glow-navy hover:border-glow-navy/50'
                      }`}
                    >
                      <input type="radio" value={value} {...register('tipo_entrega')} className="sr-only" />
                      {label}
                    </label>
                  ))}
                </div>

                {tipoEntregaWatch === 'retiro' ? (
                  <div className="flex flex-col gap-1.5">
                    <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                      Elegí dónde retirar
                    </label>
                    <select {...register('lugar_retiro')} className={INPUT_CLASS + ' cursor-pointer'}>
                      <option value="">Seleccionar...</option>
                      {LUGARES_RETIRO.map(({ value, label }) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </select>
                    {errors.lugar_retiro && (
                      <p className="font-montserrat text-[10px] text-red-400">{errors.lugar_retiro.message}</p>
                    )}
                    <p className="font-montserrat text-xs text-glow-navy/60 mt-1">
                      Te vamos a escribir para coordinar el día y horario por WhatsApp una vez confirmado el pago. Asegurate de haber escrito bien tu número de teléfono para poder contactarte.
                    </p>
                  </div>
                ) : (
                <div className="grid grid-cols-2 gap-4">
                  <div className="col-span-2 flex flex-col gap-1.5">
                    <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                      Dirección
                    </label>
                    <input {...register('direccion')} placeholder="Av. Corrientes 1234" className={INPUT_CLASS} />
                    {errors.direccion && (
                      <p className="font-montserrat text-[10px] text-red-400">{errors.direccion.message}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                      Provincia
                    </label>
                    <select {...register('provincia')} className={INPUT_CLASS + ' cursor-pointer'}>
                      <option value="">Seleccionar...</option>
                      {PROVINCIAS.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
                    {errors.provincia && (
                      <p className="font-montserrat text-[10px] text-red-400">{errors.provincia.message}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                      Ciudad
                    </label>
                    <input {...register('ciudad')} placeholder="Buenos Aires" className={INPUT_CLASS} />
                    {errors.ciudad && (
                      <p className="font-montserrat text-[10px] text-red-400">{errors.ciudad.message}</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                      Código Postal
                    </label>
                    <input {...register('codigo_postal')} placeholder="1000" className={INPUT_CLASS} />
                    {errors.codigo_postal && (
                      <p className="font-montserrat text-[10px] text-red-400">{errors.codigo_postal.message}</p>
                    )}
                  </div>
                  <div className="col-span-2 flex flex-col gap-1.5">
                    <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                      Notas (opcional)
                    </label>
                    <textarea
                      {...register('notas')}
                      rows={3}
                      placeholder="Instrucciones especiales de entrega..."
                      className={INPUT_CLASS + ' resize-none'}
                    />
                  </div>
                </div>
                )}
              </div>
            )}

            {error && (
              <p className="font-montserrat text-xs text-red-500 bg-red-50 px-4 py-3">
                {error}
              </p>
            )}
          </div>

          {/* Order Summary */}
          <div className="bg-white p-8 flex flex-col gap-6 h-fit sticky top-24">
            <h2 className="font-cormorant text-2xl text-glow-navy font-light">
              Tu Pedido
            </h2>

            <div className="flex flex-col gap-4">
              {items.map((item) => (
                <div key={item.id} className="flex gap-3 items-start">
                  <div className="relative w-14 h-16 flex-shrink-0 overflow-hidden bg-glow-cream">
                    <Image
                      src={item.imagen_url || '/placeholder-product.jpg'}
                      alt={item.nombre}
                      fill
                      className="object-cover"
                      sizes="56px"
                    />
                    <span className="absolute -top-1.5 -right-1.5 bg-glow-navy text-white text-[9px] w-4 h-4 rounded-full flex items-center justify-center font-montserrat">
                      {item.quantity}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-cormorant text-base text-glow-navy leading-tight">{item.nombre}</p>
                    <p className="font-montserrat text-xs text-glow-navy/60 mt-0.5">
                      {formatPrice(item.precio * item.quantity)}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="h-px bg-glow-navy/10" />

            {/* Cupón de descuento */}
            {soloProductos && (
              <div className="flex flex-col gap-2">
                <label className="font-montserrat text-[10px] tracking-[0.2em] uppercase text-glow-navy/60">
                  Cupón de descuento
                </label>
                {cuponCodigo ? (
                  <div className="flex items-center justify-between bg-glow-cream border border-glow-navy/20 px-4 py-3">
                    <span className="font-montserrat text-sm text-glow-navy font-medium">{cuponCodigo} — {cuponDescuento}% OFF</span>
                    <button type="button" onClick={() => { setCuponCodigo(null); setCuponDescuento(0); setCuponInput('') }} className="font-montserrat text-xs text-glow-navy/50 hover:text-glow-navy transition-colors">✕</button>
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={cuponInput}
                      onChange={e => setCuponInput(e.target.value.toUpperCase())}
                      placeholder="GLOW15-XXXXXX"
                      className={INPUT_CLASS + ' flex-1'}
                      onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), aplicarCupon())}
                    />
                    <button
                      type="button"
                      onClick={aplicarCupon}
                      disabled={cuponLoading}
                      className="font-montserrat text-xs tracking-widest uppercase border border-glow-navy/30 px-4 hover:bg-glow-navy hover:text-white transition-colors disabled:opacity-50"
                    >
                      {cuponLoading ? '…' : 'OK'}
                    </button>
                  </div>
                )}
                {cuponError && <p className="font-montserrat text-[10px] text-red-400">{cuponError}</p>}
              </div>
            )}

            <div className="flex flex-col gap-1">
              {cuponCodigo && cuponDescuento > 0 && (
                <>
                  <div className="flex justify-between items-baseline">
                    <span className="font-montserrat text-xs text-glow-navy/60">Subtotal</span>
                    <span className="font-montserrat text-sm text-glow-navy">{formatPrice(total())}</span>
                  </div>
                  <div className="flex justify-between items-baseline">
                    <span className="font-montserrat text-xs text-glow-royal">Descuento {cuponDescuento}%</span>
                    <span className="font-montserrat text-sm text-glow-royal">−{formatPrice(total() * cuponDescuento / 100)}</span>
                  </div>
                  <div className="h-px bg-glow-navy/10 my-1" />
                </>
              )}
              {!soloDigital && (
                <div className="flex justify-between items-baseline">
                  <span className="font-montserrat text-xs text-glow-navy/60">
                    {tipoEntregaWatch === 'retiro' ? 'Retiro en persona' : 'Envío'}
                  </span>
                  <span className="font-montserrat text-sm text-glow-navy">
                    {tipoEntregaWatch === 'retiro'
                      ? 'Gratis'
                      : cotizandoEnvio
                        ? 'Calculando...'
                        : costoEnvio !== null
                          ? formatPrice(costoEnvio)
                          : '—'}
                  </span>
                </div>
              )}
              {envioError && tipoEntregaWatch !== 'retiro' && (
                <p className="font-montserrat text-[10px] text-red-400">{envioError}</p>
              )}
              <div className="flex justify-between items-baseline">
                <span className="font-montserrat text-xs tracking-[0.15em] uppercase text-glow-navy/60">Total</span>
                <span className="font-cormorant text-3xl text-glow-navy">
                  {formatPrice(
                    (cuponCodigo && cuponDescuento > 0 ? total() * (1 - cuponDescuento / 100) : total()) +
                      (soloDigital ? 0 : costoEnvio || 0)
                  )}
                </span>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              className="w-full"
              size="md"
              loading={loading}
              disabled={!soloDigital && tipoEntregaWatch !== 'retiro' && (costoEnvio === null || cotizandoEnvio || !!envioError)}
            >
              Pagar con MercadoPago
            </Button>

            <p className="font-montserrat text-[9px] text-center text-glow-navy/30 leading-relaxed">
              Serás redirigida a MercadoPago para completar el pago de forma segura.
            </p>
          </div>
        </form>
      </div>
    </main>
  )
}
