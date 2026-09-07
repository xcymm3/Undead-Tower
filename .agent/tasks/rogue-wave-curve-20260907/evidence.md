# Evidence: 肉鸽波次难度曲线调整

## 结果

- AC1：PASS。第 1 / 10 / 15 / 20 波普通僵尸为 10 / 20 / 22 / 24；总配额为 10 / 38 / 49 / 66。
- AC2：PASS。前二十波使用逐波配置；第 20 波后弱敌继续缓增并轮换增加角色敌人。
- AC3：PASS。既有首发顺序、种子洗牌和每秒 10 只刷新上限仍由 `waveEnemies` / `waveRate` 保持。
- AC4：PASS。`docs/ROGUE-SIX-DESIGN.md` 已写明三档目标、检查点和刷新斜率。
- AC5：PASS。只运行了波次定向单测和构建；未运行全量单测、E2E、平衡矩阵、回放或打包。

## 命令

| 命令 | 结果 |
| --- | --- |
| `npm.cmd run test -- tests/unit/rogue.test.ts --maxWorkers=1` | PASS，1 文件 / 12 测试 |
| `npm.cmd run build` | PASS，TypeScript 与 Vite 生产构建成功 |

## 限制

三档玩家目标是依据波次配额、刷新压力和升级节奏确立的设计假设，不是全量平衡模拟或人工试玩的结论。后续若需正式验收，应运行平衡矩阵与真实回放，并根据结果微调第 10、15、20 波检查点。
