# @fusion-module/contracts 实现说明

协议层。整包只有类型文件，**不包含任何可执行代码**，构建产物（tsup，ESM）中仅有类型声明与一条空的重导出。

```
packages/contracts/src/
├── index.ts     # export * from './module' / './contract'
├── module.ts    # 模块协议、manifest、运行时上下文
└── contract.ts  # ModuleContract 能力契约
```

`package.json` 关键事实：无 dependencies、无 peerDependencies、`"sideEffects": false`。所有下游包以 `import type` 引用本包，因此它在下游的运行时产物中**完全消失**，只在编译期起作用。

以下逐一说明 `module.ts` 中的每个导出。

## `ModuleEventHandler<T>`

```ts
export type ModuleEventHandler<T = unknown> = (payload: T) => void
```

事件处理器函数类型。单参数 `payload`，无返回值。泛型 `T` 默认 `unknown`，由 `ModuleEventBus.on` 的调用方指定。它是 `ModuleEventBus` 与 runtime 中 `createModuleEventBus` 内部 `Map<string, Set<ModuleEventHandler>>` 共用的原子类型。

## `ModuleEventBus`

```ts
export interface ModuleEventBus {
  emit<T = unknown>(type: string, payload?: T): void
  on<T = unknown>(type: string, handler: ModuleEventHandler<T>): () => void
}
```

事件总线协议，只规定两个方法：

- `emit(type, payload?)`：同步派发。`payload` 可选——协议层面允许无载荷事件。
- `on(type, handler)`：订阅，**返回值是取消订阅函数** `() => void`。协议刻意不提供 `off(type, handler)` 形式，退订只能通过持有返回的函数完成，从而避免"用不同函数引用退订失败"的经典问题。

泛型 `T` 标注在**方法级**而非接口级：同一条总线上不同 `type` 可以携带不同载荷类型，类型安全由调用点自行声明。

运行时实现见 [`createModuleEventBus`](/runtime/event-bus)。

## `ModuleState`

```ts
export interface ModuleState {
  get<T = unknown>(key: string): T | undefined
  set<T = unknown>(key: string, value: T): void
  delete(key: string): void
  clear(): void
  subscribe<T = unknown>(
    key: string,
    handler: (value: T | undefined, oldValue: T | undefined) => void,
  ): () => void
}
```

字符串键值状态容器协议：

- `get(key)`：读取，键不存在时返回 `undefined`（类型上体现为 `T | undefined`）。
- `set(key, value)`：写入或覆盖。
- `delete(key)`：删除单键。
- `clear()`：清空全部键。
- `subscribe(key, handler)`：**按键订阅**变更。handler 收到 `(value, oldValue)` 两个参数，均可能为 `undefined`（键被删除或此前不存在）。与 `on` 一致，返回取消订阅函数。

协议不规定通知时机（同步/异步）、判等策略（深/浅），这些是实现细节——runtime 的实现（[`createModuleState`](/runtime/store)）采用同步通知 + `Object.is` 浅判等。

## `ModuleRuntimeContext`

```ts
export interface ModuleRuntimeContext {
  config?: Record<string, unknown>
  event?: ModuleEventBus
  state?: ModuleState
}
```

宿主注入给远程模块的运行时上下文。**三个字段全部可选**——这是协议的核心宽容性设计：

- `config`：任意配置字典，类型仅约束为 `Record<string, unknown>`。
- `event`：满足 `ModuleEventBus` 协议的事件总线实例。
- `state`：满足 `ModuleState` 协议的状态容器实例。

由于是 interface，宿主可以通过声明合并或直接扩展子类型附加任意字段（如 http 客户端等），协议层不限制额外属性。runtime 与 runtime-vue 对该对象的处理都是**不透明透传**：不读取字段、不做默认值合并（runtime-vue 仅在未传时用 `{}` 兜底）。

## `RemoteModuleHandle`

```ts
export interface RemoteModuleHandle {
  unmount(): void | Promise<void>
}
```

一次成功 `mount` 产生的挂载句柄。`unmount()` 只销毁这一次挂载，不影响同一模块定义的其他实例。

## `RemoteModule`

```ts
export interface RemoteModule {
  mount(
    container: HTMLElement,
    context: ModuleRuntimeContext,
  ): void | RemoteModuleHandle | Promise<void | RemoteModuleHandle>
  /** @deprecated Use the handle returned by mount. */
  unmount(): void | Promise<void>
}
```

远程模块的生命周期协议，即模块 entry 的**默认导出**必须满足的形状：

- `mount(container, context)`：模块把自己渲染进 `container`。新模块应返回 [`RemoteModuleHandle`](#remotemodulehandle)；返回 `void` 是旧模块兼容写法。运行时统一 `await`，因此同步/异步实现等价。
- `unmount()`：**已弃用**。旧宿主/旧运行时仍会调用它，语义是销毁该模块定义当前的全部挂载。新运行时优先使用 `mount` 返回的 `handle.unmount()`，仅在旧模块未返回 handle 时回退到这里。

模块定义按 entry 单例加载；挂载实例不是单例，同一模块可以在同一页面挂载多次。运行时对该协议的结构校验（duck typing：`mount`/`unmount` 均为函数）实现在 [`loadRemoteModule.isRemoteModule`](/runtime/loader#isremotemodule)。

## `ModuleManifestMeta`

```ts
export interface ModuleManifestMeta {
  code: string
  name: string
  version: string
  runtime: string
  description?: string
}
```

manifest 的**元信息子集**，由模块作者在 `src/manifest.ts` 中维护：

- `code`：模块唯一标识，运行时以它定位模块。
- `name`：人类可读名称。
- `version`：模块版本。
- `runtime`：模块所属运行时/技术栈标识。
- `description`（可选）：模块用途说明，供门户列表、模块市场等展示。旧模块没有该字段时按空描述处理。运行时加载不消费它。

把元信息独立成接口的原因是构建期协作：`vite-plugin-module-manifest` 的选项只要求用户提供 `ModuleManifestMeta`（人工维护的部分），产物路径字段（机器可推导的部分）由插件补全成完整 `ModuleManifest`。

## `ModuleContract`

```ts
export interface ModuleContract {
  provides?: string[]
  requires?: string[]
  optional?: string[]
  emits?: string[]
  listens?: string[]
}
```

模块能力契约，描述它与共享状态、事件总线的约定。全部字段可选：

- `provides`：本模块会写入 `ModuleState` 的 key。
- `requires`：本模块正常工作所必需的共享状态 key；没有提供者时宿主可判定该模块无法工作。
- `optional`：有则使用、没有也不影响工作的共享状态 key。
- `emits`：本模块会通过 `ModuleEventBus.emit` 发出的事件。
- `listens`：本模块会通过 `ModuleEventBus.on` 监听的事件。

事件名建议使用「域:动作」格式，如 `patient:selected`。契约由模块作者手写，manifest 插件在构建时做基本检查，只警告不中断。**运行时加载不消费该字段**，由宿主或门户自行用于校验与展示。

## `ModuleManifest`

```ts
export interface ModuleManifest extends ModuleManifestMeta {
  entry: string
  style?: string
  contract?: ModuleContract
  preview?: boolean
}
```

完整模块描述 = 元信息 + 产物定位 + 可选能力声明：

- `entry`（必填）：模块 ESM 入口的 URL/路径，最终被 runtime 以 `import(entry)` 加载，因此必须是浏览器可解析的地址。
- `style`（可选）：独立样式文件地址，存在时由 runtime 在 import entry **之前**以 `<link rel="stylesheet">` 注入。
- `contract`（可选）：能力契约。插件在配置了 `contract` 时原样写入；旧模块没有该字段。运行时不消费。
- `preview`（可选）：预览构建标记。插件在 `preview: true` 时写入 `preview: true`；未开启时不写该字段。运行时不消费，由宿主自行识别预览包。它与 `ModuleRuntimeContext.preview` 不是同一个字段。

该类型是全仓库的协作枢纽：manifest 插件按它生成 JSON（[实现](/vite-plugin-module-manifest)），`mountModule` 按它消费（[实现](/runtime/lifecycle#mountmodule)），`RemoteModuleSlot` 的 `resolveManifest` prop 按它约束返回值（[实现](/runtime-vue/remote-module-slot)）。

## `index.ts`

```ts
export * from './module'
export * from './contract'
```

唯一作用是聚合导出，使包入口 `@fusion-module/contracts` 暴露全部协议类型。
