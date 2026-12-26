import { kanon } from '@key-guides/kanon'
import { emitPublication } from '@key-guides/compiler'
import { guideApp } from '@key-guides/web-kit/vite'

export default guideApp(emitPublication('out', kanon, '../..'), 'winter', 'https://kanon.moe')
