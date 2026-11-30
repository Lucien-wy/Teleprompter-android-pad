# 提词器 · PAD 提词工具 V1.2.1

为平板（iPad / Android 平板）设计的轻量提词器：纯静态网页，也可打包成无需互联网的 Android APK；V1.1.0 起支持手机局域网遥控。编辑页上方是约五分之二屏高的输入框，下方直接列出最近 10 条历史文稿，滑动即可选择；一键进入沉浸式提词界面，可调字号、行距、两侧页边距、滚动速度、背景/文字颜色，文字默认居中对齐，支持左右镜像，实时显示按当前速度计算的剩余时间。

V1.2.1 提供 Web 版与固定签名 Android APK（GitHub Actions 构建），新增**手机局域网遥控**：手机连接同一 Wi-Fi/热点后，可在浏览器里查看提词画面预览，并远程调整字号、速度、行距、边距、镜像与播放状态。语音识别接口仍为预留，未申请麦克风权限。

![提词舞台预览](preview/stage.png)

## 功能

- **编辑页**：输入框约占屏幕五分之二，下方直接显示历史列表；支持自由输入、一键读取剪贴板粘贴（浏览器不允许时回退为长按粘贴）；字数与预计朗读时长实时统计；文本自动保存在本机。
- **历史记录**：输入框下方常驻最近 10 条文稿列表，直接滑动查看、点击恢复；每次开始提词、清空原稿或手动「保存当前」时写入，超出 10 条自动删除最旧的一条；可逐条删除或清空。
- **提词页**：全屏沉浸舞台，点击屏幕空白处开始 / 暂停向上滚动；单指上下拖动可手动定位；文字默认居中。
- **快捷按钮**：隐藏底部控件后，屏幕左侧提供速度 `速+` / `速−`，右侧提供字号 `字+` / `字−`，小尺寸半透明，不影响阅读。
- **字号**：100–300 px，滑块与 `A-` / `A+` 按钮，实时生效且不打断播放。
- **行距与页边距**：行距 1.0–2.0 倍（默认 1.6）、两侧页边距 0–20%（默认 5%），可实时调整。
- **速度**：80–600 字/分钟，按“字/分钟”计算，和字号无关；调整后剩余时间立即更新。
- **配色**：背景色可选 6 组预设；文字色提供白色、黑色、深蓝色、深棕色、红色、黄色，也可自定义取色。
- **镜像**：文字与剩余时间同步左右翻转，控制按钮保持正常方向，适合搭配提词器分光镜使用。
- **剩余时间**：屏幕下方常驻显示，按当前速度与剩余文稿渲染长度计算；隐藏控制条后仍然可见。
- **进度恢复**：中途退出或刷新后再次进入，可回到上次位置；点「重来」回到开头。
- **完成态**：播放到结尾自动停止并提示，可一键重播。
- **屏幕常亮**：在支持的环境下自动申请 Wake Lock（见“已知限制”）。
- **手机遥控**：Android APK 可在同一热点/局域网内用手机浏览器查看实时 MJPEG 提词画面（目标 30 fps），并调整字号、速度、行距、边距、镜像、播放/暂停/重来；服务需主动开启，带 6 位 PIN 保护。
- **Android APK**：V1.2.1 固定签名，页面与遥控服务全部打包在 APK 内；`INTERNET` 权限只用于监听本地端口，不访问外网。
- **语音接口预留**：只提供 `TeleprompterVoice` 接口与纯逻辑对齐函数，不启用麦克风、不联网。

## 快速开始

### 1. 在 Mac 上启动

双击项目中的 `start.command`，或在终端执行：

```bash
cd "/Users/lucien/Desktop/Vibe Coding/提词器/Pad提词器"
python3 -m http.server 8000 --bind 0.0.0.0
```

如果 8000 端口已被占用，可改用其他端口：`./start.command 8080`。

启动后终端会打印本机与局域网访问地址，例如：

```
本机访问：http://127.0.0.1:8000
iPad 访问：http://192.168.31.118:8000
```

### 2. 在 iPad 上打开

1. 确保 iPad 与 Mac 连接**同一个 Wi-Fi**。
2. 用 Safari 打开终端里给出的局域网地址（如 `http://192.168.31.118:8000`）。
3. 建议点 Safari 的「分享 → 添加到主屏幕」，之后从主屏幕启动可获得接近全屏的体验。
4. 更彻底的免打扰方式：在 iPad「设置 → 辅助功能 → 引导式访问」中开启后，提词时连按三次侧边键锁定当前应用（同时避免屏幕自动锁定）。

如果 iPad 打不开页面，先确认同一 Wi-Fi，再检查 macOS 防火墙是否允许 `python3` 接收传入连接。

Android 平板使用 Chrome 打开同一地址，通过菜单「添加到主屏幕」即可。

> 不需要服务器时，也可以把项目目录交给任意静态托管服务；但直接双击 `index.html` 以 `file://` 打开会受浏览器安全限制，剪贴板等能力不可用，不推荐。

## 手机遥控（V1.1.0 起）

手机遥控让拍摄者在镜头外查看提词画面并调整提词参数，不需要安装手机 App，只需要手机浏览器与平板在同一局域网。

### 连接步骤

1. 平板连接**手机热点**或与手机连接**同一 Wi-Fi**。
2. 平板提词器编辑页点「手机遥控」；平板会显示地址、6 位 PIN 和二维码。
3. 手机扫码，或在手机浏览器输入平板显示的地址并输入 PIN。
4. 平板进入提词页后，手机遥控页会显示实时 MJPEG 画面预览（目标 30 fps）、进度、剩余时间、当前速度和字号。
5. 手机端可以调整速度、字号、行距、边距、镜像，以及播放/暂停/重来。
6. 在手机预览画面上**上下拖动**可以直接调整当前进度；拖动距离按平板像素与整篇文字高度换算，和 Pad 上直接拖动一样跟手；拖动过程中连续节流发送，画面会跟着手指走，而不是松手后才跳转。
7. 手机端开启镜像时，只改变平板显示；手机预览会自动反向翻转回正常方向，方便观看。
8. 手机遥控在线时，平板进入提词页会自动隐藏底部控件、进度条和状态提示，只保留文字与剩余时间；断开后恢复。
9. 预览播放时目标 30fps；暂停/静态时自动降到约 2.5fps，拖动进度或调整参数后的 1.5 秒内自动回到 30fps，降低平板功耗。
10. 预览窗口在手机上吸顶；滚动调整下方排版选项时仍能看到实时效果。
11. 遥控页所有滑杆都必须按住圆点拖动，点击滑轨不会跳值，避免误触。
12. 遥控页在横屏手机、另一块 Pad 或 PC 上自动切换为左侧预览、右侧控制的双栏布局。
13. 预览高度按视口高度限制，PC 内容宽度扩大，避免小屏裁切和大屏大片空白。
14. 二维码弹窗检测到遥控端已连接后自动关闭，并在底部提示「遥控端已连接」。
15. 预览复用一个全屏 Bitmap，减少每帧分配和 GC，改善 144Hz 高刷屏上的滚动卡顿。

### 安全与限制

- 遥控服务只在用户主动开启、且 App 位于前台时监听；App 退到后台或锁屏后服务停止。
- 6 位 PIN 每次开启重新生成；连续 5 次错误会限流 30 秒。
- 服务只监听局域网端口，不代理、不访问任何外部服务器；手机遥控页没有外部 CDN、字体或图片。
- 预览使用目标 30 fps 的 MJPEG 流；实际帧率取决于平板性能。若手机浏览器不支持，会自动回退到兼容的图片轮询模式。若设备仍达不到 30 fps，下一步需要 WebRTC/MediaProjection。
- 手机热点没有互联网也可以使用；Android 提示“无互联网”时选择保持连接。
- 同一 Wi-Fi 下若路由器启用了 AP isolation，手机可能无法访问平板；优先使用手机热点。
- 平板与手机必须在同一子网；手机使用移动数据时，局域网地址仍可访问。
- 预览只捕获提词器 App 的画面，不采集摄像头画面，也不录音。

## Android APK（V1.2.1）

V1.2.1 提供固定签名的 release APK，签名密钥只保存在本机 `.signing/`，已加入 `.gitignore`，不会提交到公开仓库。

- 仓库：<https://github.com/Lucien-wy/Teleprompter-android-pad>
- **本地 APK**：[dist/teleprompter-v1.2.1-release.apk](dist/teleprompter-v1.2.1-release.apk)
- 本地 APK SHA-256：`1f1c789b801aec4e707a94e6c6104aeb0cd15b1947b5cef36156c700d5990116`
- 签名证书 SHA-256：`c6ca96f7e9f529ef6344d3c25bba2a3dd043be6bb1b8bf0befa0d779f5f9c8b3`
- 包名/版本：`com.lucien.teleprompter` / 本地 versionCode 109 / versionName 1.2.1
- 权限：`android.permission.INTERNET`（仅本地监听）；无 `RECORD_AUDIO`、定位、存储权限
- GitHub Release：<https://github.com/Lucien-wy/Teleprompter-android-pad/releases/tag/v1.2.1>（签名工作流运行后创建/更新）

### 安装与升级

1. 已安装 V1.0.0（104）、V1.1.0（1005）、V1.1.1（1006）、V1.1.2（1007）或 V1.2.0（1008）：可直接覆盖安装 V1.2.1，不需要卸载。
2. 如果平板仍是更早的 CI debug 签名包，签名不同，需卸载一次。
3. 之后所有使用同一把 `.signing/release.jks` 签名、且 versionCode 递增的 APK 都可以直接覆盖安装。

### 固定签名与 GitHub Actions

- 密钥：`.signing/release.jks`（JKS，RSA 4096，别名 `teleprompter`，有效期 10000 天）。
- 密码：`.signing/keystore.properties`。**务必把整个 `.signing/` 目录备份到安全位置；丢失后无法再覆盖升级。**
- GitHub Actions 使用 encrypted secrets；当前仓库使用单个 `TELEPROMPT` secret，内容为 `.signing/github-secrets.txt` 整份文件；工作流会自动解析。
- 也支持拆成四个独立 secret：`ANDROID_KEYSTORE_BASE64`、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`。
- 运行 **Android Build & Release** 工作流（手动 `workflow_dispatch` 或 push tag）会用同一把密钥构建 release；CI versionCode 使用 `1000 + run_number`；本次发布为 1009+，高于已安装的 1008。
- 只有一个工作流文件 `android.yml`：main push 只跑 debug 测试包；tag 或手动 dispatch 才跑签名 release。tag push 不会再额外重复跑一遍 debug。
- CI 会检查 APK 存在 `INTERNET`、没有 `RECORD_AUDIO`，并用 `apksigner` 校验签名。

### 构建

- `android.yml`：单一工作流。push `main` 构建 debug artifact；push tag 或手动 `workflow_dispatch` 构建固定签名 release 并更新 GitHub Release。
- 同一工作流会执行 `scripts/sync-web-assets.sh`，把根目录 Web 资源、`remote/` 遥控页复制到 `android/app/src/main/assets/www/`。
- 不会再因为一次 main + tag 推送出现重复的 debug 运行；main 和 tag 各自对应一个运行。
- APK 内所有页面与遥控资源均为本地文件，不依赖 CDN。

### 离线与网络说明

- Android APK 不依赖互联网即可使用提词、遥控和预览。
- 新增 `INTERNET` 权限是 Android 监听局域网端口的必要条件；代码不发起外部 HTTP 请求。
- 遥控服务只在 App 前台且用户开启时运行，退到后台即停止。
- WebView 直接加载 APK 内 `file:///android_asset/www/index.html`；外部跳转一律拦截。
- Android 本地数据通过 `StorageBridge` 写入 SharedPreferences，不依赖 `file://` localStorage。
- CI 静态检查所有打包资源不包含外部 URL。

## 使用说明

### 编辑页

| 操作 | 说明 |
| --- | --- |
| 输入 | 上方编辑框约占屏幕五分之二，支持多行、中英混排 |
| 粘贴 | 点「粘贴」尝试直接读取剪贴板；若提示不允许，长按编辑区选择「粘贴」即可 |
| 历史 | 输入框下方的「提词历史」列表，直接滑动查看、点击恢复；可删除单条、清空或把当前文稿「保存当前」 |
| 清空 | 需二次确认；清空前会自动把原稿存入历史记录，避免误删 |
| 开始提词 | 有文稿时才可用；空稿或全是空白时按钮禁用 |
| 统计 | 右上角显示字数与按当前速度估算的朗读时长 |

文稿、设置与历史记录会自动保存在当前浏览器的 `localStorage`；换浏览器或换访问地址（如从 `127.0.0.1` 换成局域网 IP）不会共享数据。

### 提词页

| 操作 | 说明 |
| --- | --- |
| 点击屏幕空白处 | 开始 / 暂停滚动 |
| 单指上下拖动 | 手动定位文稿，拖动时自动暂停 |
| 播放按钮 | 开始 / 暂停；播放完成后变为重播 |
| 字号 | `A-` / `A+` 每次 4 px，或拖动滑块（100–300） |
| 行距 | 拖动滑块，1.0–2.0 倍（默认 1.6），实时调整排版 |
| 边距 | 拖动滑块，0–20%（默认 5%），控制文字左右两侧留白 |
| 速度 | 拖动滑块，80–600 字/分钟，实时显示 |
| 对齐 | 文字默认居中，方便视线固定在屏幕中央偏上 |
| 颜色 | 打开面板，分别选择背景色与文字色，或使用自定义取色器 |
| 镜像 | 文字与剩余时间左右翻转；按钮高亮表示已开启 |
| 重来 | 回到开头并暂停 |
| 隐藏 | 收起底部控制条；左右两侧出现速度/字号快捷按钮，右下角「显示控件」可恢复，期间点击舞台仍可暂停/继续 |
| 返回 | 退出提词并保存进度 |
| 剩余时间 | 屏幕下方常驻；格式 `mm:ss`，超过一小时显示 `h:mm:ss` |

播放完成后点击舞台不会自动重播，需点「重来」或播放按钮；完成后若控件处于隐藏状态会自动显示。

桌面浏览器调试快捷键：`空格` 播放/暂停，`↑` / `↓` 调速 ±10，`R` 重来，`Esc` 返回编辑。

## 语音识别滚动接口（预留，未启用）

当前版本 **不申请麦克风、不启动识别、不联网**；仅预留稳定接口，供后续接入实时语音识别与滚动/换行。

### Web API

`window.TeleprompterVoice`：

| 方法 | 说明 |
| --- | --- |
| `setScript(text)` | 设置当前提词稿并重置锚点（进入提词页时自动调用） |
| `enable()` / `disable()` | 启用/停用语音跟随；默认关闭 |
| `reset()` | 锚点回到开头 |
| `feedTranscript(text, { final })` | ASR 推送识别文本；返回 `{ charIndex, normalizedAnchor, confidence, final }` |
| `onAnchor(fn)` / `offAnchor(fn)` | 监听/取消监听锚点变化 |
| `getAnchor()` | 当前归一化字符锚点 |

示例：

```js
TeleprompterVoice.setScript(script);
TeleprompterVoice.enable();
TeleprompterVoice.onAnchor(function (payload) {
  // payload.charIndex 为原文字符下标
});
TeleprompterVoice.feedTranscript('识别出的文本', { final: true });
```

### 数据流

```
ASR 引擎（Android SpeechRecognizer / 本地模型）
  → TeleprompterVoice.feedTranscript(...)
  → core.alignSpeech(...) 渐进对齐
  → onAnchor({ charIndex })
  → app.seekToCharIndex(charIndex)
  → 提词滚动位置更新
```

“换行”由当前字号/边距排版自然决定；未来需要更精确的行定位时，可在 `app.js` 的 `seekToCharIndex` 内改用 DOM Range 测量字符所在行，**不需要改语音接口**。

### 已预留的代码位置

- `core.js`：`normalizeSpeech()`、`alignSpeech()` 纯逻辑（已有测试）。
- `voice.js`：`TeleprompterVoice` 控制器。
- `app.js`：`seekToCharIndex()` 与锚点订阅。
- `android/.../speech/SpeechBridge.java`：原生语音桥占位类（未注册、无 `RECORD_AUDIO`）。

### 未来接入注意事项

- 真正启用语音时再添加 `RECORD_AUDIO` 权限并在运行时请求，当前版本不包含。
- 优先使用 Android 本地/离线语音识别，保持离线可用。
- 原生识别结果通过 `evaluateJavascript` 调用 `window.TeleprompterVoice.feedTranscript(...)` 即可。

## 剩余时间是怎么算的

文稿会按当前字号实际排版，实际渲染高度记为 `T`，去空白字符数为 `N`：

- 像素速度 `P = (T / N) × (字/分钟 / 60)`，单位 px/s；
- 剩余时间 `= (T - 已滚动距离) / P`。

因此调整字号、行距或页边距会同时改变文字高度与像素速度，**剩余时间不变**；调快速度则剩余时间按比例缩短。进度恢复、旋转屏幕、拖动定位后都会重新计算。

## 已知限制与建议

- **iPad Safari 不支持页面级全屏 API**：进入提词页会铺满当前视口并隐藏页面内容，但 Safari 地址栏仍在。推荐「添加到主屏幕」启动；需要绝对沉浸时配合「引导式访问」。
- **局域网 `http://` 不是安全上下文**：`navigator.clipboard.readText()` 与 Wake Lock（屏幕常亮）通常不可用。此时「粘贴」会提示长按编辑区粘贴；屏幕常亮可在 iPad 设置中关闭自动锁定，或使用引导式访问。若将页面部署到 HTTPS，这两项能力会自动启用。
- **Web 版**未注册 Service Worker，因此需要本地/局域网服务器保持运行；**Android APK 无需互联网**，提词和局域网遥控都不依赖外部服务器。
- **Android V1.2.1** 使用固定 release 签名；从旧 debug 包迁移需卸载一次，之后同签名版本可直接覆盖。APK 声明 `INTERNET`，只用于局域网监听。
- **语音识别仍未启用**：没有语音 UI、没有 `RECORD_AUDIO` 权限；仅预留 `TeleprompterVoice` 接口与对齐函数。
- 镜像为**左右水平翻转**（文字与底部剩余时间同步翻转，用于提词器分光镜/反射玻璃），不包含上下翻转。
- 历史记录最多保留 10 条；不提供多稿件库、分类管理与云同步。
- 文稿、设置与历史记录都保存在浏览器/WebView 本地；无痕模式、清理应用数据或卸载应用后会丢失，重要稿件请自行备份。

## 自测

页面内置核心逻辑自测（字数统计、时间格式、速度换算、剩余时间、设置校验、历史记录、语音对齐、遥控命令等 152 项断言）：

```
http://127.0.0.1:8000/tests.html
```

全部通过时页面顶部显示绿色「全部通过（152 项断言）」；开发时也可用 Chrome headless 检查 `<html data-pass="true">`。

## 目录结构

```
Pad提词器/
├── index.html                        # 编辑页 + 提词舞台
├── styles.css                        # 布局、主题、响应式与安全区适配
├── core.js                           # 纯逻辑：字数、速度、剩余时间、设置、历史、语音对齐
├── voice.js                          # 语音识别跟随预留接口（未启用）
├── app.js                            # 交互、状态、持久化、滚动引擎、手势、语音/遥控接入
├── tests.html                        # 核心逻辑、语音接口与遥控命令自测页
├── manifest.json                     # PWA 清单（version: 1.1.0）
├── icons/                            # Web/PWA 图标
├── preview/                          # 预览截图
├── tools/
│   ├── make-icons.py                 # 生成 PWA 图标
│   └── make-android-icons.py         # 生成 Android mipmap 图标
├── remote/                            # 手机遥控页（index/css/js/icon）
├── scripts/
│   └── sync-web-assets.sh            # 同步 Web + remote 资源到 Android assets
├── android/                          # Android WebView 壳工程、遥控服务与预览捕获
├── .github/workflows/
│   └── android.yml                   # 单一工作流：debug 构建 / 签名 release 发布
├── .gitignore
├── start.command                     # Web 版本地启动脚本
└── README.md
```

## 小建议

- 中文口播速度可从 260–300 字/分钟开始试，再按个人语速微调。
- 字号建议 100–140 px（横屏平板），保证一眼能看清 3–4 行。
- 行距建议 1.5–1.8，两侧页边距 5%–10% 在平板上比较舒适。
- 使用分光镜时开启「镜像」；确认文字与剩余时间左右翻转、按钮方向正常，再用另一块屏幕或遥控器操作。
