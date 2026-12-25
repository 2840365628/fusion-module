/**
 * Optional capability declaration for a module.
 *
 * Describes how the module participates in shared {@link ModuleState} keys and
 * {@link ModuleEventBus} events. Hosts may use this for validation or display.
 * The runtime loader does not consume it.
 */
export interface ModuleContract {
  /**
   * Shared-state keys this module writes through `ModuleState.set`.
   */
  provides?: string[]

  /**
   * Shared-state keys this module needs in order to work.
   * When no mounted module provides a required key, the host may treat this
   * module as unable to function.
   */
  requires?: string[]

  /**
   * Shared-state keys this module can use when present.
   * Absence of these keys does not prevent the module from working.
   */
  optional?: string[]

  /**
   * Event names this module emits through `ModuleEventBus.emit`.
   * Prefer a `domain:action` form such as `patient:selected`.
   */
  emits?: string[]

  /**
   * Event names this module listens for through `ModuleEventBus.on`.
   * Prefer a `domain:action` form such as `patient:selected`.
   */
  listens?: string[]
}
