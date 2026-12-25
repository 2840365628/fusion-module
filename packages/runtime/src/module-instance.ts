import type {
  ModuleManifest,
  ModuleRuntimeContext,
  RemoteModule,
  RemoteModuleHandle,
} from '@fusion-module/contracts'

/**
 * Snapshot of one successful mount.
 *
 * {@link ModuleInstance.handle} owns teardown for this mount only.
 */
export interface ModuleInstance {
  manifest: ModuleManifest
  remoteModule: RemoteModule
  container: HTMLElement
  context: ModuleRuntimeContext
  handle: RemoteModuleHandle
}
