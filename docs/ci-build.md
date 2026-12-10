# 云端出包（GitHub Actions）

Windows 上无法编译 iOS，IPA 由 GitHub 托管的 macOS runner 构建。原生工程采用 **CNG**：`apps/mobile/ios` 不入库，每次构建由 `expo prebuild` 生成。

## 1. 首次配置

1. 在 GitHub 新建仓库（建议 **public**：公开仓库 macOS 构建免费不限时；私有仓库每月约 7–8 次）。
2. 本地推送：
   ```bash
   cd E:\music-app
   git remote add origin https://github.com/<你的账号>/melody-hub.git
   git push -u origin main
   ```
   首次推送会弹出浏览器登录（Git Credential Manager）。
3. 不需要任何 secrets 即可出 **ad-hoc 签名** 的 IPA。

## 2. 触发构建

- **手动**：GitHub → Actions → *iOS build* → *Run workflow*，选择 `profile`（`dev` = 带 expo-dev-client 的调试包；`release` = 优化包）与 `signing`（默认 `adhoc`）。
- **打标签**：`git tag build-2026-12-10 && git push origin build-2026-12-10` → 构建并把 IPA 附到同名 GitHub Release，手机浏览器可直接下载后用 Filza 安装。

耗时约 20–30 分钟（首次更久）。产物在 artifact `melodyhub-<profile>-ipa`（保留 14 天）。

## 3. 脚本做了什么

`scripts/build-ios-unsigned.sh`：

1. `expo prebuild --platform ios --clean`（自动 `pod install`）
2. `xcodebuild -sdk iphoneos -destination generic/platform=iOS CODE_SIGNING_ALLOWED=NO`
3. `codesign --force --deep --sign -`（ad-hoc 签名，AppSync Unified 与重签工具都接受）
4. **可重签性检查**：无 `PlugIns/` 扩展；entitlements 不含 application-groups / aps-environment / associated-domains 等付费能力
5. `Payload/` 打包为 `dist/MelodyHub-<profile>-<sha>.ipa`

`scripts/build-ios-signed.sh`（`signing=cert`，需付费账号）：从 secrets 导入 .p12 到临时钥匙串，手动签名归档并导出，见 [install-signed.md](install-signed.md)。

## 4. 安装到手机

| 设备 | 方式 | 文档 |
|---|---|---|
| 越狱机（iOS 17.1.1 无根） | AppSync Unified + USB（`npm run ios:install -- <ipa>`）或 Filza | [install-jailbreak.md](install-jailbreak.md) |
| 高版本 / 非越狱 iOS | 免费 Apple ID：Sidelloadly / AltStore 重签 | [install-signed.md](install-signed.md) |
| 高版本 / 非越狱 iOS | 付费账号：CI `signing=cert` 或 EAS | 同上 |

## 5. 日常开发不必每次出包

dev build 内置 `expo-dev-client`，装好一次后：

```bash
npm run mobile      # expo start --dev-client
```

手机与 PC 同网时 App 自动连 Metro，JS 改动即时刷新；**只有原生依赖变化（app.json 插件、新的原生模块、补丁变更）才需要重新出包**。

> Expo Go 只适合看纯 JS 的界面改动：它没有后台音频资格（锁屏即停），锁屏切歌也依赖补丁；这些都要用 dev build 验证。
> 另外 Expo Go 要求电脑上的 Expo CLI 已登录同一账号（`npx expo login`），且 Expo Go 首页不显示地址输入框时，用 `exp://<地址>` 的二维码扫码打开。

## 6. 常见问题

| 现象 | 处理 |
|---|---|
| `pod install` 失败 / 超时 | 重跑；CocoaPods 已缓存，第二次通常更快 |
| `xcodebuild: command not found` / SDK 不匹配 | 查看日志中 `xcodebuild -version`；Expo SDK 58 需要 runner 自带的最新 Xcode |
| 签名错误 `requires a development team` | 确认 `signing=adhoc`；脚本已设置 `DEVELOPMENT_TEAM=""` 与 `CODE_SIGNING_ALLOWED=NO` |
| 私有仓库分钟数耗尽 | 改为 public，或只在原生依赖变化时构建 |
| patch 未应用 | 确认 `patches/expo-audio+*.patch` 版本与 `node_modules/expo-audio` 一致；升级后重新 `npx patch-package expo-audio` |
