# 给下一个 Agent 的交接单

## 先确认

```bash
cd "/Users/lucien/Desktop/Vibe Coding/提词器/Pad提词器"
pwd
git remote -v
git status
git log --oneline -5
```

你应该在：

```text
/Users/lucien/Desktop/Vibe Coding/提词器/Pad提词器
```

远端：

```text
git@github.com:Lucien-wy/Teleprompter-android-pad.git
```

**不要移动/重命名这个仓库根目录，不要移动 `.git`。**

## 当前状态

- 版本：1.6.5 / 1175
- tag：v1.6.5
- 唯一 CI：`.github/workflows/android.yml`
- Web 测试：`05_源码/web/tests.html` 126 项
- APK：`04_发布安装包/当前版本/teleprompter-v1.6.5-release.apk`
- 签名证书 SHA-256：`c6ca96f7e9f529ef6344d3c25bba2a3dd043be6bb1b8bf0befa0d779f5f9c8b3`

## 必读

1. `02_项目文档/01_项目概览.md`
2. `02_项目文档/02_目录与文件说明.md`
3. `02_项目文档/03_构建发布与签名.md`
4. `02_项目文档/04_遥控同步原理.md`
5. `02_项目文档/06_已知问题与后续.md`

## 改动前

- 先跑 Web 测试：

```bash
cd 05_源码/web
python3 -m http.server 8000 --bind 0.0.0.0
# 打开 http://127.0.0.1:8000/tests.html
```

- UI 改动先区分**手机小屏**与**PAD 大屏**；用户多次强调 PAD 大屏不要被手机适配规则影响。
- 遥控相关改动不要碰：
  - `/api/lines`
  - `extractPreviewLines()`
  - `previewLines` 行片段渲染
  - 字符同步路径
- 涉及原生命令时同时检查：
  - `05_源码/web/remote/remote.js` 的 `sendCommand`
  - `05_源码/web/core.js` 的 `normalizeRemoteCommand`
  - `05_源码/android/app/src/main/java/com/lucien/teleprompter/RemoteControlManager.java` 的 `dispatchCommand`
  - `05_源码/web/app.js` 的 `applyRemoteCommand`

## 发布流程

1. 改代码；
2. 更新版本号（清单见 `03_构建发布与签名.md`）；
3. `tests.html` 全绿；
4. 提交 main；
5. 打 tag：

```bash
git tag -a v1.6.5 -m "V1.6.5"
git push origin main
git push origin v1.6.5
```

6. 等 GitHub Actions release 成功；
7. 从 Release 下载 APK；
8. 校验 SHA-256；
9. 把 APK 放到 `04_发布安装包/当前版本/`（APK 不进 Git）；
10. 运行 `bash 05_源码/scripts/copy-latest-apk.sh`，刷新根目录的 `提词器-vX.Y.Z.apk`；
11. 更新 README / 当前版本安装说明；根目录 APK 会进入 Git。

## 签名

`.signing/` 已忽略，不要 `git add -f`。

CI Secrets：

- `TELEPROMPT`（整份）或
- 四个 `ANDROID_*` secret。

固定证书不能换。

## 当前重点问题

1. 「立即开始题词当前内容」刚修复 `sendCommand` 的提前返回，需真机复测；
2. 热点主机→客户端慢是 Android 网络限制，不要试图用 JS 修复；
3. 手机横屏历史 `height: 238px`，需确认三条完整且无第 4 条硬切；
4. 眼线 50% 透明度、舞台控件模糊 10px 是当前设计。
