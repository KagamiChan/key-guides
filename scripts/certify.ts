import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'

if (!process.argv.includes('--if-missing') || !existsSync('formal/certified-facts.json')) {
  execFileSync('lake', ['exe', 'key-guides-verify', '--strict-gaps', '--emit', 'certified-facts.json'], {
    cwd: 'formal',
    stdio: 'inherit',
  })
}
