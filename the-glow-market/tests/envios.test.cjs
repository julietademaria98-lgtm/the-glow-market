const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
function load(file, mocks = {}) {
  const exports = {}
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText
  vm.runInNewContext(code, { exports, require: n => n in mocks ? mocks[n] : require(n), process, console, fetch, Request, Response, URL })
  return exports
}
const zonas = load('lib/envios/zonas.ts')
const zona = (id, provincias, precio = 14000, tipo = 'normal', codigosPostales = []) => ({ id, provincias, precio, tipo, codigosPostales, activo: true, nombre: id, descripcion: null })
function shipping(rows, error = null) {
  const query = { select() { return this }, order() { return this }, then(resolve) { return Promise.resolve({ data: rows, error }).then(resolve) } }
  return load('lib/envios/server.ts', { './zonas': zonas, '@supabase/supabase-js': { createClient: () => ({ from: () => query }) } })
}
test('CPA and numeric CP resolve to the same CABA zone; Neuquén is normalized', () => {
  const rows = [zona('caba', ['caba'], 6000, 'normal', ['1429']), zona('neuquen', ['neuquen'], 18000)]
  assert.equal(zonas.resolverZona('CABA', 'C1429BZH', rows).id, 'caba')
  assert.equal(zonas.resolverZona('CABA', '1429', rows).id, 'caba')
  assert.equal(zonas.resolverZona('Neuquén', '8300', rows).id, 'neuquen')
  assert.equal(zonas.resolverZona('Neuquén', 'invalid', rows), null)
})
test('shipping uses configured price; missing, zero, negative and unavailable rates never allow free shipping', async () => {
  for (const price of [0, -1, NaN, Infinity]) {
    const s = shipping([zona('neuquen', ['neuquen'], price)])
    assert.equal((await s.cotizarEnvio('Neuquén', '8300')).disponible, false)
  }
  assert.equal((await shipping([]).cotizarEnvio('Neuquén', '8300')).disponible, false)
  assert.equal((await shipping(null, { message: 'test database failure' }).cotizarEnvio('Neuquén', '8300')).disponible, false)
  assert.equal((await shipping([zona('neuquen', ['neuquen'], 18000)]).cotizarEnvio('Neuquén', '8300')).precio, 18000)
})
const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
async function checkout({ digital = false, quote = { disponible: true, precio: 18000 }, expected = 18000, provincia = 'Neuquén', cp = '8300', coupon = false } = {}) {
  const saved = []; const preferences = []
  const catalogEntry = { id, precio: 20000, stock: 5, slug: 'pouch', nombre: 'Pouch', titulo: 'Curso' }
  const db = { from(table) {
    const q = { select() { return this }, eq() { return this }, in() { return this }, gt() { return this }, order() { return this }, limit() { return this },
      insert(row) { saved.push(row); return this }, update() { return this },
      single: async () => table === 'cupones' ? { data: { codigo: 'TEST', descuento_porcentaje: 15, usos_actuales: 0 } } : { data: { id: 'order' }, error: null },
      then(resolve) { return Promise.resolve({ data: table === 'productos' ? digital ? [] : [catalogEntry] : digital ? [catalogEntry] : [], error: null }).then(resolve) }
    }; return q
  } }
  const api = load('app/api/mercadopago/create-preference/route.ts', {
    '@/lib/envios/server': { cotizarEnvio: async () => { if (quote instanceof Error) throw quote; return quote } },
    '@/lib/supabase/admin': { createAdminClient: () => db },
    '@/lib/mercadopago': { createPreference: async (...args) => { preferences.push(args); return { id: 'preference', init_point: 'https://example.com' } } },
  })
  const response = await api.POST(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify({ items: [{ id, quantity: 1, precio: 20000, tipo: digital ? 'curso' : 'producto' }], datosEnvio: { nombre: 'Test', apellido: 'Compradora', email: 'test@example.com', telefono: '1100000000', provincia, ciudad: 'Test', direccion: 'Test 123', codigo_postal: cp }, costoEnvio: expected, cuponCodigo: coupon ? 'TEST' : null }) }))
  return { response, saved, preferences }
}
test('Neuquén includes shipping in the saved order and payment', async () => {
  const r = await checkout()
  assert.equal(r.response.status, 200)
  assert.equal(r.saved[0].total, 38000)
  assert.equal(r.preferences[0][2], 18000)
})
test('invalid or tampered shipping blocks before creating an order or payment', async () => {
  for (const options of [{ quote: { disponible: false, precio: 0 } }, { quote: { disponible: true, precio: 0 } }, { expected: 0 }, { expected: undefined, quote: new Error('database unavailable') }]) {
    const r = await checkout(options)
    assert.ok(r.response.status >= 400)
    assert.equal(r.saved.length, 0)
    assert.equal(r.preferences.length, 0)
  }
})
test('coupon discounts products only; digital courses require no shipping', async () => {
  const physical = await checkout({ coupon: true })
  assert.equal(physical.saved[0].total, 35000)
  assert.equal(physical.preferences[0][2], 18000)
  const digital = await checkout({ digital: true, quote: new Error('must not quote digital') })
  assert.equal(digital.response.status, 200)
  assert.equal(digital.saved[0].total, 20000)
  assert.equal(digital.preferences[0][2], 0)
})
test('Mercado Pago receives shipping separately from product prices', async () => {
  let payload
  const sdk = { MercadoPagoConfig: class {}, Preference: class { async create(data) { payload = data.body; return {} } }, Payment: class {} }
  await load('lib/mercadopago.ts', { mercadopago: sdk }).createPreference([{ id, nombre: 'Pouch', precio: 20000, quantity: 1 }], 'order', 18000)
  assert.equal(payload.shipments.cost, 18000)
  assert.equal(payload.items[0].unit_price, 20000)
})
