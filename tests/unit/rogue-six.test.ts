import { describe, it, expect } from 'vitest';
import { WEAPONS, WEAPON_IDS } from '../../src/game/weapons';
import { ActiveSkill } from '../../src/game/skills';
import { Arsenal } from '../../src/game/arsenal';
import { Firearm } from '../../src/game/firearm';
import { freshLevels, UPGRADES, eligibleUpgrades, upgradeChoices, weaponStats, skillStats, upgradePreview, applyUpgrade, rollQualities, ROGUE_KEY, LEGACY_ROGUE_KEY, waveCounts } from '../../src/game/rogue';
import { seededRandom } from '../../src/game/geometry';
import { Encounter } from '../../src/game/encounter';
import { createShot, finishShot, hitWithShot, projectileHits } from '../../src/game/combat';
import { LeaderboardStore, personalRecord, rankResults } from '../../src/game/leaderboard';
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
    expect(weaponStats('revolver', { ...levels, revolver_cylinder: 1 }).capacity).toBe(Math.round(6 * 1.5));
    expect(weaponStats('revolver', { ...levels, magazine: 2, revolver_cylinder: 3 }).capacity).toBe(Math.round(6 * 2.9));
  });
  it.each(WEAPON_IDS)('%s 的候选包含两项专属，属性计算不污染基础或其他枪', weapon => {
    const bases = JSON.stringify(WEAPONS), levels = freshLevels(), ids = eligibleUpgrades(weapon);
    expect(ids).toHaveLength(10); expect(ids.filter(id => 'weapon' in UPGRADES[id])).toHaveLength(2);
    for (const id of ids) {
      const previews = upgradePreview(weapon, levels, id);
      expect(previews.length, id).toBeGreaterThan(0);
      expect(previews.every(metric => Number.isFinite(metric.after) && metric.before !== metric.after)).toBe(true);
      levels[id] = Math.min(20, UPGRADES[id].max);
    }
    const stats = weaponStats(weapon, levels), base = WEAPONS.find(gun => gun.id === weapon)!;
    expect(stats.damage).toBeGreaterThan(base.damage); expect(stats.fireDuration).toBeLessThanOrEqual(stats.interval);
    expect(stats.automatic).toBe(base.automatic);
    expect(JSON.stringify(WEAPONS)).toBe(bases); expect(upgradeChoices(levels, seededRandom(1), weapon)).toHaveLength(3);
  });
  it.each(WEAPON_IDS)('%s 专属单项权重减半且固定传说，通用品质符合55/25/15/5（30000 次），无重复且确定性', weapon => {
    const levels = freshLevels(), rng = seededRandom(7919), frequencies = { common: 0, rare: 0, epic: 0, legendary: 0 };
    let commonPoolDraws = 0;
    const counts = new Map<string, number>();
    for (let i = 0; i < 30000; i++) {
      const choices = upgradeChoices(levels, rng, weapon);
      const rarity = rollQualities(choices, rng)[choices[0]]!;
      if ('weapon' in UPGRADES[choices[0]]) expect(rarity).toBe('legendary');
      else { frequencies[rarity]++; commonPoolDraws++; }
      counts.set(choices[0], (counts.get(choices[0]) ?? 0) + 1);
      expect(new Set(choices).size).toBe(3);
      expect(choices.every(id => eligibleUpgrades(weapon).includes(id))).toBe(true);
    }
    for (const id of eligibleUpgrades(weapon)) expect(Math.abs(counts.get(id)! / 30000 - ('weapon' in UPGRADES[id] ? 1/18 : 1/9))).toBeLessThan(.01);
    for (const [rarity, probability] of [['common', .55], ['rare', .25], ['epic', .15], ['legendary', .05]] as const) expect(Math.abs(frequencies[rarity] / commonPoolDraws - probability)).toBeLessThanOrEqual(.015);
    expect(upgradeChoices(levels, seededRandom(123), weapon)).toEqual(upgradeChoices(levels, seededRandom(123), weapon));
  });
  it('移除空档后重归一化，非法/错枪/满级选择不修改状态', () => {
    const levels = freshLevels();
    levels.reload = 4;
    expect(applyUpgrade('rifle', levels, ['reload'], 'reload')).toBeNull();
    for (const [rarity, factor] of [['common',1.2], ['rare',1.3], ['epic',1.4], ['legendary',1.6]] as const) {
      const next = applyUpgrade('rifle', levels, ['damage'], 'damage', {damage:rarity})!;
      expect(next.damage).toBe(1);
      expect(weaponStats('rifle', next).damage).toBeCloseTo(33 * factor);
      expect(upgradePreview('rifle', levels, 'damage', rarity)[0].after).toBeCloseTo(33 * factor);
    }
    expect(applyUpgrade('rifle', levels, ['pistol_partner'], 'pistol_partner')).toBeNull();
    expect(applyUpgrade('rifle', levels, [], 'duration')).toBeNull();
    expect(applyUpgrade('rifle', levels, ['duration'], 'duration')?.duration).toBe(1); expect(levels.duration).toBe(0);
  });
  it('专属固定传说、升满三级退出候选，显示的品质不再额外乘三', () => {
    for (const weapon of WEAPON_IDS) {
      for (const id of eligibleUpgrades(weapon).filter(id => 'weapon' in UPGRADES[id])) {
        let levels = freshLevels();
        for (let n = 1; n <= 3; n++) {
          const qualities = rollQualities([id], () => 0);
          expect(qualities[id]).toBe('legendary');
          levels = applyUpgrade(weapon, levels, [id], id, qualities)!;
          expect(levels[id]).toBe(n);
          expect(levels.bonus?.[id]).toBeUndefined();
        }
        expect(applyUpgrade(weapon, levels, [id], id)).toBeNull();
        expect(upgradeChoices(levels, () => .99999, weapon)).not.toContain(id);
      }
    }
    expect(weaponStats('rifle', {...freshLevels(),rifle_velocity:1}).damage).toBeCloseTo(33 * 1.8);
  });

  it('武器初始技能、百分比持续和恢复速度分别按基础值计算', () => {
    const timings = [[6,12],[5,5],[8,16],[8,16],[8,16]];
    WEAPON_IDS.forEach((weapon,i) => {
      const [duration,cooldown] = timings[i], levels = freshLevels();
      expect(skillStats(weapon, levels)).toMatchObject({duration,cooldown});
      const grown = applyUpgrade(weapon, levels, ['duration'], 'duration', {duration:'rare'})!;
      expect(skillStats(weapon, grown).duration).toBeCloseTo(duration * 1.375);
      expect(skillStats(weapon, {...grown,cooldown:4}).cooldown).toBeCloseTo(cooldown / 1.8);
    });
    expect(skillStats('p90', {...freshLevels(),p90_frost:3})).toMatchObject({slowDuration:20,slowFraction:.7});
  });

  it('无限狙杀每次成功开火仅判定一次，空射可回弹且不超过弹容', () => {
    const gun = new Firearm(WEAPONS.find(w => w.id === 'sniper')!);
    for (const [level, chance] of [[0,0],[1,.35],[2,.7],[3,1]]) {
      const levels = {...freshLevels(), sniper_pierce:level};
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
    finishShot(createShot(gun.definition,{...freshLevels(),sniper_pierce:3},false,()=>0),gun,()=>0);
    expect(gun.ammo).toBe(0);
  });
  it('各枪固定品质专属升级提供对应的武器和技能收益', () => {
    const l = freshLevels();
    expect(weaponStats('rifle', {...l,rifle_velocity:1}).damage).toBeGreaterThan(weaponStats('rifle',{...l,damage:1}).damage);
    expect(weaponStats('p90',{...l,p90_dense:1}).interval).toBeLessThan(weaponStats('p90',{...l,rate:1}).interval);
    expect([0,1,2,3].map(pistol_match => weaponStats('pistol',{...l,pistol_match}).capacity)).toEqual([15,38,60,83]);
    expect(weaponStats('sniper',{...l,sniper_caliber:1}).damage).toBeGreaterThan(weaponStats('sniper',{...l,damage:1}).damage);
    expect(weaponStats('revolver',{...l,revolver_cylinder:1}).reloadDuration).toBeLessThan(weaponStats('revolver',l).reloadDuration);
    expect(skillStats('rifle',{...l,rifle_overload:1}).damageMultiplier).toBe(2.1);
    expect(skillStats('p90',{...l,p90_frost:1}).slowFraction).toBeCloseTo(.7);
    expect(skillStats('pistol',{...l,pistol_partner:1}).headDamageMultiplier).toBe(3);
    expect(skillStats('revolver',{...l,revolver_deadeye:1}).criticalChanceBonus).toBe(.3);
    expect(skillStats('sniper',{...l,sniper_pierce:1}).ammoRefundChance).toBe(.35);
  });
});

describe('技能计时与战斗', () => {
  it.each(WEAPON_IDS)('%s 的按下沿、拒绝、冷却、波间结束和新局重置', weapon => {
    const active = new ActiveSkill(), base = skillStats(weapon, freshLevels());
    expect(active.press(base, false)).toBe(false); expect(active.cooldownRemaining).toBe(0);
    expect(active.press(base, true)).toBe(false); active.release(); expect(active.press(base, true)).toBe(true);
    active.update(base.duration / 2); expect(active.cooldownRemaining).toBe(0);
    active.update(base.duration / 2 + .25); expect(active.cooldownRemaining).toBeCloseTo(base.cooldown - .25);
    active.update(base.cooldown - .25); expect(active.press(base, true)).toBe(false);
    active.release(); expect(active.press(base, true)).toBe(true); active.update(1); active.end();
    expect(active.active).toBe(false); expect(active.cooldownRemaining).toBe(base.cooldown);
    const grown = skillStats(weapon, {...freshLevels(),duration:4,cooldown:4});
    expect(grown.duration).toBeGreaterThan(base.duration); expect(grown.cooldown).toBeLessThan(base.cooldown);
    expect(grown.duration).toBeCloseTo(2 * base.duration); expect(grown.cooldown).toBeCloseTo(base.cooldown / 1.8);
    active.reset(); expect(active.snapshot()).toEqual({active:false,remaining:0,cooldownRemaining:0,endedRemaining:0,activations:0});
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
  it('双持独立弹丸伤害、P90 减速到期、死者不受状态；死眼提高独立暴击概率', () => {
    const e = new Encounter(); const id=e.zombies[0].id;
    e.zombies[0].health=1000; e.zombies[0].maxHealth=1000;
    const pistol = createShot(weaponStats('pistol',freshLevels()),freshLevels(),true, () => .99);
    hitWithShot(e,pistol,id,false); hitWithShot(e,pistol,id,false); expect(e.zombies[0].health).toBeCloseTo(1000-45*2);
    const frost=createShot(weaponStats('p90',freshLevels()),freshLevels(),true, () => .99);
    hitWithShot(e,frost,id,false); expect(e.zombies[0].slowFraction).toBe(.7); expect(e.zombies[0].slowRemaining).toBe(5);
    e.mode='survival'; e.startWave([],1); e.zombies=[{id:9,kind:'giant',health:2000,maxHealth:2000,armorHealth:0,x:0,z:-100,bornAt:0,downTime:0}];
    e.slow(9,.5,.1); e.update(.15,()=>null); expect(e.zombies[0].slowRemaining).toBe(0);
    const levels={...freshLevels(),revolver_deadeye:1}; hitWithShot(e,createShot(weaponStats('revolver',levels),levels,true, () => .1),9,true);
    expect(e.zombies[0].health).toBe(1100); e.hit(9,false,99999); expect(e.slow(9,.5,2)).toBe(false);
  });
  it('双持按半个射击间隔补射，单发余弹不透支，孤高火力只提高技能爆头', () => {
    const gun = new Firearm(weaponStats('pistol', freshLevels()));
    gun.ammo = 2;
    expect(gun.fire(false, true)).toBe(true);
    expect(gun.ammo).toBe(1);
    gun.update(.10); expect(gun.fireOffhand()).toBe(false);
    gun.update(.01); expect(gun.fireOffhand()).toBe(true);
    expect(gun.ammo).toBe(0); expect(gun.shots).toBe(2); expect(gun.fireOffhand()).toBe(false);
    gun.reset(); gun.ammo = 1; gun.fire(false, true); gun.update(.22);
    expect(gun.fireOffhand()).toBe(false); expect(gun.ammo).toBe(0);
    for (const level of [0,1,2,3]) {
      const levels = { ...freshLevels(), pistol_partner: level };
      for (const active of [true,false]) for (const head of [true,false]) {
        const e = new Encounter(), target = e.zombies[0]; target.health = 1000;
        hitWithShot(e, createShot(gun.definition, levels, active, () => .99), target.id, head);
        expect(1000 - target.health).toBe(head ? 90 * (1 + (active ? 2 * level : 0)) : 45);
      }
    }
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
  const result=(weapon:WeaponId, n=0):RunResult=>({id:`${weapon}-${n}`,difficulty:'hard',duration:20,kills:2,shots:1,hits:1,endedAt:'2026-09-04T00:00:00Z',rogue:{version:2,weapon,seed:1,completed:0,failedWave:1,waveKills:2,waveTotal:Object.values(waveCounts(1)).reduce((a,b)=>a+b),clearTime:0,levels:freshLevels()}});
  it('混合品质逐次叠加，写榜再读取保留实际伤害', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } };
    const entry = result('rifle'), run = entry.rogue!;
    for (const rarity of ['rare', 'legendary', 'common'] as const) {
      run.levels = applyUpgrade('rifle', run.levels, ['damage'], 'damage', { damage: rarity })!;
    }
    run.completed = 3;
    run.failedWave = 4;
    run.ruleset = 'waves-v3';
    run.waveTotal = Object.values(waveCounts(4)).reduce((a,b) => a+b);
    new LeaderboardStore(storage, ROGUE_KEY).record(entry);
    const levels = new LeaderboardStore(storage, ROGUE_KEY).read()[0].rogue!.levels;
    expect(levels.damage).toBe(3);
    expect(weaponStats('rifle', levels).damage).toBeCloseTo(33 * 2.1);
  });
  it('旧版其余五把武器的成绩保留，退役武器退出排行榜', () => {
    const entries = WEAPON_IDS.map(weapon => result(weapon));
    for (const entry of entries) Object.assign(entry.rogue!.levels, { shotgun_choke: 0, shotgun_impact: 0 });
    const retired = { ...entries[0], id: 'retired', rogue: { ...entries[0].rogue!, weapon: 'shotgun' } };
    const storage = { getItem: () => JSON.stringify([...entries, retired]), setItem: () => {} };
    expect(new LeaderboardStore(storage, ROGUE_KEY).read().map(r => r.rogue!.weapon)).toEqual(WEAPON_IDS);
  });
  it('旧波表与超过三级的历史专属记录仍可读取，新成绩校验当前波表', () => {
    const entry = result('rifle'), run = entry.rogue!;
    Object.assign(run, {completed: 4, failedWave: 5, waveTotal: 44});
    run.levels.rifle_velocity = 4;
    expect(rankResults([entry])).toHaveLength(1);
    run.ruleset = 'skills-v2';
    expect(rankResults([entry])).toHaveLength(0);
    run.waveTotal = 42;
    expect(rankResults([entry])).toHaveLength(0);
    run.levels.rifle_velocity = 3; run.levels.damage = 1;
    expect(rankResults([entry])).toHaveLength(1);
    run.ruleset = 'waves-v3';
    expect(rankResults([entry])).toHaveLength(0);
    run.waveTotal = 37;
    expect(rankResults([entry])).toHaveLength(1);
  });
  it('合法一发多杀、每枪 TOP10、个人最佳不混枪、旧键不动', () => {
    const data=new Map([[LEGACY_ROGUE_KEY,'legacy bytes']]);
    const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
    const store=new LeaderboardStore(storage,ROGUE_KEY);
    for(const weapon of WEAPON_IDS) for(let n=0;n<11;n++)store.record(result(weapon,n));
    expect(new LeaderboardStore(storage,ROGUE_KEY).read()).toHaveLength(50);expect(data.get(LEGACY_ROGUE_KEY)).toBe('legacy bytes');
    expect(personalRecord(result('sniper'),[result('pistol')]).status).toBe('first');
    expect(rankResults([{...result('pistol'),rogue:{...result('pistol').rogue!,levels:{...freshLevels(),rifle_overload:1}}}])).toEqual([]);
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
