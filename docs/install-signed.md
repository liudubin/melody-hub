# 签名安装（非越狱 / 高版本 iOS）

CI 产出的 ad-hoc IPA 可以被任何工具重签。按账号情况选择：

| 路径 | 工具 | 有效期 | 费用 | 适合 |
|---|---|---|---|---|
| 免费 Apple ID 开发签名 | **Sidelloadly**（手动） | 7 天 | 免费 | 偶尔安装、手边有 PC |
| 免费 Apple ID 开发签名 | **AltStore / AltServer**（自动续签） | 7 天，自动刷新 | 免费 | 长期自用，PC 常驻同网 |
| 付费开发者账号 | CI `signing=cert`（本仓库脚本） | 1 年 | ¥688/年 | 多设备、不想每周续签 |
| 付费开发者账号 | **EAS Build**（Expo 官方，Windows 可用） | 1 年 / TestFlight 90 天 | ¥688/年 + EAS 免费额度 | 最省事 |
| 付费开发者账号 | **TestFlight** | 90 天/构建 | ¥688/年 | 分发给他人测试 |

> App Store 上架不可行：App 使用第三方平台接口与可导入音源，无法通过审核。

## 1. 免费 Apple ID + Sidelloadly

1. 安装 [Sidelloadly](https://sideloadly.io)（需要 Apple 官网的 iTunes / iCloud 驱动；本机已具备 Apple Mobile Device Service）。
2. 手机 USB 连接电脑，打开 Sidelloadly，拖入 `MelodyHub-dev-<sha>.ipa`，填入 Apple ID（会要求二步验证码）→ **Start**。
3. 首次启动前：设置 → 通用 → VPN 与设备管理 → 信任你的开发者证书。
4. 限制：7 天过期（需重签，数据保留）；同一 Apple ID 同时最多 3 个侧载 App；每周最多 10 个 App ID。

## 2. 免费 Apple ID + AltStore（自动续签）

1. 安装 [AltServer for Windows](https://altstore.io)，菜单 → *Install AltStore* → 选择手机并登录 Apple ID（手机会装上 AltStore）。
2. 在 AltStore 中 **+** 选择 IPA 安装；或用 Sidelloadly 装好后由 AltStore 接管刷新。
3. 只要手机与运行 AltServer 的电脑在同一 Wi-Fi，AltStore 会在后台每 7 天自动续签。

## 3. 付费开发者账号

### 3a. CI 证书签名（`signing=cert`）

1. 在 Xcode（或 Apple Developer 后台）创建 **Apple Development** 证书并导出 `.p12`。
2. 创建包含设备 UDID 的 **Development**（或 Ad Hoc）描述文件，App ID 的 Bundle ID 必须是 `com.melodyhub.app`（或在 `apps/mobile/app.json` 中改为你注册的 ID）。
3. GitHub 仓库 → Settings → Secrets：
   - `APPLE_CERT_P12_BASE64`（`base64 -w0 cert.p12`）
   - `APPLE_CERT_PASSWORD`
   - `APPLE_PROVISION_PROFILE_BASE64`（`base64 -w0 profile.mobileprovision`）
   - `APPLE_TEAM_ID`（可选，脚本会从描述文件读取）
4. 运行 *iOS build*，`signing` 选 `cert`。

### 3b. EAS Build

```bash
npx eas-cli init            # 在 apps/mobile 中
npx eas-cli credentials     # 浏览器登录 Apple ID，自动管理证书
npx eas-cli build -p ios --profile ad-hoc
```

## 4. 签名后的差异

| 项 | 影响 |
|---|---|
| 重签工具可能改写 Bundle ID | MelodyHub 的本地数据不依赖 Bundle ID，功能不受影响 |
| `UIBackgroundModes: audio` 无需 entitlement | 后台播放、锁屏控制在签名路径下同样生效 |
| 免费账号每周续签 | 过期后 App 无法启动，重新签名即可，数据保留 |
