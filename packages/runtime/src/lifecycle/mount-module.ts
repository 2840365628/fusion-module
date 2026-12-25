import type { ModuleManifest, ModuleRuntimeContext } from '@fusion-module/contracts'
import type { ModuleInstance } from '../module-instance'
import { loadStyle } from '../loader/load-style'
import { loadRemoteModule } from '../loader/load-remote-module'
import { activateModule } from './activate-module'

export interface MountModuleOptions {
  manifest: ModuleManifest
  container: HTMLElement
  context: ModuleRuntimeContext
}

export const mountModule = async (options: MountModuleOptions): Promise<ModuleInstance> => {
  const { container, context, manifest } = options

  await loadStyle(manifest.style)

  const remoteModule = await loadRemoteModule(manifest.entry)

  return activateModule({
    remoteModule,
    container,
    context,
    manifest,
  })
}
