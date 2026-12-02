const TYPE_TAGS = new Map([
  ['RESPUESTA CORTA', 'short_text'],
  ['RESPUESTA LARGA', 'long_text'],
  ['CORREO', 'email'],
  ['NÚMERO', 'number'],
  ['NUMERO', 'number'],
  ['FECHA', 'date'],
  ['SELECCIÓN ÚNICA', 'single_choice'],
  ['SELECCION ÚNICA', 'single_choice'],
  ['SELECCIÓN MÚLTIPLE', 'multiple_choice'],
  ['SELECCION MÚLTIPLE', 'multiple_choice'],
  ['SÍ/NO', 'yes_no'],
  ['SI/NO', 'yes_no'],
  ['ARCHIVOS', 'file'],
  ['ARCHIVOS OPCIONALES', 'file'],
])

const slug = (value) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48)

function fail(line, message) {
  const error = new Error(`Línea ${line}: ${message}`)
  error.name = 'DiscoveryFormParseError'
  error.line = line
  throw error
}

/**
 * Parse the documented Codexia discovery-form text format.
 * This parser is deliberately deterministic: it never interprets free-form prose as schema.
 */
export function parseDiscoveryForm(source) {
  if (typeof source !== 'string' || !source.trim()) fail(1, 'El formulario está vacío.')
  if (source.length > 60000) fail(1, 'El formulario supera el límite de 60 000 caracteres.')

  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const form = { title: '', description: '', sections: [] }
  let section = null
  let question = null
  const questions = []
  const finishQuestion = () => {
    if (!question) return
    if (['single_choice', 'multiple_choice'].includes(question.type) && question.options.length < 2) {
      fail(question.line, 'Las preguntas de selección necesitan al menos dos opciones.')
    }
    if (question.options.length > 30) fail(question.line, 'Una pregunta no puede tener más de 30 opciones.')
    question.id = slug(question.title)
    if (!question.id) fail(question.line, 'No se pudo generar un identificador para la pregunta.')
    questions.push(question)
    section.questions.push(question)
    question = null
  }

  for (let index = 0; index < lines.length; index += 1) {
    const raw = lines[index]
    const line = raw.trim()
    const lineNo = index + 1
    if (!line) continue

    if (line.startsWith('# ')) {
      if (form.title) fail(lineNo, 'Solo puede existir un título principal.')
      const heading = line.slice(2).trim()
      if (!/^Formulario\\s*:/i.test(heading)) fail(lineNo, 'El título debe tener el formato # Formulario: título.')
      form.title = heading.replace(/^Formulario\\s*:/i, '').trim()
      if (!form.title) fail(lineNo, 'Escribe el título del formulario.')
      continue
    }
    if (!form.title) fail(lineNo, 'El documento debe comenzar con # Formulario: título.')
    if (/^Descripción\s*:/i.test(line)) {
      if (form.description) fail(lineNo, 'La descripción solo puede aparecer una vez.')
      form.description = line.replace(/^Descripción\s*:/i, '').trim()
      continue
    }
    if (line.startsWith('## ')) {
      finishQuestion()
      const title = line.slice(3).trim()
      if (!title) fail(lineNo, 'La sección necesita un título.')
      section = { id: slug(title) || `seccion-${form.sections.length + 1}`, title, questions: [] }
      form.sections.push(section)
      continue
    }
    if (line.startsWith('**')) {
      finishQuestion()
      if (!section) fail(lineNo, 'Crea una sección con ## antes de añadir preguntas.')
      const match = line.match(/^\*\*(.+?)\*\*(.*)$/)
      if (!match) fail(lineNo, 'Escribe la pregunta entre **dobles asteriscos**.')
      const title = match[1].trim()
      if (!title) fail(lineNo, 'La pregunta no puede estar vacía.')
      const tags = [...match[2].matchAll(/\[([^\]]+)\]/g)].map((item) => item[1].trim().toUpperCase())
      const typeTags = tags.filter((tag) => TYPE_TAGS.has(tag))
      if (typeTags.length !== 1) fail(lineNo, 'Indica exactamente un tipo, por ejemplo [RESPUESTA CORTA].')
      if (tags.some((tag) => !TYPE_TAGS.has(tag) && !['OBLIGATORIA','OPCIONAL','OTRO'].includes(tag))) {
        fail(lineNo, 'Hay una etiqueta desconocida en la pregunta.')
      }
      if (tags.includes('OBLIGATORIA') && tags.includes('OPCIONAL')) fail(lineNo, 'No combines [OBLIGATORIA] y [OPCIONAL].')
      const type = TYPE_TAGS.get(typeTags[0])
      question = {
        title, type, required: !tags.includes('OPCIONAL'), allowOther: tags.includes('OTRO'),
        options: [], help: '', condition: null, line: lineNo,
      }
      if (question.allowOther && !['single_choice','multiple_choice'].includes(type)) {
        fail(lineNo, '[OTRO] solo se permite en preguntas de selección.')
      }
      continue
    }
    if (line.startsWith('- ')) {
      if (!question || !['single_choice','multiple_choice'].includes(question.type)) {
        fail(lineNo, 'Las opciones con guion solo pueden aparecer debajo de una pregunta de selección.')
      }
      const option = line.slice(2).trim()
      if (!option) fail(lineNo, 'La opción no puede estar vacía.')
      if (question.options.some((item) => slug(item) === slug(option))) fail(lineNo, 'Hay una opción duplicada.')
      question.options.push(option)
      continue
    }
    if (/^Ayuda\s*:/i.test(line)) {
      if (!question) fail(lineNo, 'La ayuda debe pertenecer a una pregunta.')
      question.help = line.replace(/^Ayuda\s*:/i, '').trim()
      continue
    }
    if (/^Mostrar si\s*:/i.test(line)) {
      if (!question) fail(lineNo, 'La condición debe pertenecer a una pregunta.')
      const match = line.match(/^Mostrar si\s*:\s*["“](.+?)["”]\s*=\s*["“](.+?)["”]$/i)
      if (!match) fail(lineNo, 'Usa: Mostrar si: "Pregunta anterior" = "Opción".')
      question.condition = { questionTitle: match[1].trim(), equals: match[2].trim() }
      continue
    }
    fail(lineNo, 'Texto no reconocido. Usa título, descripción, secciones, preguntas, opciones, Ayuda o Mostrar si.')
  }

  finishQuestion()
  if (!form.title) fail(1, 'Falta el título principal.')
  if (!form.sections.length) fail(1, 'Añade al menos una sección con preguntas.')
  if (!questions.length) fail(1, 'Añade al menos una pregunta.')
  const seenIds = new Set()
  for (const item of questions) {
    if (seenIds.has(item.id)) fail(item.line, 'Hay dos preguntas con el mismo título. Diferéncialas para generar identificadores únicos.')
    seenIds.add(item.id)
  }
  for (const item of questions) {
    if (!item.condition) continue
    const controller = questions.find((candidate) => candidate.title === item.condition.questionTitle)
    if (!controller) fail(item.line, `No existe la pregunta condicional "${item.condition.questionTitle}".`)
    const validValues = controller.type === 'yes_no' ? ['Sí','No'] : controller.options
    if (!['single_choice','multiple_choice','yes_no'].includes(controller.type) || !validValues.some((value) => slug(value) === slug(item.condition.equals))) {
      fail(item.line, 'La condición debe referirse a una opción válida de una pregunta de selección o sí/no.')
    }
    if (controller.line >= item.line) fail(item.line, 'La pregunta que controla la condición debe aparecer antes.')
    item.condition.questionId = controller.id
  }
  return form
}

export function validateDiscoveryForm(form) {
  const issues = []
  if (!form || !Array.isArray(form.sections)) return ['El formulario no tiene una estructura válida.']
  for (const section of form.sections) {
    if (!section.title?.trim()) issues.push('Hay una sección sin título.')
    for (const question of section.questions || []) {
      if (!question.title?.trim()) issues.push('Hay una pregunta sin título.')
      if (['single_choice','multiple_choice'].includes(question.type) && (question.options?.length || 0) < 2) {
        issues.push(`"${question.title}" necesita al menos dos opciones.`)
      }
    }
  }
  return issues
}
