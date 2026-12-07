# Sky Tower · 项目开发与交付准则

## 1. 项目概览
- **项目名称**：`sky-tower`（现代都市摩天大楼竖屏盖楼 H5 游戏）
- **技术栈**：Vite + TypeScript + Phaser 3（`^3.90.0`），竖屏画布 `450 x 800`（`Phaser.Scale.FIT` + 居中适配）
- **核心架构**：
  - `src/rules/towerSim.ts`：纯数学核心玩法模拟（不依赖 Phaser，可通过 `node --test` 独立单测）
  - `src/visuals/`：程序化 Canvas 2D 建筑贴图与多层次视差天空渲染
  - `src/audio/soundEngine.ts`：Web Audio API 程序化音效合成
  - `src/scenes/`：Boot / Menu / Play / Hud 场景闭环
- **常用命令**（Windows PowerShell 下如遇执行策略限制，请用 `npm.cmd` / `npx.cmd`）：
  - `npm run dev`：本地开发服务器
  - `npm run dev:host`：局域网真机测试（`vite --host`）
  - `npm test`：运行核心模拟层单元测试
  - `npm run build`：TypeScript 类型检查 + Vite 生产构建
  - `npm run deploy`：构建并发布 `dist` 到 Cloudflare Pages（`--project-name=sky-tower`）

---

## 2. 强制交付闭环（每次修改必须遵守）
**每次完成功能开发、数值调整或 Bug 修复后，必须按以下顺序完整执行，缺一不可：**

1. **构建与验证**：
   - 运行 `npm run build`（即 `tsc --noEmit && vite build`），确保**零 TypeScript 报错和零打包报错**；
   - 若修改了 `src/rules/` 或玩法逻辑，同时运行 `npm test` 确保全部测试通过。
2. **提交并推送到 GitHub `main` 分支**：
   - 使用 `git status` 检查工作区，确认无临时文件、敏感信息或构建产物（`node_modules/`、`dist/`、`.wrangler/`、`.env` 均需被 `.gitignore` 忽略）；
   - 编写清晰的 commit message（如 `feat: ...`、`fix: ...`、`chore: ...`）并推送至远程仓库 `miaomiao2292-star/sky-tower` 的 `main` 分支。
3. **部署到 Cloudflare Pages**：
   - 执行 `npm run deploy`，将最新 `dist` 目录发布到 Cloudflare Pages（项目名 `sky-tower`）。
4. **向用户汇报交付结果**：
   - 回复中必须附上本次推送的 **Git commit hash** 以及最新的 **Cloudflare Pages 试玩链接**。
