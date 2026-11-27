# 深圳事变 · Craft 版

![《深圳事变》游戏封面](public/cover.png)

固定视角的 3D 守塔游戏，使用 Craft LightGame 1.1.0、Three.js 与 React。六把枪的模型、动画和界面字体均随工程提供。

## 玩法

- 正式模式在部署前选枪。左键开火，R 换弹，右键使用该枪的专属技能。清波后选择升级，防线被突破后结算。
- 鼠标直接瞄准画面中的位置，Esc 暂停或继续。正式成绩按武器记录在当前浏览器的本机排行榜中。

## 手机操作

点按场景即可瞄准并开火，拖动可跟踪目标，按住自动武器可持续开火。底部右侧按钮显示弹量并可换弹，左侧释放当前武器的专属技能。上方按钮可暂停或打开设置。支持横屏和竖屏，在小屏上可滚动部署、升级及结算面板。

## 本地运行

在工程目录执行以下命令安装依赖并启动开发服务。

```powershell
npm ci
npm run dev
```

以下命令构建并启动生产预览。浏览器打开 <http://127.0.0.1:4285/>。

```powershell
npm run build
npm run preview -- --host 127.0.0.1 --port 4285
```

## 验证与资源

```powershell
npm test
npm run runtime:verify
node scripts/verify-practice.mjs
```

六个 GLB 位于 `public/models`，来源见同目录的 `CREDITS.txt`。需要从原始 FBX 重新生成时，执行 `node scripts/convert-weapons.mjs "<FBX 所在目录>"`。
