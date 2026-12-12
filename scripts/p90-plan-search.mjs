import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-p90-plan',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { simulateRogueRun } = await server.ssrLoadModule('/scripts/rogue-model.ts');
  const { PROFILES } = await server.ssrLoadModule('/scripts/rogue-agent.ts');
  const { UPGRADES, RARITIES, isUpgradeAvailable, upgradeRarity, applyUpgrade, upgradePower,
    setTalentModifiers, weaponStats, criticalStats, PURE_SHOT_PER_LEVEL, STURDY_MAX_HEALTH_PER_LEVEL,
  } = await server.ssrLoadModule('/src/game/upgrades.ts');
  const { SURVIVAL } = await server.ssrLoadModule('/src/game/config.ts');
  const { TALENTS, talentEffects } = await server.ssrLoadModule('/src/game/talents.ts');

  const maxTalentLevels = Object.fromEntries(TALENTS.map(talent => [talent.id, talent.maxLevel]));
  const maxTalentEffects = talentEffects(maxTalentLevels);
  setTalentModifiers({
    damageScale: maxTalentEffects.damageScale,
    criticalBonus: maxTalentEffects.criticalBonus,
    luckScale: maxTalentEffects.luckScale,
    exclusiveGuarantee: maxTalentEffects.exclusiveGuarantee,
  });
  console.log('TALENTS', JSON.stringify({ levels: maxTalentLevels, effects: maxTalentEffects }));

  Object.assign(PROFILES.expert, { accuracy: 1, headshotShare: 1, interval: 0, acquireDelay: 0, reloadDelay: 0, skillDelay: 0 });

  // 玩家给定的 18 波方案（名称 → id）：狂风骤雨、冰雪蔓延、疾风枪机 ×3、强装药、纯净射击、
  // 快速装填、扩容弹匣、冰雪之怒 ×3、寒冷刺骨 ×3、强健体魄、非人体魄、不屈不挠。
  const PLAN = process.env.P90_PLAN_NO_STORM === '1'
    // 对照口径：只把第 1 波的狂风骤雨换成强装药，其余完全不变。
    ? ['damage', 'p90_spread',
      'p90_bolt', 'p90_bolt', 'p90_bolt',
      'damage', 'pure_shot', 'reload', 'magazine',
      'p90_wrath', 'p90_wrath', 'p90_wrath',
      'p90_chill', 'p90_chill', 'p90_chill',
      'sturdy', 'inhuman', 'undying']
    : ['p90_storm', 'p90_spread',
      'p90_bolt', 'p90_bolt', 'p90_bolt',
      'damage', 'pure_shot', 'reload', 'magazine',
      'p90_wrath', 'p90_wrath', 'p90_wrath',
      'p90_chill', 'p90_chill', 'p90_chill',
      'sturdy', 'inhuman', 'undying'];

  // 只接受史诗与传奇：通用卡固定按史诗结算（传奇权重为 0，普通/稀有被排除），
  // 专属卡的品质写在数据里，本来就只有史诗 / 传奇 / 神话。
  const qualityFor = id => upgradeRarity(id) ?? 'epic';
  const qualityLabel = quality => RARITIES[quality]?.label ?? quality;
  // 第 19 波之后的候选池：默认按玩家给出的三张（强装药 / 纯净射击 / 致命冲击），
  // P90_POST_POOL=all 时放开到全部输出类通用卡，用来验证「只点这三张」是否真的最优。
  const postPool = process.env.P90_POST_POOL === 'all'
    ? ['damage', 'magazine', 'reload', 'critical_damage', 'pure_shot', 'critical_chance', 'sturdy', 'inhuman', 'undying']
    : ['damage', 'pure_shot', 'critical_damage'];

  const dpsOf = (levels, coverage) => {
    const stats = weaponStats('p90', levels), crit = criticalStats('p90', levels);
    // 主循环封顶 60fps，P90 三发连点的名义射速会被压到 60 发/秒，评分必须按同一个上限算，
    // 否则「轻快扳机」这类升级会被高估。
    const rate = Math.min(1 / stats.interval, 60);
    const cycle = stats.capacity / rate + stats.reloadDuration;
    const critFactor = 1 + Math.min(1, crit.chance) * (Math.max(1, crit.multiplier) - 1);
    // 纯净射击只在技能未生效、且不在技能结束后 20 秒失效窗口里加伤，按实测有效比例折算。
    const pure = PURE_SHOT_PER_LEVEL * upgradePower(levels, 'pure_shot') * coverage;
    return stats.damage * (1 + pure) * (stats.headMultiplier ?? 2) * critFactor * stats.capacity / cycle;
  };

  const pickBest = (levels, coverage, pool) => {
    const legal = pool.filter(id => isUpgradeAvailable('p90', levels, id));
    if (!legal.length) return null;
    const base = dpsOf(levels, coverage);
    const ranked = legal.map(id => {
      const next = applyUpgrade('p90', levels, [id], id, { [id]: qualityFor(id) });
      return { id, gain: next ? dpsOf(next, coverage) / base : 0 };
    }).sort((a, b) => b.gain - a.gain || a.id.localeCompare(b.id));
    return ranked[0].id;
  };

  const seedCount = Number(process.env.P90_SEED_COUNT ?? 0);
  const seeds = process.env.P90_SEEDS
    ? process.env.P90_SEEDS.split(',').map(Number).filter(Number.isFinite)
    : seedCount > 0
      ? [13, ...Array.from({ length: seedCount }, (_, i) => 42031 + i * 177)]
      : [13, ...Array.from({ length: 20 }, (_, i) => 42031 + i * 177), 43978, 47695, 49465, 50704, 54244, 51943];
  const maxSeconds = Number(process.env.P90_MAX_SECONDS ?? 1800);
  const maxWaves = Number(process.env.P90_MAX_WAVES ?? 60);
  const noSkill = process.env.P90_NO_SKILL === '1';
  const results = [];

  for (const seed of seeds) {
    const notes = [];
    const run = simulateRogueRun({
      weapon: 'p90', profile: 'expert', seed, fps: 60, maxWaves, maxSeconds,
      useWaveUpgrades: true, allowAnyUpgrade: true, headOnly: true, endless: true,
      healthBonus: maxTalentEffects.maxHealthBonus,
      regenPerSecond: maxTalentEffects.regenPerSecond,
      qualityFor,
      noSkill,
      choose: (choices, levels, qualities, wave, runtime) => {
        const coverage = Math.min(1, Math.max(0, runtime?.pureCoverage ?? 1));
        const planned = PLAN[wave - 1];
        if (planned) {
          if (isUpgradeAvailable('p90', levels, planned)) return planned;
          const substitute = criticalStats('p90', levels).chance < 1
            ? (isUpgradeAvailable('p90', levels, 'critical_chance') ? 'critical_chance' : null)
            : pickBest(levels, coverage, postPool);
          notes.push(`第 ${wave} 波计划的 ${UPGRADES[planned].name} 不可用，改选 ${substitute ? UPGRADES[substitute].name : '无'}`);
          return substitute;
        }
        if (criticalStats('p90', levels).chance < 1) {
          if (isUpgradeAvailable('p90', levels, 'critical_chance')) return 'critical_chance';
          notes.push(`第 ${wave} 波暴击率已满级仍未到 100%`);
        }
        return pickBest(levels, coverage, postPool);
      },
    });
    results.push({ seed, run, notes });
    console.log('RUN', JSON.stringify({
      seed, completed: run.completed, failedWave: run.failedWave, seconds: +run.seconds.toFixed(1),
      kills: run.kills, revives: run.revives, pureCoverage: +run.pureCoverage.toFixed(3),
    }));
  }

  results.sort((a, b) => b.run.completed - a.run.completed || (b.run.failedWave ?? 99) - (a.run.failedWave ?? 99) || a.run.seconds - b.run.seconds);
  for (const { seed, run, notes } of results.slice(0, Number(process.env.P90_SHOW ?? 3))) {
    console.log('DETAIL', JSON.stringify({
      seed, completed: run.completed, failedWave: run.failedWave, seconds: +run.seconds.toFixed(1),
      kills: run.kills, shots: run.shots, headHits: run.headHits, revives: run.revives,
      pureCoverage: +run.pureCoverage.toFixed(3), stormHits: run.stormHits, spreadSlows: run.spreadSlows,
      maxHealth: Math.round(maxHealthValue(run)), notes,
      finalZombies: run.finalZombies.length,
      levels: Object.fromEntries(Object.entries(run.levels).filter(([key, value]) => key !== 'bonus' && (value > 0 || false))),
      bonus: run.levels.bonus,
      upgradeHistory: run.upgradeHistory.map(({ wave, selected, quality, shown }) => ({
        wave, name: selected ? UPGRADES[selected].name : null, quality: qualityLabel(quality), shown,
      })),
    }, null, 2));
  }

  const natural = results.filter(({ run }) => run.failed);
  console.log('SUMMARY', JSON.stringify({
    seeds: results.length,
    best: results[0] ? { seed: results[0].seed, completed: results[0].run.completed, failedWave: results[0].run.failedWave, seconds: +results[0].run.seconds.toFixed(1), censored: results[0].run.censored } : null,
    naturalFails: natural.length,
    worst: natural.length ? { seed: natural[natural.length - 1].seed, completed: natural[natural.length - 1].run.completed } : null,
    distribution: results.reduce((acc, { run }) => { const key = `w${run.completed}`; acc[key] = (acc[key] ?? 0) + 1; return acc; }, {}),
  }));

  function maxHealthValue(run) {
    const scale = (1 + STURDY_MAX_HEALTH_PER_LEVEL * upgradePower(run.levels, 'sturdy'))
      * ((run.levels.inhuman ?? 0) > 0 ? 2 : 1);
    return SURVIVAL.playerHealth * scale + maxTalentEffects.maxHealthBonus;
  }
} finally {
  await server.close();
}
