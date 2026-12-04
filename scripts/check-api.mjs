import { readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { spawnSync } from 'node:child_process'

const roots = ['api', 'api-handlers']
const files = []

function collect(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name)
    if (entry.isDirectory()) collect(path)
    else if (entry.isFile() && path.endsWith('.js')) files.push(path)
  }
}

for (const root of roots) {
  try { collect(root) } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
}

files.sort()
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  if (result.status !== 0) {
    process.stderr.write(result.stderr || result.stdout || 'No se pudo verificar ' + relative(process.cwd(), file) + '\n')
    process.exit(result.status || 1)
  }
}
console.log('Sintaxis verificada en ' + files.length + ' archivos JavaScript de API y handlers.')
