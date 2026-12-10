# 参考项目：Beans Music

> 用途：MelodyHub 的**产品参考**（功能与页面结构）、**适配器实现参考**（网易云 / QQ / 酷狗）、**音源扩展参考**（LX 脚本运行器、音源导入格式）。
> 许可：MIT（可移植代码，需保留版权声明）。内嵌的 Cilicili 模块为 GPL-3.0，**不移植**。

| 项 | 内容 |
|---|---|
| 仓库 | <https://github.com/XIaodou0416/Beans-Music> |
| 本地克隆 | `E:\references\Beans-Music`（浅克隆，独立于 MelodyHub 仓库） |
| 分析样本 | `D:\QQ文件\Beans-2.0.3-iOS 26  27.ipa`（2.0.3，最低 iOS 26.1，Xcode 27） |
| 技术栈 | 纯 SwiftUI，单机 App（平台 API 直接在手机上调用，无网关） |

## 1. 与 MelodyHub 的关系

| 维度 | Beans Music | MelodyHub 决策 |
|---|---|---|
| 架构 | 平台 API 内置于 App，接口变化需重新出包 | 保留**网关 + 可插拔音源**，接口变化只改网关 |
| 平台 | 网易云 / QQ / 酷狗（单机） | 同三平台内置适配器（Phase 3 对照其源码移植到网关）+ 本地 + 插件 |
| 第三方音源 | 「密钥」付费解锁 VIP（灰产路径） | **不采纳**；采纳其「官方地址不可用时跨平台匹配同一首歌」兜底 |
| 音源脚本 | 内置 LX 脚本运行器（JavaScriptCore） | **采纳**：在网关 Node 沙箱实现同类运行器（Phase 4） |
| UI | iOS 26 液态玻璃、Apple Music 式播放页、歌词深度定制 | 作为视觉/交互参考，按 RN 能力裁剪 |
| 系统要求 | iOS 26.1+ | iOS 15+（Expo 58 最低版本），兼容越狱机与签名安装 |

## 2. 产品结构（页面与信息架构）

```
RootView        底部 Tab + 全局 MiniPlayer
├─ DiscoverView 发现：每日推荐 · 排行榜 · 推荐歌单/歌单广场 · 平台切换胶囊 · 下拉刷新 · 页面缓存
├─ SearchView   搜索：歌曲/歌手/专辑 · 即时联想 · 热门搜索榜 · 搜索历史 · 平台切换
├─ LibraryView  音乐库：平台我的歌单（新建/删除/同步）· 本地歌单 · 最近播放
├─ ProfileView  我的：账号登录面板 · 外观 · 播放设置 · 第三方音源 · 备份与恢复 · 更新日志 · 关于
└─ PlayerView   播放页：封面取色 · 歌词视图 · 队列 · 评论 · 歌手主页 · 更多菜单（定时/下载/分享）
```

MelodyHub 对齐后的 Tab（在原计划上增加「发现」语义）：

| MelodyHub Tab | 对应 Beans | 说明 |
|---|---|---|
| 发现 | DiscoverView + SearchView | 聚合搜索 + 热搜 + 榜单/推荐歌单（按启用音源动态生成） |
| 曲库 | LibraryView（本地歌单/最近播放） | 本地音乐 + 本地歌单 + 收藏 + 最近播放 |
| 在线 | LibraryView（平台歌单） | 各音源的歌单 / 排行榜 / 评论 |
| 歌单 | — | 已并入「曲库」，Phase 1 后视情况保留为入口 |
| 设置 | ProfileView | 网关 / 音源管理 / 播放 / 外观 / 备份 |

## 3. 功能清单 → MelodyHub 采纳计划

来源：`FEATURES.md`（82 项）。✅ 采纳　◐ 简化采纳　⊘ 不采纳

| 分组 | 功能 | 决策 | 阶段 |
|---|---|---|---|
| 账号 | 网易云扫码 / 网页 Cookie 登录；QQ 扫码 / 网页 / Cookie；酷狗登录 | ✅ 网关侧 Cookie 配置 + App 内「粘贴 Cookie / 扫码」 | 4 |
| 账号 | 歌单同步、收藏、VIP 标识 | ✅ | 4 |
| 发现 | 每日推荐、排行榜、推荐歌单/歌单广场、平台切换、内容缓存 | ✅ 由 `topLists` / `playlist` 能力驱动，无能力的音源自动隐藏 | 3 |
| 搜索 | 歌曲/歌手/专辑、联想、热搜、历史、跨源合并 | ✅（热搜在网关 `topLists`/`hotSearch` 能力） | 2–3 |
| 音乐库 | 本地歌单（新建/编辑/搜索/批量添加）、最近播放 | ✅ | 1 |
| 播放 | 顺序/单曲/随机、倍速、队列（跳转/删除/清空/插队）、睡眠定时、失败原因提示 | ✅ | 1, 4 |
| 播放 | 锁屏/控制中心/后台、播放历史与计数 | ✅（Phase 0 已验证锁屏） | 0–1 |
| 播放器 | 封面取色（背景/进度条/歌词高亮跟随主色） | ◐ RN 侧用 `expo-image` + 取色库实现 | 4 |
| 播放器 | 上下滑动切歌、圆形旋转封面、自由布局、4 种进度条、DJ 光效 | ◐ 保留滑动切歌 + 旋转封面；自由布局/DJ 光效不做 | 4 |
| 播放器 | 评论（网易云 + QQ，底部指示线上滑） | ✅ 网关增加 `comments` 能力 | 4 |
| 歌词 | 逐行滚动、点击跳转、翻译、偏移校正、字号/行距/对齐/模糊 | ✅ 基础 + 偏移；色盘/3D/发光 ◐ | 2, 4 |
| 外观 | 9 套主题色、浅/深色、壁纸、字体导入、全局样式 | ◐ 主题色 + 深浅色 + 封面背景；壁纸/字体导入延后 | 4 |
| 播放设置 | 5 档音质自动回落 | ✅ `qualities` 协商 | 2 |
| 播放设置 | 免费听歌（第三方音源解锁） | ⊘ 不采纳 | — |
| 播放设置 | 下载 128k/320k 到文件 App | ✅ | 4 |
| 系统 | 配置备份/恢复（JSON 导出导入）、更新日志、免责声明门禁 | ✅ 备份（不含密钥）+ 关于页 | 4 |

**值得借鉴的兜底策略**（`PlayerManager.swift` / `UnblockService.swift`）：

1. 官方地址不可用或仅为试听片段 → 在**其它内置平台**按「歌名 + 歌手 + 时长」匹配同一首歌，优先播放可完整播放的版本（跨平台兜底）。
2. 第三方地址被 CDN 拒绝 → 记住失败域名，切换备用节点重试一次，仍失败则跳过并提示。
3. 解析失败/地址失效 → 自动下一首（可在设置关闭）。
4. 播放前对候选 URL 做轻量可用性校验（HEAD / Range 探测）。

## 4. 平台接入技术参考（Phase 3 移植到网关）

| 文件 | 大小 | 可借鉴内容 |
|---|---|---|
| `NetEaseCrypto.swift` | 11 KB | weapi（AES-CBC + RSA）/ eapi（AES + MD5 digest）加密实现与常量 |
| `NetEaseAPI.swift` | 30 KB | 搜索 / 歌曲详情 / 歌单 / 歌词 / 排行榜 / 每日推荐 / 扫码登录 / Cookie 登录 |
| `QQMusicAPI.swift` | 92 KB | `musicu.fcg` 取 vkey、`sign` 计算、扫码与网页登录、歌单分页、官网 SSR 热门歌单解析、评论 |
| `QQMusicAuth.swift` | 31 KB | QQ 登录态、`musicid` / `qqmusic_key` 等字段处理 |
| `KugouMusicAPI.swift` | 104 KB | 酷狗搜索（需登录态）/ hash 取播放地址 / 歌词 / 歌单 / 登录 |
| `PlayerManager.swift` | 72 KB | 队列、循环模式、恢复、跨平台兜底、CDN 节点切换 |
| `LXScriptSourceRunner.swift` | 36 KB | LX 脚本运行协议（见下） |
| `ThirdPartySourceImportParser.swift` | 19 KB | 音源导入格式解析（见下） |

移植原则：只借鉴**协议细节与请求参数**，用 TypeScript 在网关重写；用录制 fixture 回归；不在 App 内内置任何平台加密。

## 5. LX 音源脚本运行协议（Phase 4 在网关实现）

脚本在 JS 环境中执行，宿主需提供全局对象 `lx`：

```ts
lx.EVENT_NAMES = { request: 'request', inited: 'inited', updateAlert: 'updateAlert' }
lx.env        = { platform, os, device, isMobile }
lx.version    // 宿主版本号
lx.currentScriptInfo = { name, version, rawScript }
lx.utils.buffer  = { from(text, encoding), bufToString(buffer, encoding) }   // encoding: base64 | hex | utf8
lx.utils.crypto  = { md5(text), aesEncrypt(data, mode, key, iv) }           // mode 含 "ecb" 时用 ECB，否则 CBC/PKCS7，key 归一化为 16 字节
lx.on(eventName, handler)      // 脚本注册 lx.EVENT_NAMES.request 处理器
lx.send(eventName, payload)    // 脚本发送 inited：{ status, openDevTools, sources: { wy, tx, kg, ... } }
lx.request(url, options, callback)  // Node 风格 callback(err, response)
//   options: { method, headers, body, timeout(ms), responseType: 'text'|'json' }
//   response: { statusCode, headers, body, bodyText, ok }  —— statusCode >= 400 时 callback(err)
```

宿主调用脚本解析播放地址：

```ts
handler({ action: 'musicUrl', source: 'wy' | 'tx' | 'kg', info: { type: quality /* 128k/320k/flac... */, musicInfo } })
// musicInfo 需同时提供多平台字段：id, songId, musicId, mid/songmid, mediaId/media_mid/strMediaMid, hash, copyrightId, name/songName, singer/artist/artists, source, interval, _types, meta
// 返回：字符串 URL，或对象/数组（宿主在 musicUrl|url|play_url|src|data.url|result.url 等路径中查找）
```

脚本形态：`globalThis.lx.on(...)`、`module.exports = { musicUrl(source, musicInfo, quality) }`、`MusicPlugin.getMusicUrl(...)`、`__beansPlugin.getMusicUrl(...)` 四种入口。Node 侧实现比 iOS 简单得多：`node:vm` + 原生 `fetch`/`Buffer`/`crypto` 即可，无需桥接层。

## 6. 音源导入格式（App「导入音源」需兼容）

`ThirdPartySourceImportParser` 接受的四种输入（MelodyHub 网关 `POST /admin/sources/import` 应同样兼容）：

1. **JSON**：单个对象、数组，或 `{ sources: [...] } / { items: [...] }`。字段：`name|title|sourceName`、`kind|type`（缺省：有 script 则 `script`，否则 `keyword`）、`script|scriptText|code`、`apiUrl|baseURL|baseUrl|url|endpoint` 或 `template`、`urlPath|path`（缺省 `url`，表示响应里播放地址字段路径）、`quality|br`（缺省 `320k`）、`qualities`、`headers`（`apiKey`/`signSalt`/`fingerprint`/`cookie`/`tx_cookie`/`wy_cookie`/`source`）、`enabled`。
2. **完整 LX 脚本**（含 `globalThis.lx` / `EVENT_NAMES.request` / `lx.request`）→ 作为脚本音源执行。
3. **`SERVER_SCRIPT_CONFIG = {...}` / `module.exports = {...}` / `export default {...}`** 中的 JSON 对象。
4. **头注释块**：`/*! @name … @kind … @template … @urlPath … @quality … @headers {…} */`。

社区「聚合接口」约定（kind = `keyword`，即我们的「通用 HTTP API 订阅」预设）：
`{baseUrl}/url?source={source}&songId={id}&quality={quality}`，`source` 取 `wy | tx | kg`。

## 7. 变更记录

- 2026-12-10：首版。基于 IPA 2.0.3 文案（1041 条）、README / FEATURES / 说明、`LXScriptSourceRunner.swift`、`ThirdPartySourceImportParser.swift`。
