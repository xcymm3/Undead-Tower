import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  cacheDir: 'node_modules/.vite-p90-perfect',
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
});

try {
  const { simulateRogueRun } = await server.ssrLoadModule('/scripts/rogue-model.ts');
  const { PROFILES } = await server.ssrLoadModule('/scripts/rogue-agent.ts');
  const { UPGRADES, RARITIES, eligibleUpgrades, isUpgradeAvailable, upgradeRarity, MYTHIC_MIN_WAVE, setTalentModifiers, weaponStats, criticalStats, applyUpgrade } = await server.ssrLoadModule('/src/game/upgrades.ts');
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

  // 模拟“玩家每一次能开火都命中头部”：没有反应延迟、没有空枪。
  Object.assign(PROFILES.expert, {
    accuracy: 1,
    headshotShare: 1,
    interval: 0,
    acquireDelay: 0,
    reloadDelay: 0,
    skillDelay: 0,
  });

  // 单一目标选择器：按升级后的 P90 边际 DPS 计算；专属机制用固定优先级。
  const policies = process.env.P90_POLICIES ? process.env.P90_POLICIES.split(',') : ['dps'];
  const dpsOf = (value) => {
    const stats = weaponStats('p90', value);
    const crit = criticalStats('p90', value);
    const rate = 1 / stats.interval;
    const cycle = stats.capacity / rate + stats.reloadDuration;
    const critFactor = 1 + Math.min(1, crit.chance) * (crit.multiplier - 1);
    return stats.damage * (stats.headMultiplier ?? 2) * critFactor * stats.capacity / cycle;
  };
  const rollable = ['common', 'rare', 'epic'].filter(rarity => RARITIES[rarity].weight > 0);
  // 本波三张展示卡的品质已经确定，按确定品质算收益；直选模式里选中项可能不在三张里，
  // 它实际应用时会重新滚一次品质，所以这里按品类权重求期望，而不是把它当成普通品质。
  const gainOf = (id, levels, qualities) => {
    const base = dpsOf(levels);
    const fixed = upgradeRarity(id);
    const known = qualities[id];
    const candidates = known ? [known] : fixed ? [fixed] : rollable;
    const certain = Boolean(known || fixed);
    let total = 0, weights = 0;
    for (const rarity of candidates) {
      const next = applyUpgrade('p90', levels, [id], id, { [id]: rarity });
      if (!next) return -Infinity;
      const weight = certain ? 1 : RARITIES[rarity].weight;
      total += weight * (dpsOf(next) / base);
      weights += weight;
    }
    return weights > 0 ? total / weights : -Infinity;
  };
  const score = (id, levels, qualities) => {
    const gain = gainOf(id, levels, qualities);
    if (!Number.isFinite(gain)) return -Infinity;

    if (id === 'p90_storm') return 100;
    if (id === 'p90_frostfield') return 80;
    if (id === 'p90_deepfreeze') return levels.p90_frostfield > 0 ? 65 : 0;
    if (id === 'p90_wrath') return levels.p90_frostfield > 0 ? 55 : 0;
    if (id === 'p90_spread') return levels.p90_frostfield > 0 ? 30 : 0;
    if (id === 'p90_chill') return levels.p90_frostfield > 0 ? 15 : 0;
    if (id === 'p90_bolt') return 22 * gain;
    if (id === 'damage' || id === 'rate' || id === 'magazine' || id === 'reload'
      || id === 'critical_chance' || id === 'critical_damage') return 25 * gain;
    if (id === 'sturdy') return 5;
    if (id === 'undying') return 6;
    if (id === 'inhuman') return 4;
    if (id === 'burn_soul') return 3;
    return 0;
  };

  const seedCount = Number(process.env.P90_SEED_COUNT ?? 0);
  const seeds = process.env.P90_SEEDS
    ? process.env.P90_SEEDS.split(',').map(Number).filter(Number.isFinite)
    : seedCount > 0
      ? [13, ...Array.from({ length: seedCount }, (_, i) => 42031 + i * 177)]
      : [13, ...Array.from({ length: 20 }, (_, i) => 42031 + i * 177), 43978, 47695, 49465, 50704, 54244];
  const maxSeconds = Number(process.env.P90_MAX_SECONDS ?? 3600);
  const maxWaves = Number(process.env.P90_MAX_WAVES ?? 60);
  const results = [];
  for (const policy of policies) for (const seed of seeds) {
    const run = simulateRogueRun({
      weapon: 'p90', profile: 'expert', seed, fps: 60, maxWaves, maxSeconds, useWaveUpgrades: true, allowAnyUpgrade: true, headOnly: true, endless: true,
      healthBonus: maxTalentEffects.maxHealthBonus,
      regenPerSecond: maxTalentEffects.regenPerSecond,
      choose: (choices, levels, qualities, wave) => {
        // 不限制在随机三张里：从 P90 可见池里取当前真正合法、未满级、前置满足的牌。
        const legal = eligibleUpgrades('p90').filter(id =>
          isUpgradeAvailable('p90', levels, id) && (wave >= MYTHIC_MIN_WAVE || upgradeRarity(id) !== 'mythic'));
        const ranked = legal.sort((a, b) => score(b, levels, qualities) - score(a, levels, qualities) || a.localeCompare(b));
        return ranked[0] ?? null;
      },
    });
    results.push({ policy, seed, completed: run.completed, failedWave: run.failedWave, seconds: run.seconds, kills: run.kills, shots: run.shots, headHits: run.headHits, levels: run.levels, choices: run.upgradeHistory, finalWave: run.finalWave, alive: run.alive, waveQueue: run.waveQueue, bossPhaseLocked: run.bossPhaseLocked, finalZombies: run.finalZombies, censored: run.censored, censorReason: run.censorReason });
    console.log('RUN', JSON.stringify({ policy, seed, completed: run.completed, failedWave: run.failedWave, seconds: +run.seconds.toFixed(1), kills: run.kills }));
  }

  results.sort((a, b) => b.completed - a.completed || b.failedWave - a.failedWave || a.seconds - b.seconds);
  const best = results[0];
  console.log('BEST', JSON.stringify({
    policy: best.policy, seed: best.seed, completed: best.completed, failedWave: best.failedWave,
    seconds: +best.seconds.toFixed(1), kills: best.kills, shots: best.shots, headHits: best.headHits,
    finalWave: best.finalWave, alive: best.alive, waveQueue: best.waveQueue, bossPhaseLocked: best.bossPhaseLocked,
    finalZombies: best.finalZombies,
    censored: best.censored, censorReason: best.censorReason,
    levels: best.levels, upgradeHistory: best.choices,
  }, null, 2));
  console.log('POLICY_BEST', JSON.stringify(policies.map(policy => {
    const top = results.filter(r => r.policy === policy)[0];
    return { policy, completed: top.completed, failedWave: top.failedWave, seed: top.seed };
  })));
} finally {
  await server.close();
}
