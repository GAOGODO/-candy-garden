# 游戏发布与 Vercel 部署

项目是浏览器静态游戏，无业务后端、账号、云存档或邀请码。Node.js 24.x 构建生成 dist/，无需环境变量。

## 本地与生产预览

npm run dev 从 5197 寻找空闲端口；npm run trial 在局域网从 5198 寻找，实际地址以终端输出为准。显式 PORT 冲突会报错。手机与电脑需在同一网络。

~~~sh
npm test
npm run build
npm run test:browser
~~~

浏览器检查需要 Playwright 与 Chromium，可用 PLAYWRIGHT_MODULE、CHROME_PATH 指定运行环境。test:release 会用空闲端口只提供 dist/，测试正式构建，而非开发页面。

## 发布前流程

1. 从远端 main 建立同步基线，复核本地与远端差异，保留正常 Git 提交历史；本次按用户要求不额外创建回滚分支、标签或备份。
2. 排除 .runtime/、.impeccable/、dist/、node_modules/、环境文件和托管平台本地配置。
3. 测试规则、布局和正式版清理流程。覆盖全新用户与旧测试用户；确认正式进度刷新后仍保留。
4. 更新 GitHub 后先核对对应提交的 Vercel 预览部署，再核对正式网址。GitHub 提交成功与线上部署成功分别确认。

## Vercel 设置

| 项目 | 值 |
| --- | --- |
| Repository | GAOGODO/-candy-garden |
| Branch | main |
| Framework Preset | Other（framework: null） |
| Root Directory | ./ |
| Build Command | npm run build |
| Output Directory | dist |
| Node.js | 24.x |
| Environment Variables | 无 |

游戏在远端仓库根目录，不填写本地文件夹名 candy-match。不要以 npm run dev、npm start 或 node app.js 作为生产入口。server.cjs 只是本地预览工具。

vercel.json 固定构建设置和响应头。等待部署 Ready，核对 Git 提交后再检查页面；旧提交重新部署不会包含新修改。私有 GitHub 仓库不会自动限制部署网站的访问，访问保护按试玩范围设置。

## 资源和缓存

scripts/public-assets.cjs 明确列出 163 个发布文件，包括花谱、动物谱、树谱各 50 张照片及两份署名。每次构建重新生成 dist/，只公开清单内资源。

生产入口对脚本、样式、图标使用内容哈希查询参数。Vercel 对所有资源设置 Cache-Control: public, max-age=0, must-revalidate，并设置 X-Content-Type-Options: nosniff。其他平台需要等效配置。没有 Service Worker，不清除整站或其他应用的缓存存储。

## 本次清除旧测试数据

本次已获用户确认：正式版不迁移旧测试进度。首次进入时，profile-store.js 使用 candy-garden.profile.v2 创建正式存档；在同一事务里删除 profiles 中的 candy-garden.profile.v1，写入清理版本标记，再清除同名 localStorage 旧备份。

旧关卡、星级、体力、金币、库存、收藏、签到、设置及临时对局重置。初始为第 1 关、5 点体力、0 金币、道具各 2 个、收藏为空。新手引导与设置也恢复默认。

正式版使用独立存档键，之后刷新和重新打开不会再清除新进度；旧测试标签页不能覆盖它。只删除本游戏旧键，不清除其他应用数据。清理发生在用户访问对应域名时，不是服务器远程删除所有浏览器数据；其他域名的存档受浏览器同源隔离，不会自动迁移。

## 当前正式规则

体力上限 5，每 30 分钟恢复 1 点，确认新开局暂扣 1 点，通关返还，取消和续局不扣；必须逐关解锁。第 30 关保持 10 步。首页或地图导航直接保存当前对局，不弹退出确认。只有游戏音效，没有背景音乐。完整说明见 README.md。

## 部署复核

- 核对部署提交、状态、构建日志，以及生产 JS/CSS 内容版本和缓存头。
- 全新用户：初始库存和体力正确，目标确认后入场，锁定关卡不可跳过。
- 旧测试用户：IndexedDB 和 localStorage 的旧测试记录清除；新进度多次刷新仍保留。
- 检查首页、地图问号/照片、收藏详情和三类图片；无脚本错误或关键资源 404。
- 完成交换与道具操作，退出保存后恢复棋盘、步数、库存；验证重试、下一关与结算。
- 真实手机核对触控、短屏、安全区和图片加载；微信分享需另外验证微信浏览器。

可设置 CANDY_RELEASE_URL 为待验部署地址执行 npm run test:release。浏览器测试用隔离上下文，报告放在 .runtime/，不操作真实玩家存档。

## 常见问题

| 现象 | 核对项 |
| --- | --- |
| 网站 404 / 找不到输出目录 | 输出 dist，目录内直接有 index.html |
| 将浏览器脚本当作服务端打包 | 框架 Other，构建 npm run build，发布静态目录 |
| 仍显示旧版 | 部署提交、别名指向、状态、脚本版本与响应缓存头 |
| 提示登录 Vercel | 部署访问保护与实际访问地址 |
| 换网址没有进度 | 存档按协议、域名、端口隔离，未提供云同步 |

照片许可与署名见 PHOTOS.md、COLLECTION-SOURCES.md；部分照片仅许可非商业使用，商业发布前需核实或更换。wrangler.jsonc 是 Cloudflare 静态托管备选配置，Vercel 不使用它。
