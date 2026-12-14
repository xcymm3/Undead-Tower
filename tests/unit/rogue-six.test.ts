import { describe, it, expect } from 'vitest';
import { WEAPONS, WEAPON_IDS } from '../../src/game/weapons';
import { ActiveSkill } from '../../src/game/skills';
import { Arsenal } from '../../src/game/arsenal';
import { Firearm } from '../../src/game/firearm';
import { freshLevels, UPGRADES, UPGRADE_IDS, eligibleUpgrades, upgradeChoices, weaponStats, skillStats, upgradePreview, applyUpgrade, rollQualities, ROGUE_KEY, LEGACY_ROGUE_KEY, waveCounts, FREEZE_BURN_PER_LEVEL } from '../../src/game/rogue';
import { seededRandom } from '../../src/game/geometry';
import { Encounter } from '../../src/game/encounter';
import { createShot, finishShot, hitWithShot, projectileHits, projectileCount } from '../../src/game/combat';
import { LeaderboardStore, personalRecord } from '../../src/game/leaderboard';
import type { RunResult } from '../../src/game/config';
import type { WeaponId } from '../../src/game/weapons';
import { BoxGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { ZombieField } from '../../src/game/zombies';

describe('武器成长与稀有度', () => {
  it('通用扩容和左轮弹巢均按基础弹容比例取整', () => {
    const levels = freshLevels();
    for (const weapon of WEAPON_IDS) {
      const base = WEAPONS.find(gun => gun.id === weapon)!;
      expect(weaponStats(weapon, { ...levels, magazine: 1 }).capacity).toBe(Math.round(base.capacity * 1.2));
    }
    expect(weaponStats('revolver', { ...levels, revolver_draw: 1 }).capacity).toBe(Math.round(6 * 1.5));
    expect(weaponStats('revolver', { ...levels, magazine: 2, revolver_draw: 3 }).capacity).toBe(Math.round(6 * 2.9));
  });
  it.each(WEAPON_IDS)('%s 的候选只含已接入的专属，属性计算不污染基础或其他枪', weapon => {
    const bases = JSON.stringify(WEAPONS), levels = freshLevels(), ids = eligibleUpgrades(weapon);
    const exclusive = ids.filter(id => 'weapon' in UPGRADES[id]);
    expect(exclusive.length).toBeGreaterThanOrEqual(1);
    // 候选池 = 本武器的专属 + 通用升级（通用条目对所有枪都在池里）。
    expect(ids.length).toBeGreaterThan(exclusive.length);
    expect(ids.every(id => (UPGRADES[id].weapon === weapon) || UPGRADES[id].weapon === undefined)).toBe(true);
    expect(ids.every(id => UPGRADES[id].pending !== true)).toBe(true);
    for (const id of ids) {
      const previews = upgradePreview(weapon, levels, id);
      // 条件类专属只改命中时的倍率，不体现在静态数值上，允许预览为空。
      expect(previews.every(metric => Number.isFinite(metric.after) && metric.before !== metric.after)).toBe(true);
      levels[id] = Math.min(20, UPGRADES[id].max);
    }
    const stats = weaponStats(weapon, levels), base = WEAPONS.find(gun => gun.id === weapon)!;
    // 专属不一定加基础伤害（P90、手枪的成长在射速与技能上），这里核对基础定义没被改写。
    expect(JSON.stringify(WEAPONS)).toBe(bases);
    expect(stats.fireDuration).toBeLessThanOrEqual(stats.interval);
    expect(stats.automatic).toBe(base.automatic);
    // 有限上限的条目全部升满后，只剩不限级的通用升级可抽。
    for (const id of UPGRADE_IDS) if (UPGRADES[id].max !== Infinity) levels[id] = UPGRADES[id].max;
    const left = upgradeChoices(levels, seededRandom(1), weapon);
    expect(left.every(id => UPGRADES[id].max === Infinity && !('weapon' in UPGRADES[id]))).toBe(true);
  });
  it.each(WEAPON_IDS)('%s 专属按品质权重抽取：传奇 0.3、神话 0.15，无重复且确定性', weapon => {
    const levels = freshLevels(), rng = seededRandom(7919);
    const counts = new Map<string, number>();
    // 传奇专属权重 0.3，神话专属 0.15（带前置的先按它最终品质计，池子另有过滤）。
    const weightOf = (id: UpgradeId) => (UPGRADES[id].rarity === 'legendary' ? .3 : UPGRADES[id].rarity === 'mythic' ? .15 : 1);
    // 带前置的专属开局还进不了池，这里只统计当前就能抽到的条目。
    const drawable = eligibleUpgrades(weapon).filter(id => !UPGRADES[id].requires?.length && 'weapon' in UPGRADES[id]);
    const totalWeight = drawable.reduce((sum, id) => sum + weightOf(id), 0);
    let exclusiveDraws = 0;
    for (let i = 0; i < 30000; i++) {
      const choices = upgradeChoices(levels, rng, weapon);
      // 专属的品质直接由等级上限决定；通用升级才有滚品质。
      for (const id of choices) if ('weapon' in UPGRADES[id]) expect(rollQualities([id], rng)[id]).toBe(UPGRADES[id].rarity);
      expect(new Set(choices).size).toBe(3);
      if (!('weapon' in UPGRADES[choices[0]])) continue;
      exclusiveDraws++;
      counts.set(choices[0], (counts.get(choices[0]) ?? 0) + 1);
    }
    // 首张落在专属上的次数里，各条目的占比应当贴合它自己的权重。
    expect(exclusiveDraws).toBeGreaterThan(1000);
    for (const id of drawable) {
      expect(Math.abs((counts.get(id) ?? 0) / exclusiveDraws - weightOf(id) / totalWeight)).toBeLessThan(.05);
    }
    expect(upgradeChoices(levels, seededRandom(123), weapon)).toEqual(upgradeChoices(levels, seededRandom(123), weapon));
  });
  it('移除空档后重归一化，非法/错枪/满级/未接入的选择不修改状态', () => {
    const levels = freshLevels();
    levels.critical_chance = 10;
    expect(applyUpgrade('rifle', levels, ['critical_chance'], 'critical_chance')).toBeNull();
    for (const [rarity, factor] of [['common',1.3], ['rare',1.4], ['epic',1.5], ['legendary',1.6]] as const) {
      const next = applyUpgrade('rifle', levels, ['damage'], 'damage', {damage:rarity})!;
      expect(next.damage).toBe(1);
      expect(weaponStats('rifle', next).damage).toBeCloseTo(33 * factor);
      expect(upgradePreview('rifle', levels, 'damage', rarity)[0].after).toBeCloseTo(33 * factor);
    }
    // 错枪专属（步枪拿手枪的专属）必须被拒绝。
    expect(applyUpgrade('rifle', levels, ['pistol_luck'], 'pistol_luck')).toBeNull();
    expect(applyUpgrade('rifle', levels, [], 'duration')).toBeNull();
    expect(applyUpgrade('rifle', levels, ['duration'], 'duration')?.duration).toBe(1); expect(levels.duration).toBe(0);
  });
  it('专属按数据里的固定品质与等级上限生效，升满后退出候选', () => {
    for (const weapon of WEAPON_IDS) {
      for (const id of eligibleUpgrades(weapon).filter(item => 'weapon' in UPGRADES[item])) {
        const rarity = UPGRADES[id].rarity!;
        let levels = freshLevels();
        // 前置型专属（双重闪电等）：先把前置点成 1 级，它自己才进候选。
        for (const need of UPGRADES[id].requires ?? []) levels[need] = 1;
        const max = UPGRADES[id].max;
        for (let n = 1; n <= max; n++) {
          const qualities = rollQualities([id], () => 0);
          expect(qualities[id]).toBe(rarity);
          levels = applyUpgrade(weapon, levels, [id], id, qualities)!;
          expect(levels[id]).toBe(n);
          expect(levels.bonus?.[id]).toBeUndefined();
        }
        expect(applyUpgrade(weapon, levels, [id], id)).toBeNull();
        expect(upgradeChoices(levels, () => .99999, weapon)).not.toContain(id);
      }
    }
    expect(weaponStats('rifle', {...freshLevels(),rifle_core:1}).damage).toBeCloseTo(33 * 1.8);
  });

  it('武器初始技能、百分比持续和恢复速度分别按基础值计算', () => {
    // P90 的霜冻弹幕持续 5 秒（减速覆盖整段），冷却 16 秒。
    // 技能时长按枪名取，不跟数组下标绑定（枪械顺序随解锁门槛调整）。
    const timings: Record<string, [number, number]> = { rifle: [6,12], sniper: [8,16], revolver: [8,12], pistol: [8,12], p90: [5,16] };
    WEAPON_IDS.forEach(weapon => {
      const [duration,cooldown] = timings[weapon], levels = freshLevels();
      expect(skillStats(weapon, levels)).toMatchObject({duration,cooldown});
      const grown = applyUpgrade(weapon, levels, ['duration'], 'duration', {duration:'rare'})!;
      // 稀有品质 = 2 级：持续 +50%
      expect(skillStats(weapon, grown).duration).toBeCloseTo(duration * 1.5);
      expect(skillStats(weapon, {...grown,cooldown:4}).cooldown).toBeCloseTo(cooldown / 1.8);
    });
    expect(skillStats('p90', {...freshLevels(),p90_deepfreeze:3})).toMatchObject({slowDuration:5,slowFraction:.35});
  });

  it('无限狙杀每次成功开火仅判定一次，空射可回弹且不超过弹容', () => {
    const gun = new Firearm(WEAPONS.find(w => w.id === 'sniper')!);
    for (const [level, chance] of [[0,0],[1,.3],[2,.6],[3,.9]]) {
      const levels = {...freshLevels(), sniper_endless:level};
      const shot = createShot(gun.definition, levels, true, () => .99);
      expect(shot.skill.ammoRefundChance).toBeCloseTo(chance);
      for (const roll of [0,.349,.35,.699,.7,.999]) {
        gun.reset(); gun.ammo = 1;
        expect(gun.fire()).toBe(true);
        finishShot(shot, gun, () => roll);
        expect(gun.ammo).toBe(Number(roll < chance));
      }
      gun.reset(); finishShot(shot,gun,()=>0);
      expect(gun.ammo).toBe(gun.definition.capacity);
    }
    gun.ammo = 0;
    finishShot(createShot(gun.definition,{...freshLevels(),sniper_endless:3},false,()=>0),gun,()=>0);
    expect(gun.ammo).toBe(0);
  });
  it('各枪专属升级提供对应的武器和技能收益', () => {
    const l = freshLevels();
    expect(weaponStats('rifle', {...l,rifle_core:1}).damage).toBeGreaterThan(weaponStats('rifle',{...l,damage:1}).damage);
    expect(weaponStats('p90',{...l,p90_bolt:1}).interval).toBeLessThan(weaponStats('p90',{...l,rate:1}).interval);
    expect(weaponStats('pistol',{...l,pistol_armsrace:1}).capacity).toBeGreaterThan(weaponStats('pistol',{...l,magazine:1}).capacity);
    expect(weaponStats('sniper',{...l,sniper_barrel:1}).damage).toBeGreaterThan(weaponStats('sniper',{...l,damage:1}).damage);
    expect(weaponStats('revolver',{...l,revolver_draw:1}).reloadDuration).toBeLessThan(weaponStats('revolver',l).reloadDuration);
    // 条件类专属（杀戮时刻等）还没接入，技能倍率保持中性 1。
    expect(skillStats('rifle',{...l,rifle_slaughter:1}).damageMultiplier).toBe(1);
    // 霜冻弹幕持续 5 秒、减速固定 30%；冰冻三尺改成冰冻期间每秒伤害，不再抬减速。
    expect(skillStats('p90',{...l,p90_deepfreeze:1}).slowFraction).toBeCloseTo(.35);
    expect(skillStats('p90',{...l,p90_deepfreeze:3}).slowFraction).toBeCloseTo(.35);
    expect(FREEZE_BURN_PER_LEVEL * 3).toBe(600);
    expect(skillStats('p90',{...l,p90_deepfreeze:1}).slowDuration).toBeCloseTo(5);
    expect(skillStats('p90',l).slowFraction).toBeCloseTo(.35);
    expect(skillStats('p90',l).slowDuration).toBeCloseTo(5);
    expect(skillStats('pistol',{...l,pistol_barrage:1}).headshotBonus).toBe(0);
    // 致命锁定只加暴击伤害（+3 倍/级），不再提供暴击率。
    expect(skillStats('revolver',{...l,revolver_lock:1}).criticalChanceBonus).toBe(0);
    expect(skillStats('sniper',{...l,sniper_endless:1}).ammoRefundChance).toBe(.3);
  });
});

describe('技能计时与战斗', () => {
  it.each(WEAPON_IDS)('%s 的按下沿、拒绝、结束时才开始冷却、波间结束和新局重置', weapon => {
    const active = new ActiveSkill(), base = skillStats(weapon, freshLevels());
    expect(active.press(base, false)).toBe(false); expect(active.cooldownRemaining).toBe(0);
    expect(active.press(base, true)).toBe(false); active.release(); expect(active.press(base, true)).toBe(true);
    // 持续时间结束前不进入冷却，期间也不能再次激活。
    active.update(base.duration * .5);
    expect(active.cooldownRemaining).toBe(0); expect(active.active).toBe(true);
    active.release(); expect(active.press(base, true)).toBe(false);
    active.update(base.duration * .5 + .01);
    expect(active.active).toBe(false); expect(active.cooldownRemaining).toBeCloseTo(base.cooldown);
    active.release(); expect(active.press(base, true)).toBe(false);
    active.update(1); expect(active.cooldownRemaining).toBeCloseTo(base.cooldown - 1);
    // 波次结束提前收招：也从收招这一刻开始冷却，不做“免冷却”。
    active.reset(); active.press(base, true); active.update(1); active.end();
    expect(active.active).toBe(false); expect(active.cooldownRemaining).toBeCloseTo(base.cooldown);
    const grown = skillStats(weapon, {...freshLevels(),duration:4,cooldown:4});
    expect(grown.duration).toBeGreaterThan(base.duration); expect(grown.cooldown).toBeLessThan(base.cooldown);
    expect(grown.duration).toBeCloseTo(2 * base.duration); expect(grown.cooldown).toBeCloseTo(base.cooldown / 1.8);
    active.reset(); expect(active.snapshot()).toEqual({active:false,permanent:false,remaining:0,cooldownRemaining:0,endedRemaining:0,activations:0});
  });
  it.each(WEAPON_IDS)('%s 最后一发动作结束后自动换弹，使用原装填时长', weapon => {
    const arsenal = new Arsenal();
    arsenal.active = arsenal.requested = WEAPONS.findIndex(gun => gun.id === weapon);
    const gun = arsenal.gun;
    gun.ammo = 1;
    expect(arsenal.fire()).toBe(true);
    arsenal.update(0);
    expect(gun.reloading).toBe(false);
    arsenal.update(gun.definition.fireDuration);
    expect(gun.reloading).toBe(true);
    arsenal.update(0);
    expect(gun.ammo).toBe(0);
    arsenal.update(gun.definition.reloadDuration);
    expect(gun.ammo).toBe(gun.definition.capacity);
    arsenal.update(gun.definition.reloadDuration * gun.definition.capacity);
    expect(gun.ammo).toBe(gun.definition.capacity);
    expect(gun.reloading).toBe(false);
  });
  it('步枪超载期间空匣可持续射击，结束后立即恢复自动换弹', () => {
    const arsenal = new Arsenal();
    arsenal.gun.ammo = 0;
    arsenal.update(.01);
    expect(arsenal.gun.reloading).toBe(true);
    expect(arsenal.gun.canActivateSkill).toBe(true);
    arsenal.gun.startAmmoOverload();
    expect(arsenal.fire(true)).toBe(true);
    arsenal.update(1, true);
    expect(arsenal.gun.reloading).toBe(false);
    expect(arsenal.fire(true)).toBe(true);
    arsenal.update(1);
    expect(arsenal.gun.reloading).toBe(true);
  });
  it('步枪空匣超载遵守射速，结束后仍为空；重置军械库清除全部成长', () => {
    const gun = new Firearm(); gun.ammo = 0;
    expect(gun.fire()).toBe(false); expect(gun.fire(true)).toBe(true); expect(gun.fire(true)).toBe(false);
    gun.update(1); expect(gun.ammo).toBe(0); expect(gun.fire()).toBe(false);
    const arsenal = new Arsenal(); arsenal.guns[0].definition.damage = 999; arsenal.reset(); expect(arsenal.guns[0].definition.damage).toBe(33);
  });
  it('技能单发伤害、P90 减速到期、死者不受状态；死眼提高独立暴击概率', () => {
    const e = new Encounter(); const id=e.zombies[0].id;
    e.zombies[0].health=1000; e.zombies[0].maxHealth=1000;
    // 基础暴击率 10%：这里把暴击点满（+100 个百分点）以固定"必定暴击"，专心核对单发伤害。
    const critLevels = { ...freshLevels(), critical_chance: 10 };
    const pistol = createShot(weaponStats('pistol',critLevels),critLevels,true, () => .99);
    expect(projectileCount('pistol',true)).toBe(1); expect(projectileCount('pistol',false)).toBe(1);
    hitWithShot(e,pistol,id,false); expect(e.zombies[0].health).toBeCloseTo(1000 - 45 * 1.5);
    const frost=createShot(weaponStats('p90',freshLevels()),freshLevels(),true, () => .99);
    // 霜冻弹幕改为一次性全场减速，命中本身不再附带减速。
    hitWithShot(e,frost,id,false); expect(e.zombies[0].slowRemaining ?? 0).toBe(0);
    e.mode='survival'; e.startWave([],1); e.zombies=[{id:9,kind:'giant',health:2000,maxHealth:2000,armorHealth:0,x:0,z:-100,bornAt:0,downTime:0}];
    e.slow(9,.5,.1); e.update(.15,()=>null); expect(e.zombies[0].slowRemaining).toBe(0);
    // 致命锁定只加暴击伤害：这里点满暴击率，核对「1.5 + 3 = 4.5 倍」再乘爆头。
    const levels={...freshLevels(),revolver_lock:1,critical_chance:10};
    hitWithShot(e,createShot(weaponStats('revolver',levels),levels,true, () => .1),9,true);
    expect(e.zombies[0].health).toBeCloseTo(2000 - 180 * 4.5 * 2);
    e.hit(9,false,99999); expect(e.slow(9,.5,2)).toBe(false);
  });
  it('贯穿去重并由世界阻挡，非贯穿只命中首目标', () => {
    const shot = createShot(weaponStats('sniper', freshLevels()), freshLevels(), true, () => .99);
    const line = Array.from({length: 30}, (_, id) => ({id}));
    expect(projectileHits(line, hit => hit, shot.targetLimit)).toHaveLength(30);
    const hits=[{id:1},{id:1},{id:2},{id:null},{id:3}];
    const decode=(hit:typeof hits[number])=>hit.id===null?null:{id:hit.id};
    expect(projectileHits(hits,decode,5)).toEqual(hits.filter((_,i)=>i!==1&&i!==4));
    expect(projectileHits(hits,decode,2)).toEqual([{id:1},{id:2}]); expect(projectileHits(hits,decode,1)).toEqual([{id:1}]);
  });
  it('真实实例化身体射线贯穿两名敌人，但最近世界方块截断弹道', () => {
    const e = new Encounter(); e.mode = 'survival';
    e.zombies = [-15, -21].map((z, id) => ({ id, kind:'normal' as const, health:100, maxHealth:100, armorHealth:0, x:0, z, bornAt:0, downTime:0 }));
    const field = new ZombieField(); field.sync(e);
    const wall = new Mesh(new BoxGeometry(2, 3, .4), new MeshBasicMaterial()); wall.position.set(0,1.5,-18); wall.updateMatrixWorld(true);
    const ray = new Raycaster(new Vector3(0,1.25,9),new Vector3(0,0,-1));
    const open = projectileHits(ray.intersectObjects([field],false), hit=>field.decode(hit),2);
    expect(open.map(hit=>field.decode(hit)?.id)).toEqual([0,1]);
    const blocked = projectileHits(ray.intersectObjects([field,wall],false), hit=>field.decode(hit),2);
    expect(blocked.map(hit=>field.decode(hit)?.id)).toEqual([0,undefined]);
    field.dispose(); wall.geometry.dispose(); wall.material.dispose();
  });
});

describe('武器成绩隔离', () => {
  const result=(weapon:WeaponId, n=0, waves=0, kills=2):RunResult=>({id:`${weapon}-${n}`,difficulty:'hard',duration:20,kills,shots:1,hits:1,endedAt:'2026-09-04T00:00:00Z',rogue:{version:2,weapon,seed:1,completed:waves,failedWave:waves+1,waveKills:2,waveTotal:Object.values(waveCounts(waves + 1)).reduce((a,b)=>a+b),clearTime:0,levels:freshLevels()}});
  it('写榜保留结算 ID、波数、总击杀与武器，升级表不落盘', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    const entry = result('rifle');
    const run = entry.rogue!;
    run.levels = applyUpgrade('rifle', run.levels, ['damage'], 'damage', { damage: 'legendary' })!;
    run.completed = 3;
    run.failedWave = 4;
    run.waveTotal = Object.values(waveCounts(4)).reduce((a, b) => a + b);
    entry.kills = 321;
    new LeaderboardStore(storage, ROGUE_KEY).record(entry);
    const raw = values.get(ROGUE_KEY)!;
    expect(JSON.parse(raw)).toEqual({ version: 4, entries: [{ id: 'rifle-0', waves: 3, kills: 321, weapon: 'rifle' }] });
    expect(Object.keys((JSON.parse(raw) as { entries: object[] }).entries[0])).toEqual(['id', 'waves', 'kills', 'weapon']);
    expect(raw).not.toContain('levels');
    expect(raw).not.toContain('waveTotal');
  });
  it('旧版整份结算数组仍可读：退役武器、退役升级 id、超上限等级都不再决定有效性', () => {
    const entries = WEAPON_IDS.map(weapon => result(weapon, 0, 2, 20));
    entries[0].rogue!.levels = { ...freshLevels(), damage: 9, rifle_core: 9, pistol_deterrence: 1, shotgun_choke: 2 } as never;
    entries[1].rogue!.weapon = 'shotgun' as never;
    const storage = { getItem: () => JSON.stringify(entries), setItem: () => {} };
    expect(new LeaderboardStore(storage, ROGUE_KEY).read().map(entry => entry.id).sort())
      .toEqual(WEAPON_IDS.map(weapon => `${weapon}-0`).sort());
  });
  it('本机榜保留全部旧成绩，个人最佳按波数跨武器比较', () => {
    const data = new Map([[LEGACY_ROGUE_KEY, 'legacy bytes']]);
    const storage = { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
    const store = new LeaderboardStore(storage, ROGUE_KEY);
    for (const weapon of WEAPON_IDS) for (let n = 0; n < 11; n++) store.record(result(weapon, n, 3));
    expect(new LeaderboardStore(storage, ROGUE_KEY).read()).toHaveLength(WEAPON_IDS.length * 11);
    expect(data.get(LEGACY_ROGUE_KEY)).toBe('legacy bytes');
    expect(personalRecord(result('sniper', 0, 3), [{ id: 'pistol-0', waves: 5, kills: 1 }]).status).toBe('chasing');
  });
});


describe('技能结束反馈使用有效时间', () => {
  it('只在自然到期产生，波间中断后不会由冷却进度伪造结束提示', () => {
    const skill = new ActiveSkill();
    const stats = skillStats('pistol', freshLevels());
    skill.press(stats, true); skill.update(stats.duration - .1);
    expect(skill.snapshot().endedRemaining).toBe(0);
    skill.update(.2);
    expect(skill.snapshot().endedRemaining).toBeCloseTo(1.5);
    skill.update(1.5); expect(skill.snapshot().endedRemaining).toBe(0);
    skill.reset(); skill.press(stats, true); skill.update(1); skill.end();
    skill.update(stats.duration);
    expect(skill.snapshot().endedRemaining).toBe(0);
    expect(skill.snapshot().cooldownRemaining).toBeGreaterThan(0);
  });
});
