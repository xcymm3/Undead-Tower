# 深圳：最后守望者 · 2D 美术重构分支

![游戏封面](public/cover.png)

`art-2d` 从独立版 `standalone` 的 `76be084` 分出，沿用 React、TypeScript、Three.js 和 Vite。游戏直接进入选枪界面。普通虫、重甲虫和冲锋虫已使用正面 2D 动画，地图和其余敌人沿用原有 3D 美术。进入游戏、升级、结算和查看本机排行均可离线进行。原 Craft v347 恢复版保留在 `2.0` 分支。

## 本地运行

使用支持 WebGL 2 的浏览器和 Node.js 22.12 或更高版本。Windows 可运行 `start-game.cmd`，也可以在项目目录执行以下命令。

```powershell
npm ci
npm run dev
```

首次安装依赖需要网络或完整的 npm 缓存。打开终端显示的本地地址即可选枪。顶部菜单可查看天赋、成就、本机排行榜、图鉴和设置。选择武器和模式后点「进入游戏」。结算返回主菜单会回到选枪界面。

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

- [原版八幕序章](archive/prologue/) 包含原图、文案、播放器和样式。选枪界面不会读取旧序章标记或预取图片，生产构建也会排除归档。
- `configs/assets.json` 中 24 个音频地址暂留空。游戏沿用 Web Audio 合成声。补充文件可放入 `public/audio/`，填入形如 `./audio/menu.mp3` 的路径后重新构建。
- 五个模型位于 `src/assets/models/`，由 Three.js 的 GLTFLoader 加载。[模型来源](public/models/CREDITS.txt) · [第三方许可](public/THIRD-PARTY-NOTICES.txt)
- [玩法说明](SPEC/DESIGN.md) · [升级一览](SPEC/plan/升级一览.md) · [工程进度](SPEC/PROGRESS.md)

## 2D 美术接入

| 普通虫 · `normal` | 重甲虫 · `bucket` | 冲锋虫 · `charger` |
|:---:|:---:|:---:|
| ![普通虫](public/bugs/normal.png) | ![重甲虫](public/bugs/bucket.png) | ![冲锋虫](public/bugs/charger.png) |
| 行走时交替迈步，触角、短手和舌头随步伐摆动 | 蓝甲破裂时向两侧弹开，露出普通虫 | 角尖闪光时可以打断蓄力。冲刺时有扬尘，硬直时头顶转星 |

[第二阶段概念图](SPEC/art/phase-02/v1/) 对应的战斗部件和特效图集放在 [src/assets/bugs/](src/assets/bugs/)，图鉴使用相同部件渲染出的本地立绘。若图集尚未解码，游戏会继续显示原模型。

[ZombieField](src/game/zombies.ts) 负责姿态、射线检测和破甲位置。[BugSprites](src/game/bugSprites.ts) 在每帧使用最终相机位置确定朝向，以原头部命中盒中心定位眼线，将脚底对准地面。[分件动画](src/game/bugAnimation.ts) 读取行走步相和技能状态。瞄准时以头部、身体和护甲的原判定为准，触角、角尖和特效不增加命中范围。

`npm run verify` 覆盖[旧版射线对照](tests/unit/bug-hit-parity.test.ts)和[精灵显示测试](tests/unit/bug-sprites.test.ts)，包括破甲、突进、失守镜头、回放跳帧和首领召唤超出常规上限的情况。
