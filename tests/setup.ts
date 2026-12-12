import { setDebugOverrides } from '../src/game/upgrades';

/**
 * `configs/upgrades.json` 的 `debug` 段是给手动试玩用的临时开关（暴击率下限锁 100%）。
 * 单元测试跑正式规则，所以这里统一关掉，避免断言被调试状态带偏；
 * 配置文件里它必须保持 false，这一点由 `tests/unit/config-params.test.ts` 直接读文件钉住。
 */
setDebugOverrides({ lockCriticalChance: false });
