import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { currentCertificate, digest, parseJson, verifierInputs } from '../packages/compiler/src/certificate.ts'

const path = 'formal/certified-facts.json'
const { hash: inputs } = verifierInputs('.')
function fresh() {
  if (!existsSync(path)) return false
  try {
    return currentCertificate(parseJson(readFileSync(path, 'utf8')), inputs)
  } catch (error) {
    if (error instanceof SyntaxError) return false
    throw error
  }
}
if (!process.argv.includes('--if-missing') || !fresh()) {
  const file = 'certified-facts.json.' + process.pid + '.tmp'
  execFileSync('lake', ['exe', 'key-guides-verify', '--strict-gaps', '--emit', file], {
    cwd: 'formal',
    stdio: 'inherit',
  })
  if (inputs !== verifierInputs('.').hash) throw Error('Verifier inputs changed during certification')
  const tmp = 'formal/' + file
  const { AIR, Kanon } = parseJson(readFileSync(tmp, 'utf8')) as Record<string, unknown>
  writeFileSync(tmp, JSON.stringify({ schema: 1, inputs, output: digest([AIR, Kanon]), AIR, Kanon }) + '\n')
  renameSync(tmp, path)
}
