# 华柯麒个人作品集网页 · 最新状态与新对话交接文档

> 最后同步时间：2026-11-29
> 项目路径：`C:\Users\77prince\.gemini\antigravity\scratch\portfolio`
> Git 仓库：`https://github.com/Kason817/portfolio.git`（已配置本机 Git 授权，可直接 `git push origin main`）
> 线上双托管（每次 `git push origin main` 自动同步构建）：
> - **Cloudflare 高速访问（主推给 HR / 二维码指向）**：`https://portfolio.whrkgyfhcc.workers.dev`
> - **GitHub Pages 备份**：`https://kason817.github.io/portfolio/`
> - **静态永久二维码**：`portfolio_qr.png`（可用 `node scripts/make-qr.mjs "<网址>" "portfolio_qr.png"` 离线重生成）
> 开发命令：`npm run dev`（`http://localhost:5173`）/ `npm run build`（输出 `dist/`，`base: './'`）

---

## 一、已完成的核心架构与功能（现状 100% 线上运行、流畅 60fps）

1. **首页 3D 电影街景与光影升级（`src/scene.js` + `src/textures.js` + `src/config.js` + `src/skyline.js`）**
   - **4 段循环电影场景**：
     - `总览`：18 张横平竖直两排成组满贴海报墙 + 清水混凝土墙。
     - `2024`（校园蓝调黄昏）：建筑竖向分格缝 + 段首磨砂方格玻璃砖暖光竖窗 + 海报防发白提对比饱和度 + 墙后 3D 香樟与林荫树。
     - `2025`（复古红砖暖灯）：红砖灰缝透印海报法线 + 墙头/空隙双层立体秋夜绿黄爬山虎与砖墙真实投影 + 墙后 3D 金黄银杏。
     - `2026`（暗夜清水混凝土）：安藤风模板拼缝与 2×2 对拉螺栓孔 + 段首工业金属暗门与竖向暖光灯带 + 墙后 3D 梧桐与林荫树。
   - **电影级零负担渲染包**：`THREE.AgXToneMapping`（1.25× 平衡曝光）+ 定制夜街 IBL 环境贴图 + 全道具接触 AO 软影（Contact AO）与墙根返潮暗带 + 路灯地面湿润暖光反光斑 + 全程 2 盏柔和下照壁灯 + **仅桌面端开启单灯轻量 `512px` 动态柔影**（手机端自动关闭省电）。
   - **真实纸张海报系统**：分墙体透印法线（砖缝/混凝土浆糊/校园折痕）+ 偶发极轻微纸边微磨损 + 印刷纸防过曝色彩保真 + 支持**单作品多连展板封面（`posters` 数组）**在 3D 墙面紧挨等高排布、点击均进入同一作品详情。
   - **雨后局部水滩倒影**：桌面 `1024×512` / 手机 `512×256` 隔帧 `Reflector` + 局部积水水滩 Alpha 蒙版。
   - **并发分批加载**：首屏全并发加载（主角 IP + 总览海报 + 首屏 PBR + 植被箱/路桩/排水格栅）+ 8s 单图超时兜底；3D 墙面封面统一压至 `1024px` WebP。
2. **主角 IP 小人（`src/character.js` + `public/assets/models/ip.glb`）**
   - 9 骨骼自动绑定（含斜向贴合空隙的动态手臂蒙皮，已彻底修复蹦跳挥手拉扯裤子的问题）+ Rest Pose 归中偏置补偿 + 星标代表作三段式停步转身表演。
   - 已缓存 `ip.glb` 供「关于」页 3D 展台 0 体积复用（`createShowcaseCharacter()`）。
3. **定制 3D 生灵与夜街道具（`src/props.js` + `public/assets/models/`）**
   - 4 种城市小鸟生态 + 长椅/多花色小猫 + 两款垃圾桶拟人 + 花槽/路桩/排水格栅 + 4 种墙后安全纵深 3D 行道树（`tree_ginkgo.glb` / `tree_camphor.glb` / `tree_plane.glb` / `tree_shade.glb`，带微风轻摆、零穿墙）。
4. **内页与互动系统（`src/pages.js` + `src/showcase.js` + `src/honors.js`）**
   - **作品 WORK**：按 `2026 → 2025 → 2024` 年份降序归档与分类筛选计数联动；Behance 连续长图阅读页 + **高清缩放查看器（桌面滚轮拖拽 + 手机双指捏合缩放/单指平移）**。
   - **关于 ABOUT（单屏融合版式）**：顶部全宽自动滚动荣誉带 + 左上返回 + 左上无框通透 360° 3D IP 小人展台（退出自动 `dispose` 释放上下文）+ 左下紧凑 3D 扇形翻阅证书叠 + 右侧个人档案。
   - **简历 RESUME**：实时毛玻璃 3D 背景 + 物理晃动 3D 挂牌 + 放大 + PDF 下载（移动端底栏已上移避开浏览器底栏）。
   - **联系 CONTACT**：1020×610 原画布整体等比 `scale` 缩放的 3D 晃动软木线索板（双端比例与排版 100% 一致）+ 11 张相册 + 微信二维码弹窗。
5. **移动端双屏适配 & 隐藏快捷键（`src/main.js` + `src/style.css`）**
   - 竖屏拉近取景（~1.6×）+ 单行顶栏 + 排水井平齐开场字幕（含手机专属「本作品集网站电脑端体验更佳」与左右滑动提示）+ 上下分层底栏零遮挡 + 左右滑屏手势 + 手机端触控点海报即时射线检测。
   - 横屏矮视口紧凑适配 + Android 全屏按钮（iOS/微信自动隐藏）。
   - **隐藏快捷键（仅用户知晓，界面零提示）**：
     - `Ctrl + Shift + E`：全站管理面板（满印海报墙、作品多连展板与长图集、关于、荣誉证书批量上传、简历、联系、JSON 导入导出）。
     - `Ctrl + Shift + M`：桌面端内置手机模拟预览（一键切换 `390×844` / `844×390` / `375×667`）。
6. **工程提速与常用脚本（`scripts/`）**
   - `node scripts/unpack-backup.mjs "<backup.json路径>"`：一键解包管理面板导出的备份 JSON 为 `public/assets/` 独立 WebP 文件并更新 `data/works.json` / `data/profile.json`。
   - `node scripts/subset-fonts.mjs`：从 `node_modules` 原始完整阿里巴巴普惠体 3.0 扫描全站字符重新生成瘦身 WOFF2 字体（从 `10.3 MB` 降至数百 KB，随时可重跑、永不缺字）。
   - `node scripts/make-qr.mjs "<网址>" "portfolio_qr.png"`：0.2 秒离线生成高清静态二维码 PNG。

---

## 二、后续待办（供新对话直接接手）

1. **最终版内容更新与对齐**
   - 用户通过 `Ctrl + Shift + E` 补齐剩余作品、荣誉证书与个人文案并导出最终版 `portfolio-backup-xxxx.json` 后：
     1. 运行 `node scripts/unpack-backup.mjs "<最新JSON路径>"` 覆盖固化静态资源与 `data/`；
     2. 运行 `node scripts/subset-fonts.mjs` 重新扫描全部最新文案对齐字体子集，确保不缺任何新字；
     3. 运行 `npm run build` 并 `git add -A && git commit && git push origin main`，自动同步更新 GitHub Pages 与 Cloudflare 线上版。
2. **可选微调（按用户反馈）**
   - 若用户希望手机端也尝试开启单灯轻量 `512px` 动态阴影，可在 `src/scene.js` 放开 `isMobileGPU` 限制实测流畅度。
   - 若用户后续想把 Cloudflare 二级域名从 `whrkgyfhcc` 改为自定义前缀，改完后运行 `node scripts/make-qr.mjs` 重生成 `portfolio_qr.png` 即可。

---

## 三、性能红线（切勿回退踩坑）
- **不要**重新引入 `EffectComposer` + `HalfFloatType` MSAA + `UnrealBloomPass`（核显掉帧）或全屏 `mix-blend-mode: difference`（阻塞合成器导致光标延迟）。
- **不要**对已经 `meshopt` 压缩过的 `ip.glb` 或带骨骼动画的鸟类 `.glb` 做 `--simplify` 减面（会破面）。
- **不要**把未压缩的 `.fbx` 或超百兆源文件提交进 Git（`.gitignore` 已排除 `*.fbx`）。
