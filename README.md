# 深圳：最后守望者

![游戏封面](public/cover.png)

在深圳湾的夜色中守住疏散路线。首次开始游戏会播放八幕序章，可以跳过，也可以在选枪界面重放。普通和硬核模式都有 20 波，硬核模式关闭辅助瞄准。第 10、20 波有首领，通关后可以继续挑战无尽模式。

本仓库以 2026 年 12 月 12 日取回的 Craft v347 为恢复基线，使用 LightGame 1.1.0、Three.js 和 React。文件来源与验证范围见[恢复记录](SPEC/PROGRESS.md)。

## 本地启动

建议使用 Node.js 22.12 或更高版本。在项目目录运行以下命令，然后打开终端显示的本地地址。Windows 也可以运行 `start-game.cmd`。

```powershell
npm ci
npm run dev
```

电脑端用鼠标瞄准，左键射击，右键释放技能，R 换弹，Esc 暂停或继续。手机横屏可用左侧滑动瞄准、右侧开火，也可在设置里切换点按射击。

## 构建与检查

```powershell
npm run runtime:verify
npm test -- --maxWorkers=4 --testTimeout=30000
node scripts/verify-practice.mjs
npm run build
npm run preview -- --host 127.0.0.1 --port 4285
```

生产预览地址为 <http://127.0.0.1:4285/>。构建会导出配置并执行类型检查。平台身份和云排行榜需要 Craft 环境，本地排行榜按波数和击杀数记录成绩。

## 资源与文档

- 五个 GLB 在 `src/assets/models/`，来源见[模型说明](public/models/CREDITS.txt)。四个本地字体文件在 `public/fonts/`。
- 八张漫画和 24 段音频通过 Craft CDN 加载。默认配置在 `configs/assets.json`，本地开发和构建都会应用 `unified_data_control_config.json` 的面板取值。
- [作品介绍](SPEC/plan/作品介绍.md) · [八幕序章](SPEC/plan/序幕文案.md) · [升级一览](SPEC/plan/升级一览.md) · [移动端布局](SPEC/plan/移动端布局约定.md)
- 调整 `configs/upgrades.json` 后运行 `node scripts/gen-upgrade-doc.mjs` 重新生成升级一览。
