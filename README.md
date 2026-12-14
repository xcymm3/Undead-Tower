# 深圳：最后守望者 · 独立版

![游戏封面](public/cover.png)

`standalone` 分支使用 React、TypeScript、Three.js 和 Vite。八幕漫画、五个模型、武器立绘和字体均随游戏提供。进入游戏、升级、结算与查看本机排行都无需登录或连接外网。原 Craft v347 恢复版保留在 `2.0` 分支。

## 本地运行

使用支持 WebGL 2 的浏览器和 Node.js 22.12 或更高版本。Windows 可运行 `start-game.cmd`，也可以在项目目录执行以下命令。

```powershell
npm ci
npm run dev
```

首次安装依赖需要网络或完整的 npm 缓存。打开终端显示的本地地址。首次开始游戏会播放八幕序章，可以跳过，选枪界面提供「重放剧情」。

## 构建与离线部署

```powershell
npm run verify
npm run preview -- --host 127.0.0.1 --port 4285
```

`verify` 依次运行单元测试、类型检查、生产构建与练习场脚本。单独构建使用 `npm run build`。部署时只需复制 `dist/` 内的文件并用静态 HTTP 服务提供，支持子目录。浏览器直接双击 HTML 可能会拦截 ES 模块和模型加载。

## 玩法与存档

- 电脑端用鼠标瞄准，左键射击，右键释放技能，R 换弹，Esc 暂停或继续。手机横屏支持双指或点按操作。
- 普通与硬核模式均有 20 波。硬核模式关闭辅助瞄准。守住第 20 波后可以继续无尽模式。
- 成绩按通过波数排序，同波比较总击杀数。保留最好的 200 局，菜单显示总榜和分武器前十，结算页显示当前武器前十。缺少武器信息的旧成绩仅进入总榜。
- 排行榜、天赋、图鉴、设置和成就保存在当前浏览器的本地存储中。更换浏览器、域名或端口不会自动迁移数据。清除站点数据会移除存档。

## 资源与配置

- [八幕序章](SPEC/plan/序幕文案.md) 对应 `public/comic/01.webp` 至 `08.webp`，每张小于 200 KB。
- `configs/assets.json` 中 24 个音频地址暂留空。游戏沿用 Web Audio 合成声。补充文件可放入 `public/audio/`，填入形如 `./audio/menu.mp3` 的路径后重新构建。
- 五个模型位于 `src/assets/models/`，由 Three.js 的 GLTFLoader 加载。[模型来源](public/models/CREDITS.txt) · [第三方许可](public/THIRD-PARTY-NOTICES.txt)
- [玩法说明](SPEC/DESIGN.md) · [升级一览](SPEC/plan/升级一览.md) · [工程进度](SPEC/PROGRESS.md)
