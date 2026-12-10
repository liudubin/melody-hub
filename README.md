# MelodyHub

iOS 多音源聚合音乐播放器：**本地音乐 + 内置音源（网易云 / QQ 音乐 / 酷狗酷我）+ 可导入的第三方音源（MusicFree 插件 / LX 脚本 / HTTP 订阅）**，由 [React Native + Expo](apps/mobile) 构建的 App 与一个 [Hono 网关](apps/gateway) 组成。

> 仅供个人学习与自用。音乐版权归各平台所有，不分发、不内置他人账号凭证、不绕过付费限制。

## 仓库结构

```
apps/
  mobile/      Expo App（expo-router · TypeScript · expo-audio）  ios/ 由 prebuild 生成，不入库
  gateway/     Hono 网关：统一 REST 契约、内置适配器、插件沙箱、熔断/超时、管理端点
packages/
  music-api/   前后端共享契约：zod schema + 类型 + 类型安全的 fetch 客户端
  lyrics/      零依赖 LRC 解析（时间轴、翻译合并、当前行查找）
patches/       expo-audio 补丁（锁屏上一首/下一首 → JS 事件）
scripts/       iOS 出包（ad-hoc / 证书签名）与 USB 安装脚本
docs/          架构 · CI · 越狱安装 · 签名安装 · 决策记录 · 参考项目分析
```

## 快速开始（Windows 开发机）

```bash
npm install              # 安装所有 workspace，postinstall 自动应用 patches/
npm run gateway          # 网关 http://0.0.0.0:3000（手机走局域网访问）
npm run mobile:go        # Expo Go 预览（日常 UI 迭代）
npm run mobile           # 连接 dev build（expo start --dev-client）
npm run typecheck        # tsc --noEmit（全部 workspace）
npm test                 # vitest（契约 / LRC / 网关）
```

出包与安装见 [docs/ci-build.md](docs/ci-build.md)、[docs/install-jailbreak.md](docs/install-jailbreak.md)、[docs/install-signed.md](docs/install-signed.md)。

## 当前状态

| 阶段 | 内容 | 状态 |
|---|---|---|
| 0 | 脚手架、CI 出包、双通道安装、expo-audio 真机验证 | 进行中（代码完成，待首次云端出包 + 真机验收） |
| 1 | 本地播放器（导入 / 标签 / 曲库 / 队列 / 歌单） | 未开始 |
| 2 | 网关 + MusicFree 插件主机 + 聚合搜索 / 在线播放 / 歌词 | 未开始 |
| 3 | 内置适配器（网易云 → QQ → 酷狗酷我）、合并视图、歌单导入 | 未开始 |
| 4 | HTTP 订阅 + LX 脚本运行器、登录、下载、打磨 | 未开始 |

详见 [docs/architecture.md](docs/architecture.md#路线图) 与 [docs/decisions.md](docs/decisions.md)。
