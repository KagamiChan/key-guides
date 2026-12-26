import { emitPublication } from '@key-guides/compiler'
import { air } from '@key-guides/air'
import { kanon } from '@key-guides/kanon'
for (const policy of [air, kanon]) console.log(emitPublication(process.argv[2] ?? 'out/publications', policy))
