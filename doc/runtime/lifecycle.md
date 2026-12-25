# 生命周期实现（lifecycle/ 与 module-instance.ts）

生命周期层是 runtime 的对外编排入口，由四个文件组成：`module-instance.ts`（实例类型）、`lifecycle/activate-module.ts`（挂载并归一化 handle）、`lifecycle/mount-module.ts`（装载）、`lifecycle/unmount-module.ts`（卸载）。

模块定义按 entry 单例加载；每次成功挂载产生独立的 `ModuleInstance`。同页多次挂载同一模块时，卸载只作用于对应实例的 `handle`。

## `ModuleInstance`

```ts
// module-instance.ts
import type {
  ModuleManifest,
  ModuleRuntimeContext,
  RemoteModule,
  RemoteModuleHandle,
} from '@fusion-module/contracts'

export interface ModuleInstance {
  manifest: ModuleManifest
  remoteModule: RemoteModule
  container: HTMLElement
  context: ModuleRuntimeContext
  handle: RemoteModuleHandle
}
```

一次**成功挂载**的完整快照。前四个字段分别是挂载时使用的 manifest、加载得到的模块对象、挂载目标容器、注入的上下文；`handle` 负责这一次挂载的销毁。它是 `mountModule` / `activateModule` 的返回值类型与 `unmountModule` 的入参类型。

设计要点：

- 这是纯数据接口，**没有方法**。卸载逻辑放在独立函数 `unmountModule` 而非实例方法上，保持数据与行为分离。
- `unmountModule` 只调用 `handle.unmount()`。`handle` 在激活阶段已经归一化：新模块用 `mount` 的返回值，旧模块回退到 `remoteModule.unmount()`。
- 文件本身仅含 `import type` 与 interface，编译后为空模块。

## `ActivateModuleOptions`

```ts
export interface ActivateModuleOptions {
  remoteModule: RemoteModule
  container: HTMLElement
  context: ModuleRuntimeContext
  manifest: ModuleManifest
}
```

`activateModule` 的入参。此时模块定义已经加载完成，本层只负责调用 `mount` 并构造实例。`RemoteModuleSlot` 的 `loadModule` 旁路也走这个入口，避免 Slot 自己拼装 handle。

## `activateModule(options: ActivateModuleOptions): Promise<ModuleInstance>`

```ts
export const activateModule = async (options: ActivateModuleOptions) => {
  const { remoteModule, container, context, manifest } = options
  const mountResult = await remoteModule.mount(container, context)
  const handle = resolveMountHandle(remoteModule, mountResult)

  return { manifest, remoteModule, container, context, handle }
}
```

挂载归一化入口：

① **执行模块挂载**：调用 `mount(container, context)` 并 await。`context` **原样传递**，运行时不注入、不合并任何默认能力。

② **归一化 handle**：若返回值是带 `unmount` 函数的对象，直接作为本次挂载句柄；若返回 `void`（旧模块），则生成 fallback handle，其 `unmount` 调用 `remoteModule.unmount()`。

③ **返回实例**：把入参与 handle 打包为 `ModuleInstance`。

## `MountModuleOptions`

```ts
export interface MountModuleOptions {
  manifest: ModuleManifest
  container: HTMLElement
  context: ModuleRuntimeContext
}
```

`mountModule` 的入参对象。三个字段均必填（注意 `context` 在此层必填，可选性兜底是 runtime-vue 层用 `props.context || {}` 做的）。`manifest` 中真正被消费的字段只有 `entry` 与 `style`；`code`/`name`/`version`/`runtime`/`description`/`contract`/`preview` 在装载过程中不被读取，仅随实例透传。

## `mountModule(options: MountModuleOptions): Promise<ModuleInstance>`

```ts
export const mountModule = async (options: MountModuleOptions) => {
  const { container, context, manifest } = options

  await loadStyle(manifest.style)
  const remoteModule = await loadRemoteModule(manifest.entry)

  return activateModule({ remoteModule, container, context, manifest })
}
```

装载编排器，串行执行三步：

① **样式先行**：`await loadStyle(manifest.style)`。`style` 可选，`loadStyle` 对 `undefined` 直接返回（见 [loader](/runtime/loader#loadstyle)）。样式放在 import 之前且被 await，保证模块 `mount` 执行、首帧渲染时其样式已生效，避免 FOUC。样式加载失败会使整个 `mountModule` reject——样式被视为模块产物的硬依赖。

② **加载模块**：`await loadRemoteModule(manifest.entry)`，得到经结构校验的 `RemoteModule`（默认导出）。该步骤带 Promise 缓存，同 entry 重复装载不重复 import（见 [loader](/runtime/loader#loadremotemodule)）。缓存的是模块定义，不是挂载实例。

③ **激活挂载**：委托 [`activateModule`](#activatemoduleactivatemoduleoptions-promisemoduleinstance) 调用 `mount`、归一化 handle、返回 `ModuleInstance`。

错误语义：任意一步 reject 都会使 `mountModule` reject，**没有内部 try/catch、没有部分回滚**——例如挂载失败时，样式与模块缓存仍保留（它们本就设计为跨实例共享），但不会产生 `ModuleInstance`。调用方（如 RemoteModuleSlot）负责失败后的容器清理。

并发语义：函数本身无锁、无去重。同一 container 上并发调用 `mountModule` 会导致两个模块先后挂进同一容器——防止这种情况是上层的职责（runtime-vue 用串行队列 + 版本号实现，见 [RemoteModuleSlot](/runtime-vue/remote-module-slot)）。不同 container 上挂载同一模块定义是允许的，前提是模块每次 `mount` 返回独立 handle。

## `unmountModule(instance: ModuleInstance): Promise<void>`

```ts
export const unmountModule = async (instance: ModuleInstance) => {
  if (!instance) {
    throw new Error('Module instance is required')
  }
  await instance.handle.unmount()
}
```

① **空值防御**：TypeScript 类型上 `instance` 必传，此处是针对 JS 调用方/类型断言漏洞的运行时防御。

② **按实例卸载**：调用本次挂载的 `handle.unmount()` 并 await。新模块只销毁对应实例；旧模块的 fallback handle 会走到已弃用的 `remoteModule.unmount()`。

边界明确：`unmountModule` **不清理容器 DOM、不卸载样式 `<link>`、不清除模块缓存**：

- 容器清理由上层负责（Slot 在 `cleanup` 中调用 `replaceChildren()`），因为容器属于宿主 DOM。
- 样式与模块缓存有意保留：同一模块再次挂载时直接复用，卸载不应使共享缓存失效。
- 若 handle 的 `unmount` 抛错，错误向上传播，调用方决定是否继续清理容器。

## 装载/卸载与上层的分工总表

| 动作 | runtime（本层） | runtime-vue（上层 Slot） |
|---|---|---|
| 解析 moduleCode → manifest | 不涉及 | `resolveManifest` prop |
| 样式注入 | `loadStyle` | — |
| 动态 import + 校验 | `loadRemoteModule` | —（`loadModule` 模式下由宿主替代） |
| 调用模块 `mount` 并归一化 handle | `activateModule`（`mountModule` 加载后也会进入这里） | `loadModule` 模式下直接调用 `activateModule` |
| 竞态/串行控制 | 无 | `loadVersion` + `loadQueue` + `disposed` |
| 按实例卸载 | `unmountModule` → `handle.unmount()` | 经 `cleanup` 调用本层 |
| 容器 DOM 清空 | 不做 | `replaceChildren()` |
| 加载状态 UI | 不涉及 | `loadStatus` 状态机 |
