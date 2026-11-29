/**
 * Feature flags.
 *
 * There is exactly one, and it does exactly one thing: reveal the control
 * that switches which configured machine is running. It gates *visibility of
 * a control*, not behaviour — the engine can already run either machine, and
 * no code anywhere branches on `if (fiveReels)`. Turning the flag off hides
 * the switch; it does not disable a feature, because the feature is
 * configuration.
 *
 * That distinction is the point. A flag that leaks into rendering and domain
 * logic as scattered conditionals is how a codebase rots; a flag that selects
 * whether an affordance is offered is just a setting.
 *
 * Default: on in development so it is there to demonstrate, off in a packaged
 * build unless VITE_EXTENDED_MODE=true is set at build time.
 */
export const FEATURES = {
  /** Show the machine switch in the top-right corner */
  configurationSwitch: import.meta.env.DEV || import.meta.env.VITE_EXTENDED_MODE === 'true'
} as const
