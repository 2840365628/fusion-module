# @fusion-module/contracts

Protocol contracts and shared type definitions for fusion-module. **Types only,
no runtime code.**

## Install

```bash
pnpm add @fusion-module/contracts
```

## What's inside

- `ModuleManifest` / `ModuleManifestMeta` — describe a remote module, including optional `description`
- `ModuleContract` — optional capability contract written into the manifest
- `ModuleRuntimeContext` — runtime context passed to mounted modules
- `RemoteModule` / `RemoteModuleHandle` — the mount contract every remote module exports; `mount` should return a per-instance handle
- `ModuleEventBus` / `ModuleState` — pub/sub and key-value state interfaces

## Extending types

Use TypeScript [declaration merging](https://www.typescriptlang.org/docs/handbook/declaration-merging.html)
to add project-specific fields:

```ts
declare module '@fusion-module/contracts' {
  interface ModuleRuntimeContext {
    axios?: AxiosInstance
    userInfo?: MyUserType
  }

  interface ModuleManifestMeta {
    placement?: { defaultSize?: { w: number; h: number } }
  }
}
```

## License

MIT
