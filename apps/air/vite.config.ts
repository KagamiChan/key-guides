import { air } from '@key-guides/air'
import { emitPublication } from '@key-guides/compiler'
import { guideApp } from '@key-guides/web-kit/vite'

export default guideApp(emitPublication('out', air, '../..'), 'sky', 'https://air.moe')
