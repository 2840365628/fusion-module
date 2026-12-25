# @fusion-module/runtime

Framework-agnostic runtime for fusion-module. Loads remote ES modules, manages
their lifecycle, and provides cross-module event/state primitives.

## Install

```bash
pnpm add @fusion-module/runtime @fusion-module/contracts
```

## What's inside

- `activateModule` / `mountModule` / `unmountModule` — lifecycle helpers
- `createModuleEventBus` — pub/sub bus across mounted modules
- `ModuleInstance` — per-mount handle; teardown goes through `handle.unmount()`

## License

MIT
