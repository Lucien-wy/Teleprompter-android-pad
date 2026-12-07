# Agent 接手指南

这个仓库是离线提词器项目，Git 根目录就是当前目录。

## 先读

- `02_项目文档/00_从这里开始.md`
- `02_项目文档/07_给下一个Agent的交接单.md`
- `02_项目文档/04_遥控同步原理.md`

## 硬性约束

- 不要移动仓库根目录或 `.git`；远端是 `git@github.com:Lucien-wy/Teleprompter-android-pad.git`。
- 不要提交 `.signing/`、`05_源码/android/keystore.properties`。
- 不要更换固定签名。
- 不要改 `/api/lines`、`extractPreviewLines()`、遥控 `previewLines` 行片段协议。
- PAD 大屏布局不要被手机媒体查询覆盖，除非用户明确要求。
- 版本号、CI、README、安装说明要同步。
- 每次发布只递增 `+0.0.1`，tag 形如 `v1.6.5`。

## 测试

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

打开 `tests.html`，必须 126 项全通过。

## 发布

main push 构建 debug；tag push 构建固定签名 release。不要新增重复 workflow。
