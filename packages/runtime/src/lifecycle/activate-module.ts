import type {
  ModuleManifest,
  ModuleRuntimeContext,
  RemoteModule,
  RemoteModuleHandle,
} from '@fusion-module/contracts'
import type { ModuleInstance } from '../module-instance'

export interface ActivateModuleOptions {
  remoteModule: RemoteModule
  container: HTMLElement
  context: ModuleRuntimeContext
  manifest: ModuleManifest
}

const isRemoteModuleHandle = (value: unknown): value is RemoteModuleHandle => {
  if (!value || typeof value !== 'object') return false

  return typeof (value as RemoteModuleHandle).unmount === 'function'
}

/**
 * Normalize a mount result into a per-instance handle.
 *
 * Legacy modules return `void`; their teardown falls back to {@link RemoteModule.unmount}.
 */
const resolveMountHandle = (
  remoteModule: RemoteModule,
  mountResult: void | RemoteModuleHandle,
): RemoteModuleHandle => {
  if (isRemoteModuleHandle(mountResult)) {
    return mountResult
  }

  return {
    unmount: () => remoteModule.unmount(),
  }
}

/**
 * Mount an already loaded module definition and return a per-mount instance.
 *
 * Used by both manifest loading and the Vue `loadModule` bypass.
 */
export const activateModule = async (options: ActivateModuleOptions): Promise<ModuleInstance> => {
  const { remoteModule, container, context, manifest } = options
  const mountResult = await remoteModule.mount(container, context)
  const handle = resolveMountHandle(remoteModule, mountResult)

  return {
    manifest,
    remoteModule,
    container,
    context,
    handle,
  }
}
