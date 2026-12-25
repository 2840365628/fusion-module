import type { ModuleContract } from './contract'

/**
 * Callback invoked when a matching event is emitted on {@link ModuleEventBus}.
 *
 * @typeParam T Payload type declared by the subscriber.
 */
export type ModuleEventHandler<T = unknown> = (payload: T) => void

/**
 * Page-level publish/subscribe bus shared by the host and mounted modules.
 *
 * The runtime supplies a factory; the host decides whether to place an instance
 * on {@link ModuleRuntimeContext.event}.
 */
export interface ModuleEventBus {
  /**
   * Dispatch `type` to current subscribers.
   *
   * Delivery is synchronous in the runtime implementation. `payload` is optional
   * so events may be emitted without data.
   *
   * @typeParam T Payload type declared by the emitter.
   * @param type Event name. Prefer a `domain:action` form such as `patient:selected`.
   * @param payload Optional event data.
   */
  emit<T = unknown>(type: string, payload?: T): void

  /**
   * Subscribe to `type`.
   *
   * @typeParam T Payload type declared by the subscriber.
   * @param type Event name to listen for.
   * @param handler Callback invoked with the emitted payload.
   * @returns Unsubscribe function. Call it during teardown to avoid leaking handlers.
   */
  on<T = unknown>(type: string, handler: ModuleEventHandler<T>): () => void
}

/**
 * Page-level key-value store shared by the host and mounted modules.
 *
 * The runtime supplies a factory; the host decides whether to place an instance
 * on {@link ModuleRuntimeContext.state}. Keys should be namespaced by module or
 * business domain to avoid collisions.
 */
export interface ModuleState {
  /**
   * Read the current value for `key`.
   *
   * @typeParam T Expected value type.
   * @returns The stored value, or `undefined` when the key is absent.
   */
  get<T = unknown>(key: string): T | undefined

  /**
   * Write `value` to `key`, replacing any previous value.
   *
   * @typeParam T Value type.
   */
  set<T = unknown>(key: string, value: T): void

  /**
   * Remove `key` from the store. No-op when the key is already absent.
   */
  delete(key: string): void

  /**
   * Remove every key from the store.
   */
  clear(): void

  /**
   * Subscribe to changes of a single key.
   *
   * The runtime implementation notifies only when the next value is not
   * `Object.is`-equal to the previous one. The handler is not called immediately
   * with the current value.
   *
   * @typeParam T Expected value type.
   * @param key Key to observe.
   * @param handler Receives the next value and the previous value. Either may be
   * `undefined` when the key is missing.
   * @returns Unsubscribe function.
   */
  subscribe<T = unknown>(
    key: string,
    handler: (value: T | undefined, oldValue: T | undefined) => void,
  ): () => void
}

/**
 * Host capabilities injected into a module at mount time.
 *
 * Protocol fields are optional. Hosts commonly extend this interface through
 * declaration merging to add business fields such as the HTTP client or user
 * profile. The runtime forwards the object as-is and does not fill defaults.
 */
export interface ModuleRuntimeContext {
  /**
   * Free-form host configuration bag.
   */
  config?: Record<string, unknown>

  /**
   * Shared event bus for host ↔ module and module ↔ module messages.
   */
  event?: ModuleEventBus

  /**
   * Shared key-value state for host ↔ module and module ↔ module data.
   */
  state?: ModuleState

  /**
   * Marks that the current mount is running in preview mode.
   *
   * This is a runtime context flag. It is independent of {@link ModuleManifest.preview}.
   */
  preview?: boolean
}

/**
 * Handle for a single mount.
 * Each successful {@link RemoteModule.mount} may create an independent instance.
 * Calling {@link RemoteModuleHandle.unmount} disposes only that instance.
 */
export interface RemoteModuleHandle {
  /**
   * Unmount this instance and release the resources created by the matching mount.
   */
  unmount(): void | Promise<void>
}

/**
 * Default export contract of a remote module entry.
 *
 * The module definition is a singleton per entry URL. Mount instances are not:
 * the same definition may be mounted more than once on a page.
 */
export interface RemoteModule {
  /**
   * Mount the module into `container` with the host-provided `context`.
   *
   * New modules must return a {@link RemoteModuleHandle} for this mount.
   * Returning `void` is legacy and kept only for compatibility with older modules.
   * The runtime falls back to {@link RemoteModule.unmount} when no handle is returned.
   *
   * @param container DOM node that receives the module UI.
   * @param context Host capabilities injected into the module.
   * @returns A handle for this mount, or `void` for legacy modules.
   */
  mount(
    container: HTMLElement,
    context: ModuleRuntimeContext,
  ): void | RemoteModuleHandle | Promise<void | RemoteModuleHandle>

  /**
   * Tear down mounts owned by this module definition.
   *
   * @deprecated Use the {@link RemoteModuleHandle} returned by {@link RemoteModule.mount}.
   * This method is retained so older hosts and runtimes can still unmount modules.
   * New runtimes prefer `handle.unmount()` and call this only as a fallback.
   */
  unmount(): void | Promise<void>
}

/**
 * Author-maintained module metadata written in `src/manifest.ts`.
 *
 * The manifest plugin copies these fields into `manifest.json` and then adds
 * build-derived fields to produce a full {@link ModuleManifest}.
 */
export interface ModuleManifestMeta {
  /**
   * Stable module identifier. Must match the module directory name so local
   * development loading can resolve the module by folder.
   */
  code: string

  /**
   * Human-readable display name.
   */
  name: string

  /**
   * Module version. Bump this when publishing a new build.
   */
  version: string

  /**
   * Runtime family identifier. The current Vue ESM pipeline uses `vue-esm-app`.
   */
  runtime: string

  /**
   * Human-readable summary of what this module does.
   * Optional so manifests built before this field was added remain valid.
   */
  description?: string
}

/**
 * Full module descriptor consumed by hosts and the runtime.
 *
 * Combines author metadata with artifact locations and optional capability data.
 * The runtime loader reads only {@link ModuleManifest.entry} and
 * {@link ModuleManifest.style}; the remaining fields are for host-side display,
 * validation, or routing.
 */
export interface ModuleManifest extends ModuleManifestMeta {
  /**
   * Module ESM entry URL or path. The runtime loads it with `import(entry)`,
   * so the value must be resolvable by the browser.
   */
  entry: string

  /**
   * Optional stylesheet URL or path. When present, the runtime injects it as a
   * `<link rel="stylesheet">` before importing {@link ModuleManifest.entry}.
   */
  style?: string

  /**
   * Capability contract describing shared state keys and events.
   * Omitted by modules built before this field was added.
   */
  contract?: ModuleContract

  /**
   * Marks a preview build of the module.
   * Written only when the manifest plugin is configured with `preview: true`.
   */
  preview?: boolean
}
