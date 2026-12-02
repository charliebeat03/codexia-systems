import test from 'node:test'
import assert from 'node:assert/strict'
import { parseDiscoveryForm, validateDiscoveryForm } from '../src/lib/discovery-form-parser.js'

test('parses a Spanish discovery form with sections, options and conditions', () => {
  const form = parseDiscoveryForm(`# Formulario: Sitio web
Descripción: Conozcamos el negocio.
## Sobre el negocio
**¿Qué tipo de negocio tienes?** [SELECCIÓN ÚNICA] [OBLIGATORIA]
- Tienda
- Servicios
**¿Cuál es el nombre?** [RESPUESTA CORTA] [OPCIONAL]
Ayuda: Puedes usar el nombre comercial.
**¿Necesitas catálogo?** [SÍ/NO]
**¿Qué productos mostrarás?** [RESPUESTA LARGA]
Mostrar si: "¿Qué tipo de negocio tienes?" = "Tienda"`)
  assert.equal(form.title, 'Formulario: Sitio web')
  assert.equal(form.sections[0].questions.length, 4)
  assert.equal(form.sections[0].questions[1].required, false)
  assert.equal(form.sections[0].questions[3].condition.questionId, 'que-tipo-de-negocio-tienes')
  assert.deepEqual(validateDiscoveryForm(form), [])
})

test('rejects unknown prose instead of guessing a field', () => {
  assert.throws(() => parseDiscoveryForm('# Formulario: Demo\nEsto parece una pregunta'), /Texto no reconocido/)
})

test('requires exactly one known field type', () => {
  assert.throws(() => parseDiscoveryForm('# Formulario: Demo\n## Datos\n**Correo** [CORREO] [FECHA]'), /exactamente un tipo/)
})

test('rejects duplicate question identifiers', () => {
  assert.throws(() => parseDiscoveryForm('# Formulario: Demo\n## Datos\n**Nombre** [RESPUESTA CORTA]\n**Nombre** [RESPUESTA LARGA]'), /mismo título/)
})

test('rejects invalid conditional references', () => {
  assert.throws(() => parseDiscoveryForm('# Formulario: Demo\n## Datos\n**Nombre** [RESPUESTA CORTA]\n**Correo** [CORREO]\nMostrar si: "Nombre" = "Sí"'), /pregunta de selección/)
})
