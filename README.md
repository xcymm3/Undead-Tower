# 深圳：最后守望者 · 2D 美术重构分支

![深圳湾防线与全部 11 种机器人。游戏场景离屏渲染，采用展示队形并隐藏界面](SPEC/art/robot-roster.png)

`art-2d` 从独立版 `standalone` 的 `76be084` 分出，沿用 React、TypeScript、Three.js 和 Vite。游戏直接进入选枪界面。选枪和战斗共用漫画风的深圳湾。五把武器都采用白橙装甲和蓝色能量灯。包括首领在内的 11 种机器人均采用始终面向玩家的 2D 分件动画。进入游戏、升级、结算和查看本机排行均可离线进行。原 Craft v347 恢复版保留在 `2.0` 分支。

## 在线试玩

打开 [GitHub Pages 上的漫画版](https://xcymm3.github.io/Undead-Tower/)，使用支持 WebGL 2 的浏览器即可选枪开战。存档和排行榜保存在当前浏览器中，与本地开发地址的记录分开。

每次推送到 `art-2d`，[GitHub Actions](https://github.com/xcymm3/Undead-Tower/actions?query=branch%3Aart-2d) 都会执行 `npm run verify`。验证通过后，工作流将 `dist/` 发布到 GitHub Pages，再检查线上首页和[部署版本](https://xcymm3.github.io/Undead-Tower/revision.txt)。仓库的 Pages 发布源使用 GitHub Actions，`github-pages` 环境仅允许 `art-2d` 分支部署。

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

## 漫画科幻界面

下图使用实际 React 组件和游戏离屏渲染的场景，按示例进度展示三种界面。点击可查看大图。

| 选枪与模式 | 战斗与首领 | 波次升级 |
|:---:|:---:|:---:|
| [![选枪](SPEC/art/ui-armory.png)](SPEC/art/ui-armory.png) | [![战斗](SPEC/art/ui-battle.png)](SPEC/art/ui-battle.png) | [![升级](SPEC/art/ui-upgrade.png)](SPEC/art/ui-upgrade.png) |

- [选枪](src/ui/armory.css)展示五把武器的解锁进度。选择武器后可以查看基础伤害、弹容量、换弹时间和技能。普通模式启用辅助瞄准，硬核模式关闭辅助瞄准。
- [战斗](src/ui/comic-combat.css)将生命、技能和弹药放在画面下方。新机型登场时，倒计时旁会显示对应立绘和技能提示。首领血条分别标记召唤和无敌状态。
- [升级](src/ui/comic-upgrade.css)按品质着色。选中后卡片出现勾选标记和金色描边，确认进入下一波时生效。刷新会清除当前选择。小屏可以滚动查看长说明，底部操作按钮常驻。

三个界面共用[颜色与字体](tokens.css)和[按钮与弹窗样式](src/ui/comic-theme.css)。界面回归测试覆盖[选枪与战斗提示](tests/unit/comic-interface.test.ts)和[升级卡片、刷新与满级状态](tests/unit/comic-upgrade.test.ts)。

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

| 锥盾卫兵 · `cone` | 疾跑突击机 · `football` | 堡垒巨械 · `giant` | 熔核狂战机 · `berserker` |
|:---:|:---:|:---:|:---:|
| ![锥盾卫兵](public/robots/cone.png) | ![疾跑突击机](public/robots/football.png) | ![堡垒巨械](public/robots/giant.png) | ![熔核狂战机](public/robots/berserker.png) |
| 橙色锥帽保护头部，破甲后变成双足机 | 绿色面甲带双角，疾跑时脚跟喷焰。破甲后仍能高速前进 | 城垛形肩甲和重拳，步幅大、移速低。击碎外甲后露出较窄的拳臂 | 生命降至一半时熔核闪烁，举起尖刺拳加速进攻 |

| 相位跃迁机 · `wizard` | 声波指挥机 · `howler` | 轨道狙击机 · `sniper` | 节拍主宰 · `dancer` |
|:---:|:---:|:---:|:---:|
| ![相位跃迁机](public/robots/wizard.png) | ![声波指挥机](public/robots/howler.png) | ![轨道狙击机](public/robots/sniper.png) | ![节拍主宰](public/robots/dancer.png) |
| 中弹后相位环展开，双晶体放电，提示即将瞬移 | 双扬声器蓄力时脉动，获得加速的友军亮起薄荷绿光圈 | 三脚架固定，瞄准时抬起炮管，开火时炮口闪光并后坐 | 召唤时两侧音箱随节拍升降。仅半血无敌期间展开蓝色电弧护盾 |

[第 20 波首领半血召唤特写](SPEC/art/robot-boss.png) 使用游戏中的召唤逻辑。10 台重装履带机和 5 台特殊机从地面升起。普通召唤时首领仍可受伤。

[部件与特效图集](src/assets/robots/) 分为基础机型、装甲与近战机型、特殊机型和公共特效。各图集独立加载，未就绪的机体会先用简化机器人标出可瞄准的位置。图鉴使用同一套部件渲染出的[透明立绘](public/robots/)，旧存档仍按原代号解锁。[旧虫群素材](SPEC/art/phase-03/bugs/) 仅供回看，不进入生产构建。

[ZombieField](src/game/zombies.ts) 负责姿态、射线检测和破甲位置。[RobotSprites](src/game/robotSprites.ts) 在每帧使用最终相机位置确定朝向，以原头部命中盒中心定位主传感器。[分件动画](src/game/robotAnimation.ts) 和[各机型动作](src/game/robotVariants.ts) 读取行走步相和技能状态。头部、身体和护甲沿用原来的命中判定，机械臂、炮管、音箱和特效不增加命中范围。

`npm run verify` 覆盖[旧版射线对照](tests/unit/robot-hit-parity.test.ts)和[精灵显示测试](tests/unit/robot-sprites.test.ts)，包括传感器定位、破甲、突进、失守镜头、回放跳帧和首领召唤超出常规上限的情况。
