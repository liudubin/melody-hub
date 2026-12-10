# 越狱机安装（AppSync Unified）

目标设备：**iOS 17.1.1，无根（rootless）越狱**。TrollStore 不支持 17.1.1，因此使用 AppSync Unified 让系统接受 ad-hoc 签名的 IPA。

## 1. 设备准备（一次性）

1. **确认越狱处于激活状态**：重启后需重新运行越狱工具；未激活时经 AppSync 安装的 App 可能无法启动。
2. 打开 **Sileo**（或 Zebra）→ 添加源：`https://apt.akemi.ai/`（Procicious，作者 Ella）。Sileo 会自动选择 rootless 套件；若你的越狱是 **RootHide** 系，请选择 roothide 变体。
3. 搜索并安装 **AppSync Unified**，按提示重启 SpringBoard。
4. 安装 **Filza**（备用安装途径，也能查看 App 沙盒便于调试）。
5. App Store 安装 **Expo Go**（日常 UI 迭代用）。

## 2. 出包并下载

见 [ci-build.md](ci-build.md)：在 GitHub Actions 运行 *iOS build*（`profile=dev`，`signing=adhoc`），下载 artifact 并解压得到 `MelodyHub-dev-<sha>.ipa`。

## 3. 安装

### 方式 A：USB（推荐）

```powershell
npm run ios:install -- path\to\MelodyHub-dev-xxxx.ipa
```

脚本会：自动安装 `pymobiledevice3`（pip --user）→ 列出设备 → `apps install`。首次连接需在手机上点「信任此电脑」。

### 方式 B：Filza

把 IPA 传到手机（AirDrop 不可用时：GitHub Release 页面用 Safari 直接下载 / 文件 App / Filza 的 Web 服务器），在 Filza 中点按 IPA → 安装。

## 4. 验证

1. 桌面出现 **MelodyHub**，启动不闪退。
2. 首页 → 「打开验证页」→ 播放示例曲目，锁屏后音乐继续，控制中心可暂停/播放/拖动。
3. dev build 下 `npm run mobile` 启动 Metro，App 启动后自动连接并可热更新。

## 5. 故障排查

| 现象 | 处理 |
|---|---|
| 安装报签名 / `install_return_*` 错误 | 未装 AppSync 或变体不匹配（rootless / roothide）；重装对应变体 |
| 安装成功但点击闪退 | 越狱未激活；或 IPA 不是 ad-hoc 签名（重新用 `scripts/build-ios-unsigned.sh` 出包） |
| `No device detected` | 换线 / 解锁手机 / 信任电脑；确认服务「Apple Mobile Device Service」运行中 |
| USB 驱动缺失 | 安装 iTunes（Apple 官网版本，非微软商店）或「Apple 设备」应用 |
| 覆盖安装 | 直接再次安装同 bundle ID 的 IPA 即可，数据保留 |
