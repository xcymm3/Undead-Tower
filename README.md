# 深圳：最后守望者 · 2D 美术重构分支

![漫画深圳湾与三种机器人，使用游戏场景离屏渲染的布阵示例](SPEC/art/comic-bay.png)

`art-2d` 从独立版 `standalone` 的 `76be084` 分出，沿用 React、TypeScript、Three.js 和 Vite。游戏直接进入选枪界面。选枪和战斗共用漫画风的深圳湾。五把武器都采用白橙装甲和蓝色能量灯。双足机、重装履带机和涡轮冲锋机采用始终面向玩家的 2D 分件动画，其余敌人沿用 3D 模型。进入游戏、升级、结算和查看本机排行均可离线进行。原 Craft v347 恢复版保留在 `2.0` 分支。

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

## 漫画深圳湾

[海湾全景](src/assets/bay/sky.png) 将天空、春茧、春笋和水面画在一起。转动视角时，远岸跟随视线方向变化。[近景图集](src/assets/bay/props.png) 中的棕榈、三角梅、海洋馆、皮卡、路障、传送门、路灯、海报和长椅按场景坐标摆放。花叶随风摆动，传送门缓慢发光。步道、骑行道和平台保留透视与深度，在原地形上绘制色块和轮廓线。两张图都随游戏打包。

图集加载前会显示原有掩体模型。加载完成后，原模型继续负责射击遮挡与寻路。插画边缘与原模型的轮廓可能略有差异，树叶和传送门等装饰不额外挡枪。[地图回归测试](tests/unit/bay-collision-parity.test.ts) 对照换图前的 38 处导航边界、27 条射线和 3 个失守镜头。

## 科幻武器

![上排为步枪、栓动狙击枪和左轮手枪，下排为半自动手枪、P90 冲锋枪和四枪齐射。游戏离屏渲染局部画面](SPEC/art/comic-weapons.png)

[枪械造型](src/game/weaponDesigns.ts) 按可动骨骼分组。[装甲材质](src/game/weaponPaint.ts) 负责分色、轮廓线、技能染色和开火时的能量灯脉冲。选枪页、战斗栏和本机排行榜使用同一套[透明立绘](public/armory/)。

[动画绑定](src/game/weaponShell.ts) 沿用原 GLB 的枪口位置与动作，包含手枪滑套、左轮弹巢、狙击枪拉栓和 P90 上置电芯。左轮换弹时仍使用原装填器和弹药的蒙皮。双持和四枪各自采样动作，枪口位置、射线与枪械数值仍由原游戏逻辑控制。[回归测试](tests/unit/weapon-shell.test.ts) 检查可见部件、动作复位、能量灯和技能染色。

## 机器人分件动画

| 双足机 · `normal` | 重装履带机 · `bucket` | 涡轮冲锋机 · `charger` |
|:---:|:---:|:---:|
| ![双足机](public/robots/normal.png) | ![重装履带机](public/robots/bucket.png) | ![涡轮冲锋机](public/robots/charger.png) |
| 双腿交替迈步，临近防线时挥拳。瞄准正面圆灯 | 履带随行进滚动，蓝色装甲破裂后露出双足机。瞄准顶部横灯 | 机头 V 形灯闪烁时可以打断蓄力。冲刺时喷焰扬尘，硬直时涡轮熄火并出现蓝色电弧 |

[机器人概念图](SPEC/art/phase-02/v2/03-robots.png) 对应的战斗部件和特效图集放在 [src/assets/robots/](src/assets/robots/)，图鉴使用相同部件渲染出的本地立绘。若图集尚未解码，游戏会继续显示原模型。[旧虫群素材](SPEC/art/phase-03/bugs/) 仅供回看，不进入生产构建。

[ZombieField](src/game/zombies.ts) 负责姿态、射线检测和破甲位置。[RobotSprites](src/game/robotSprites.ts) 在每帧使用最终相机位置确定朝向，以原头部命中盒中心定位主传感器。[分件动画](src/game/robotAnimation.ts) 读取行走步相和技能状态。涡轮冲锋机的悬浮只影响显示。头部、身体和护甲沿用原来的命中判定，机械臂、涡轮外沿和特效不增加命中范围。

`npm run verify` 覆盖[旧版射线对照](tests/unit/robot-hit-parity.test.ts)和[精灵显示测试](tests/unit/robot-sprites.test.ts)，包括传感器定位、破甲、突进、失守镜头、回放跳帧和首领召唤超出常规上限的情况。
