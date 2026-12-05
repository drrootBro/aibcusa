# AIBC 上线包 v2（2026-12-04）— 首页新增「AI Assistant」模块

在 v1 上线包（aibc-launch-2026-12-03）基础上，只动了首页，并新增一个 widget 文件。
其余页面（services/、products/）与全部图片与 v1 逐字节相同。

## 本版改动

1. **index.html 新增「AI Assistant」模块**
   - 位置：Services 区之后、Products 面板之前（Services/Products 切换的 Services 面里，紧跟服务卡片）。
   - 内容：标题 "AI Assistant" + 一段简介（24/7 接待、夜间周末也答、英/西/中三语、忙时即时报价并收集客户电话留资——全部出自现站 services 页与 knowledge.md 的既有口径）+ 三条要点 + 醒目按钮 **"Talk to our 24/7 receptionist"**，点击打开右下角接待面板（与 widget 自带悬浮按钮同一入口）。
   - 样式沿用现站设计变量（--primary / --bg-soft / Inter / 圆角按钮），没有另起设计语言。
   - 底部注明：Included with Growth + 24/7 Virtual Receptionist — $79/mo，链到 /services/。
2. **新增 assets/widget.js**（接待 Agent 前端，与 `aibc-call-agent/widget.js` 同一份）
   - 本版给它加了页面集成 API：`window.AIBC_AGENT.open() / .close()`，首页按钮就是调它打开面板（已同步回源文件，两份一致）。
   - 首页通过 `window.AIBC_AGENT_API` 指定后端地址：**本地以 file:// 打开时自动留空 → 离线 mock 模式**，可直接演示；部署到正式域名时走 live 模式指向下方占位地址（部署后必须替换，见第 2 步）。
3. **本 README**（部署说明，不被任何页面引用；上传时可留可删）。

## 文件清单（部署内容）

```
index.html            ← 改过（新增模块 + widget 挂载脚本）
assets/widget.js      ← 新增
assets/*.webp / *.png ← 与 v1 相同
services/index.html   ← 与 v1 相同
products/index.html   ← 与 v1 相同
README.md             ← 本文件（非部署内容）
```

## 本地预览

直接双击打开 `index.html` 即可：页面自动进 mock 模式，点 "Talk to our 24/7
receptionist" 就能试讲（打字/语音、问价格、留电话都可演示）。
注意：用 `http://localhost` 之类的本地服务器打开时，页面会按 live 模式去连
占位 Worker 地址，连不上时对话会自动降级回 mock 回复，但面板标题不带
"demo (mock)" 字样——纯本地演示请用 file:// 打开。

## 实测上线三步

### ① 上传 v2 包
把本目录内容按原结构覆盖到站点根目录（index.html 覆盖，assets/widget.js 新增，
其余文件与线上相同、覆盖无变化）。privacy.html、support.html、/s-medear/
不在包内，不要动。

### ② 部署 Worker 并把地址填回首页
Worker 源码在 `../../aibc-call-agent/`（worker.js + wrangler.toml）。
1. `cd aibc-call-agent && npx wrangler login` —— **必须站长本人在自己的
   Cloudflare 已登录会话里完成**（账号 oceanyc 无密码，agent 的云浏览器登不进，
   这步只能本人做）。
2. 按 `aibc-call-agent/README.md` 建 KV、写 secret：
   `npx wrangler secret put GEMINI_API_KEY`，然后 `npx wrangler deploy`。
3. 把 index.html 里这一行的占位地址换成真实 Worker 地址后重新上传 index.html：
   `window.AIBC_AGENT_API = "https://aibc-receptionist.YOUR-ACCOUNT.workers.dev";`
   → 换成 deploy 输出的 `https://aibc-receptionist.<你的子域>.workers.dev`。
4. 打开线上首页验活：点按钮 → 面板打开（标题不带 demo (mock)）→ 问
   "How much is a website?" 应答 $299/$29/$79；留一个测试电话，确认线索落库。

### ③ 语音（Kokoro）托管——可后置，先用 Gemini 通道即可实测
- Worker 的 TTS 是双通道：默认预设 Kokoro（自托管、零边际成本），不可用时
  自动回退 Gemini；越语强制 Gemini（Kokoro 不支持越语）。
- **首轮实测可以跳过 Kokoro**：给 Worker 设环境变量 `PROVIDER_DEFAULT=gemini`，
  对话与语音全部走 Gemini，先把全链路（问答→出声→留资）在真站上验通。
- 之后再补 Kokoro：在任意一台常驻小服务器（VPS/家用机均可）跑
  `aibc-call-agent/kokoro-server.py`（加载本地 kokoro-onnx 模型，
  POST /tts 返回 wav），把 Worker 的 `KOKORO_TTS_URL` 指向它，
  并把 `PROVIDER_DEFAULT` 改回 `kokoro` 即可。注意本机（共享 1.5 核 VM）
  实测 Kokoro 合成约等于实时速度，生产请用独享小机并在目标机复测耗时比。

## 自检记录（2026-12-04 本地）

- jsdom 加载打包版 index.html（file://）：9 项全过——模块与按钮在位、
  本地自动 mock、点按钮面板打开、开场白出现、问 "How much is a website?"
  答出 $299/$29/$79、本页脚本零报错。（jsdom 里 YouTube 嵌入带来的
  matchMedia 等报错在未改动的 v1 原版上同样出现，是沙箱环境噪音，与本版无关。）
- 真实 Chromium 渲染：模块区截图与"点按钮后面板打开"截图各一张，见
  `../preview/home-v2-assistant-section.png` 与 `../preview/home-v2-assistant-panel.png`。
- widget.js 与源文件 diff 一致，`node --check` 语法通过。
- 已知在外事项：`aibc-call-agent` 的 selftest 里"预制录音库"一段依赖
  另一条在建工作流的 lines-audio.json，该文件未生成前 selftest 跑到该段会停；
  与本包无关（本包不含预录音频库，线上出声走第 ③ 步的实时通道）。
