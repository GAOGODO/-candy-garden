# 游戏试玩与 Vercel 部署

本项目是浏览器静态游戏，无业务后端、账号或邀请码。构建产物为 dist/，不需要邀请码密钥、Cookie 配置或服务端数据库。

## 本地试玩

使用 Node.js 24.x。

```sh
npm run dev
npm run trial
```

以上为两种入口，按需选择一个运行：dev 仅监听本机，从 5197 寻找空闲端口；trial 监听电脑局域网 IPv4 地址，从 5198 寻找空闲端口。实际地址以终端输出为准，避免与其他项目冲突。手机需与电脑连接同一网络，并允许对应端口的局域网访问。

## 部署到 Vercel

1. 在 Vercel 导入 GitHub 私有仓库 GAOGODO/-candy-garden，选择最新 main 提交。
2. Root Directory 保持仓库根目录 ./。GitHub 仓库中游戏已经位于根目录，不再填写本地文件夹名 candy-match。
3. 使用 Other 预设，Build Command 为 npm run build，Output Directory 为 dist。vercel.json 已固定这三个值并覆盖项目的对应设置；Node.js 使用 package.json 指定的 24.x。
4. Install Command 保持默认，无需设置任何环境变量。不要使用 npm run dev、npm start 或 node app.js 作为生产构建命令。
5. 部署后确认部署详情中的 Git 提交与最新 main 一致、状态为 Ready，再打开实际分配的网址。

已有失败部署时，使用包含本次 vercel.json 的最新提交重新部署。不要只对旧提交反复点 Redeploy；旧提交不包含新增配置。Vercel 项目需要继续连接到正确仓库及 main 分支。不要将本机 .runtime/、环境文件、浏览器测试或源码文档当作网站输出目录。

server.cjs 是本地预览工具，线上仅发布 dist/。浏览器所需的 JavaScript 直接作为静态资源提供，不经过 Node.js 服务入口的 CommonJS 打包。

## 构建与更新缓存

```sh
npm test
npm run build
```

构建仅包含 scripts/public-assets.cjs 中的 60 个文件。每次重新生成 dist/，排除旧木牌、旧花朵图集及旧照片；保留 50 张当前花卡照片和 PHOTOS.md 署名。

脚本、样式和图片使用固定文件名。vercel.json 设置 `Cache-Control: public, max-age=0, must-revalidate`，使浏览器复用资源前先验证版本，避免长期缓存旧脚本；同时设置 `X-Content-Type-Options: nosniff`。其他平台需要配置等效缓存头。更新代码无需清理玩家存档。

## 常见问题

| 现象 | 核对项 |
| --- | --- |
| cjs 输出不支持 await，或把浏览器脚本当后端入口 | 是否构建最新提交；根目录是否正确；是否读取到 framework: null 和 outputDirectory: dist |
| 找不到输出目录 / 网站 404 | Build Command 是否为 npm run build，输出是否为 dist；该目录内应直接有 index.html |
| 页面仍是旧版 | 检查部署提交、状态、当前别名指向的部署及响应缓存头；必要时对最新提交执行不使用构建缓存的重建 |
| 日志仍显示需要邀请码 | 当前构建日志应显示“当前试玩无需邀请码”；确认选择的是最新 main |
| 玩家无法进入、要求登录 Vercel | 检查使用的是否为正确生产地址及该部署的访问保护设置；按预期试玩范围自行决定访问权限 |
| 新网址没有原来的进度 | 浏览器按协议、域名、端口隔离存档；没有云同步，换地址不会自动迁移 |
| npm 的 cache-dir 警告 | 先定位最后的实际错误；该警告本身不代表静态构建失败 |

## 上线复核

- 查看部署状态、对应 Git 提交和完整日志，确认无构建错误。
- 检查首页、开始游戏、地图、花卡图鉴及图片请求，无脚本错误或关键资源 404。
- 完成一次交换、领取道具；通过游戏内退出确认保存，刷新后从地图返回游戏，核对步数、棋盘和库存。
- 在真实手机和目标网络测试触控、短屏、安全区及图片加载；如需微信内分享，也要在微信浏览器测试。
- 检查更新后的 JS/CSS 内容及缓存头。单独的本地构建通过不能证明线上部署成功。

朋友试玩仍保留无限体力和全关临时开放，正式奖励、金币和库存照常保存。公开试玩地址可被转发；私有 GitHub 仓库不会自动限制已部署网站的访问。本站不包含账号、云存档或数据上报。确认离开游戏时只保留最近一轮临时对局，直接关闭浏览器不保证保存未确认退出的棋盘。

## 其他托管平台与资料

任何支持 HTTPS 的静态托管平台都可使用 dist/。wrangler.jsonc 仅作为 Cloudflare Workers 静态资源候选配置，Vercel 不使用它。照片许可与署名见 [PHOTOS.md](PHOTOS.md)，部署时应保留；项目运行和检查命令见 [README.md](README.md)。

Vercel 官方参考：[项目静态配置](https://vercel.com/docs/project-configuration/vercel-json)、[构建设置](https://vercel.com/docs/builds/configure-a-build)、[Node.js 版本](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions)。
