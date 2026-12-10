# 架构

## 1. 总览

```
iPhone App (Expo / RN)                    Gateway (Hono, Node)                    上游
┌──────────────────────┐   统一 REST 契约   ┌──────────────────────────────┐
│ expo-router 页面      │ ────────────────► │ 路由层 校验/超时/熔断/鉴权      │ ──► 网易云 / QQ / 酷狗酷我（内置适配器）
│ PlayerEngine(1 个播放器)│ ◄──────────────── │ SourceRegistry                 │ ──► MusicFree 插件（vm 沙箱）
│ 队列 Zustand(persist) │    zod 校验响应    │   MusicSourceAdapter ×N        │ ──► LX 脚本（vm 沙箱）
│ 本地曲库 SQLite(Drizzle)│                   │   内存缓存 / 媒体代理 / admin   │ ──► HTTP 订阅
└──────────────────────┘                   └──────────────────────────────┘
```

设计原则：

- **契约先行**：`packages/music-api` 的 zod schema 同时是网关的输出校验、App 的输入校验和测试的依据。
- **插件只在网关跑**：App 永远不执行第三方 JS；接口变化只改网关，不必重新出包。
- **懒解析**：播放地址在播放前才向网关请求，不持久化；403/过期自动重解析一次。
- **可重签的 IPA**：不含付费 entitlement、不含扩展；越狱机走 AppSync，其它设备走签名。

## 2. 目录与职责

| 位置 | 职责 |
|---|---|
| `apps/mobile/app/` | expo-router 文件路由：`(tabs)/` 四个 Tab、`player.tsx` 全屏播放页、`spike.tsx` 音频验证页 |
| `apps/mobile/src/player/` | `PlayerEngine`：单例 expo-audio 播放器、锁屏注册、状态与远程命令事件 |
| `apps/mobile/src/ui/`、`src/i18n/` | 设计 tokens、基础组件、zh-CN / en |
| `apps/gateway/src/sources/types.ts` | `MusicSourceAdapter` 接口 + 每个操作的 zod schema |
| `apps/gateway/src/sources/registry.ts` | 注册表：启停、健康度、熔断（3 次失败开路 60 s，半开探测）、超时、输出校验 |
| `apps/gateway/src/app.ts` | 全部 HTTP 路由、admin 鉴权、错误 → HTTP 状态映射 |
| `packages/music-api` | 领域模型、`SourceError`、`createClient()` |
| `packages/lyrics` | `parseLrc` / `findActiveLineIndex` / `mergeTranslation` |

## 3. 播放核心

- 单个 `AudioPlayer`；队列（跨音源）、随机/循环在 JS 的 Zustand store 中；切歌 = `player.replace(source)`。
- 锁屏：`setActiveForLockScreen(true, metadata, { showNextTrack, showPreviousTrack })`，`interruptionMode: 'doNotMix'`，`shouldPlayInBackground: true`，`UIBackgroundModes: audio`（由 expo-audio 插件写入）。
- 锁屏「上一首 / 下一首」：expo-audio 原生默认关闭单播放器的切歌命令，`patches/expo-audio+58.0.12.patch` 让它把命令作为 `remoteCommand` 事件发给 JS（队列在 JS，原生不自行切歌）。
- 流地址 headers：`AudioSource.headers` 原生支持；播放器无法满足时走网关签名媒体代理（Phase 2）。

## 4. 网关契约（摘要）

| 路径 | 说明 |
|---|---|
| `GET /health` · `GET /sources` | 存活 · 音源描述列表（能力、启停、健康度） |
| `GET /:source/search?q=&type=&page=&limit=` | 搜索（limit 1–100） |
| `GET /:source/tracks?ids=&ids=` | 批量详情 |
| `GET /:source/tracks/:id/stream?quality=` | 懒解析播放地址（含 `headers`、`playability`、`expiresAt`） |
| `GET /:source/tracks/:id/lyrics` · `GET /:source/playlists/:id` | 歌词 · 歌单 |
| `POST /sources/import-sheet { url }` | 依次尝试具备 `importSheet` 能力的音源导入歌单链接 |
| `GET/PATCH/DELETE /admin/sources/:id` · `POST /admin/plugins` · `POST /admin/http-sources` | 管理（`ADMIN_TOKEN`） |

错误体统一 `{ source, code, message }`，code ∈ `BAD_REQUEST | UNAUTHORIZED | NOT_FOUND | UPSTREAM_ERROR | BAD_UPSTREAM | TIMEOUT | UNAVAILABLE | CIRCUIT_OPEN | NETWORK`。

## 5. 数据模型（App，Phase 1 落地）

`tracks`（本地文件与在线曲目统一）· `playlists` · `playlist_tracks` · `favorites` · `play_history` · `lyrics_cache`；设置与队列用 Zustand persist（AsyncStorage）。

## 6. 路线图

| 阶段 | 内容 | 验收 |
|---|---|---|
| 0 | monorepo、Expo App、网关骨架、CI 出包、双通道安装、expo-audio 真机 spike | 同一 IPA 在越狱机与签名路径都能启动；锁屏播放与切歌事件正常 |
| 1 | 本地播放器：DocumentPicker 导入、标签解析、曲库（歌曲/歌手/专辑）、队列、全屏播放页、歌单/收藏/最近播放 | 导入→播放→切歌→杀进程数据保留 |
| 2 | 网关：MusicFree 插件沙箱与管理 API、App 音源注册表与「导入音源」、聚合搜索（分组 + 合并视图）、在线播放、滚动歌词 | 粘贴插件链接 → 搜索 → 播放 → 歌词 |
| 3 | 内置适配器（对照 Beans Music 源码移植）：网易云 → QQ → 酷狗酷我；排行榜 / 推荐歌单；歌单链接导入；跨平台兜底匹配 | 无插件三源可用 |
| 4 | HTTP 订阅（含社区聚合接口预设）、LX 脚本运行器、登录 Cookie、评论、下载、睡眠定时、主题、备份、网关 worker 隔离 | 真机验收清单全过 |

## 7. 参考项目

[Beans Music](reference/beans-music.md)（MIT）：产品结构、平台 API 实现细节、LX 脚本协议与音源导入格式均参考自该项目。
