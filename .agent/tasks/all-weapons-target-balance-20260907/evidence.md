# 验证证据

- `raw/replay-final-tuned/report.json`：最终冻结数值的 12 场真实 Chrome headless 场景回放，校准状态 `PASS`，中位波次差 0、最大差 3、无缺口；未启动可见窗口或 Pointer Lock。
- 实际结束波次：步枪 15 / 21、P90 15 / 23、手枪 15 / 27、左轮 11 / 26、霰弹枪 10 / 21、狙击枪 15 / 23（每项依次为普通 / 专家）。全部普通档在 10–15，全部专家档在 20–30。
- 狙击的最后微调专项实景回放：`raw/target-sniper-duration84-regular/report.json` 为 15 波、`raw/target-sniper-duration84-expert/report.json` 为 23 波，均与场景模型差 0。
- `npm test -- --run tests/unit/rogue-six.test.ts tests/unit/rogue-balance.test.ts`：39/39 通过。
- `npm run build`：生产构建通过。
