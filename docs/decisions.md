# 决策记录

格式：`D#` 日期 · 决策 · 理由 · 替代方案。

## D1 · 2026-12-10 · 仅 iOS，React Native + Expo（TypeScript）
用户目标平台为 iOS（越狱机 17.1.1）+ 高版本签名安装。Expo 让 Windows 机器可完成全部开发，CI 只负责出包。
替代：Tauri 2（iOS 支持过新）、Flutter（需装 SDK，出包依赖云构建）、Swift 原生（无法在 Windows 开发）。

## D2 · 2026-12-10 · npm workspaces
本机已有 npm 11，零额外安装；Expo CLI 对 npm workspaces 的 monorepo 支持完整。替代：pnpm（更省磁盘，但需额外安装）。

## D3 · 2026-12-10 · 播放引擎 = expo-audio 单播放器 + 小补丁
真机可在 Expo Go 中先验证；expo-audio 58 已原生支持后台播放、锁屏元数据与播放/暂停/拖动。
单 `AudioPlayer` 默认关闭锁屏切歌命令（`supportsNextTrack` 协议默认 false），`AudioPlaylist` 的切歌在原生完成、无法懒解析流地址。
因此打补丁（`patches/expo-audio+58.0.12.patch`）：原生只上报 `remoteCommand`，队列与切歌逻辑留在 JS。
替代：react-native-track-player（Expo Go 不可用，需 dev build 才能验证任何东西）。

## D4 · 2026-12-10 · 在线音源经自建网关，插件只在网关执行
无开发者账号时每次重新出包成本极高；接口变化必须在服务端热修。App 不执行第三方 JS，减少沙箱与安全面。
替代：接口实现内置于 App（Beans Music 的做法，接口一变就得重新出包）。

## D5 · 2026-12-10 · 契约用 zod 定义于 `packages/music-api`
同一份 schema 同时做网关输出校验、App 输入校验与 fixture 测试；类型自动推导，避免前后端漂移。
替代：OpenAPI 生成（工具链更重，单人项目收益有限）。

## D6 · 2026-12-10 · CNG + GitHub Actions 出 ad-hoc IPA，双通道安装
`ios/` 不入库；CI 产物不含付费 entitlement 与扩展，可被 AppSync、Sidelloadly、AltStore、证书签名统一消费。
替代：EAS（需付费账号才能出真机包）、TrollStore（不支持 iOS 17.1.1）。

## D7 · 2026-12-10 · `SourceId` 为动态字符串；`Track.extra` 透传音源私有数据；`StreamInfo.headers`
音源可在运行时增减；插件需要的原始 musicItem 对 App 不透明；部分音源必须带 Referer/UA 才能播放。

## D8 · 2026-12-10 · 以 Beans Music（MIT）为产品与技术参考
用户提供了 Beans Music IPA；分析后确认其为开源 SwiftUI 三平台聚合播放器。采纳：页面结构与功能面对齐、网易云/QQ/酷狗适配器对照其源码移植到网关、借鉴跨平台兜底策略。
不采纳：「第三方音源密钥」付费解锁 VIP（灰产路径，与 MelodyHub 非目标冲突）。
详见 [reference/beans-music.md](reference/beans-music.md)。

## D9 · 2026-12-10 · 插件格式：MusicFree 插件 + 通用 HTTP 订阅 + LX 脚本
用户重新考虑后加入 LX 音源脚本；Node 侧实现 `lx.request/on/send` 协议比 iOS 简单（原生 fetch/Buffer/crypto）。
导入格式兼容 Beans 的四类输入（JSON / 完整 LX 脚本 / `SERVER_SCRIPT_CONFIG` / 头注释）。

## D10 · 2026-12-10 · 日常迭代用 Expo Go + dev build
Expo Go 看纯 JS 的 UI 改动；dev build（expo-dev-client）验证原生行为并热更新；仅原生依赖变化时重新出包。

**真机实测补充（iOS 17.1.1，Expo Go 58.0.8）**：Expo Go 自身没有后台音频资格（系统日志 `Background entitlement: NO … not allowed to play in the background`），
锁屏即暂停；锁屏上一首/下一首也依赖补丁。因此**后台播放、锁屏控制、来电恢复等一切音频行为验收只能在 dev build 上做**。
另：新版 Expo Go 要求手机 Expo Go 与电脑 Expo CLI 登录同一 Expo 账号（`npx expo login`），否则 Metro 返回 "You need to be signed in"。

## 待定 / 后续决策
- HTTP 订阅的字段映射表达力（Phase 4 设计 spec 时定）。
- 网关插件沙箱是否升级为 `worker_threads`（Phase 4 视稳定性决定）。
- 主题系统是否引入 nativewind（Phase 1 看样式复杂度）。
