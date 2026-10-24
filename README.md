# 糖果花园 · 糖果消消乐

50 关原生 HTML / CSS / JavaScript 三消网页游戏，打开即玩，无运行时第三方依赖。当前试玩无需账号或邀请码。

## 本地运行

使用 Node.js 24.x，package.json 和 .nvmrc 已统一版本。没有需要安装的生产依赖。

```sh
npm run dev
```

默认访问 http://localhost:5197/；端口被占用时自动寻找下一个空闲端口，以终端输出为准。环境变量 `PORT` 可指定端口；显式指定的端口被占用时会报错，不占用其他项目端口。

手机和电脑连接同一 Wi-Fi 时运行 `npm run trial`。它从 5198 开始寻找空闲端口，并打印手机应打开的电脑局域网地址。`npm run lan` 从 5197 开始提供局域网预览。手机上不能使用电脑的 localhost 地址。

## 构建与部署

```sh
npm test
npm run build
```

构建生成独立的 `dist/`，包含 60 个静态文件：页面、脚本、样式、图标、照片署名和 50 张花卡照片。构建会重新生成该目录，勿在其中手动维护文件。

仓库根目录已有 vercel.json：

| Vercel 设置 | 值 |
| --- | --- |
| Framework Preset | Other（配置值为 null） |
| Root Directory | 仓库根目录 ./ |
| Build Command | npm run build |
| Output Directory | dist |
| Node.js | 24.x |
| 环境变量 | 无需填写 |

游戏在浏览器中运行；server.cjs 只用于本地预览。Vercel 应发布静态产物，不将 app.js 当成 Node.js 服务入口。

完整步骤、缓存策略、故障排查与上线复核见 [TRIAL-DEPLOYMENT.md](TRIAL-DEPLOYMENT.md)。其他静态托管平台也可使用 dist/；wrangler.jsonc 是可选的 Cloudflare 静态资源配置。

## 当前玩法与显示

- 8×8 棋盘，50 关、5 个章节；颜色收集、冰块清除、小熊糖落底三类目标。
- 相邻交换、自动连锁、死局洗牌，以及条纹糖、炸弹糖、彩虹糖及其组合。
- 糖果锤、洗牌、加 5 步；独立道具格被领取后加入库存。提示入口在棋盘下方，提示浮层不会挤动棋盘；底栏保持三个工具按钮。
- 地图支持选关、查看已通关花卡及浏览 50 个花卡位置；重复通关不重复增加花卡数量。
- 桌面使用 390×720 逻辑画布，随窗口等比缩放；手机适配实际视口与安全区。支持触屏、键盘、音效开关和减少动态效果。
- 当前朋友试玩保留无限体力和临时全关开放：engine.js 中 `TEST_UNLIMITED_ENERGY`、`TEST_ALL_LEVELS_UNLOCKED` 均为 true。恢复逐关规则时可关闭开关，不需要清空存档。

## 存档

金币、库存、花卡、关卡成绩和设置保存在当前浏览器的 IndexedDB 中；同源多标签页通过事务与同步机制避免覆盖。存储不可用时会提示并使用页面内临时数据。没有账号、云同步或数据上报。

局内点击主页或地图并确认离开时，保存最近一份临时对局，下一次从地图“返回游戏”可恢复；每轮确认离开覆盖上一份，胜负结算或清除进度时清理临时局。直接关闭浏览器、系统杀进程或突然刷新时，不保证保存尚未确认离开的当前棋盘。

存档按协议、域名和端口隔离。将游戏从局域网地址换到 Vercel 域名后，旧进度不会自动迁移；旧地址的存档仍保留。请勿为更新版本要求玩家清空浏览器数据。

## 浏览器检查

规则测试 `npm test` 只使用 Node.js。浏览器检查需要额外安装 Playwright 和 Chromium；它们仅用于开发检查，不参与静态网站构建。

```sh
npm install --no-save --package-lock=false playwright
npx playwright install chromium
```

先启动本地预览，再在另一终端执行：

```sh
npm run test:browser
npm run test:tool-art
npm run test:hero
```

所有浏览器检查默认使用 http://127.0.0.1:5197/。预览端口变更时使用 `CANDY_URL`；也可以用 `PLAYWRIGHT_MODULE` 指向已有 Playwright 模块，`CHROME_PATH` 指向已有 Chromium/Chrome 可执行文件。路径由当前机器提供，仓库未写死个人电脑路径。

PowerShell 示例：

```powershell
$env:CANDY_URL = 'http://127.0.0.1:5198/'
npm run test:hero
```

macOS / Linux 示例：

```sh
CANDY_URL=http://127.0.0.1:5198/ npm run test:hero
```

检查使用隔离的浏览器上下文与测试存档，报告及截图写入被 Git 忽略的 .runtime/。

## 文件与素材

| 文件 | 用途 |
| --- | --- |
| engine.js | 棋盘、关卡、奖励及存档规则 |
| app.js / styles.css | 页面、操作与视觉布局 |
| profile-store.js | IndexedDB 事务、旧存档迁移与标签页同步 |
| visuals.js / feedback.js | 糖果与工具图形、消除反馈及音效 |
| flowers.js / bloom-*.jpg | 50 朵花卡资料与照片 |
| PHOTOS.md | 照片来源、作者与许可署名，发布时保留 |
| scripts/public-assets.cjs | 本地服务器和静态构建共享的公开资源清单 |
| scripts/ / tests/ | 构建、浏览器检查与规则测试 |
| vercel.json / TRIAL-DEPLOYMENT.md | Vercel 配置与部署说明 |

PRODUCT.md、DESIGN.md、VERIFICATION.md 保留历史演进和验收记录，可能包含已被后续调整覆盖的描述；当前运行与部署说明以本文件、部署文档及现有代码为准。历史图片和本地报告归档在 .runtime/，不上传、不构建。
