import path from 'node:path'
import { paraglideVitePlugin, type CompilerOptions } from '@inlang/paraglide-js'

export function uiOptions(projectDir = import.meta.dirname): CompilerOptions {
  return {
    project: path.resolve(projectDir, 'project.inlang'),
    outdir: path.resolve(projectDir, 'src/paraglide'),
    outputStructure: 'locale-modules',
    strategy: ['baseLocale'],
    emitTsDeclarations: true,
  }
}
export function guideParaglide(projectDir?: string) {
  return paraglideVitePlugin(uiOptions(projectDir))
}
