# 验证证据

- `raw/model-tuned/report.json`：调整前的最后完整诊断矩阵，证明专家按武器专属卡选择后，主构筑能进入目标区间附近；其后针对普通档偏离项做了最后一轮面板微调。
- `raw/replay-round-1/stdout.log`：使用 Chrome headless 的实际场景回放，未启动可见窗口或 Pointer Lock。已完成的步枪配对为普通 12 波、专家 21 波；P90 为普通 16 波、专家 19 波，因此中止该诊断批次并改为专家按武器优先选卡、重新调整 P90 基础伤害和专属射速。
- `npm test -- --run tests/unit/rogue-six.test.ts tests/unit/rogue-balance.test.ts`：39/39 通过。
- `npm run build`：生产构建通过。

尚未运行最后一轮数值的完整 12 场浏览器回放或全量单测；因此本项不能宣称 AC2–AC4 已完成。后续应先运行 `npm run balance:rogue -- --quick --profile regular,expert --output ...`，再运行完整 `npm run test:rogue:replay -- --assert --output ...`。
