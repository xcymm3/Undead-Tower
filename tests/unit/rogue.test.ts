import { describe, it, expect, vi } from 'vitest';
import { Scene, PerspectiveCamera, Raycaster, Vector3 } from 'three';
import { waveCounts, waveEnemies, waveRate, freshLevels, pistolStats, upgradeChoices, UPGRADES, ROGUE_KEY } from '../../src/game/rogue';
import { seededRandom } from '../../src/game/geometry';
import { Encounter, type Zombie } from '../../src/game/encounter';
import { Navigation, NAV_RADIUS } from '../../src/game/navigation';
import { CrowdMovement } from '../../src/game/movement';
import { teleportPoint, resolveWizardTeleports } from '../../src/game/teleport';
import { createShot, hitWithShot } from '../../src/game/combat';
import { WEAPONS } from '../../src/game/weapons';
import { ZOMBIE_TYPES, type ZombieKind, type RunResult } from '../../src/game/config';
import { createWorld } from '../../src/game/world';
import { SpawnDirector } from '../../src/game/spawn';
import { ZombieField } from '../../src/game/zombies';
import { bodyHits } from '../../src/game/zombieRig';
import { rankEntries, LeaderboardStore, personalRecord, LEADERBOARD_KEY } from '../../src/game/leaderboard';
const actor = (kind: ZombieKind, x = 0, z = -30): Zombie => ({ id: 1, kind, x, z, health: ZOMBIE_TYPES[kind].health, maxHealth: ZOMBIE_TYPES[kind].health, armorHealth: ZOMBIE_TYPES[kind].armor, downTime: 0, bornAt: 0 });

describe('肉鸽波次与升级', () => {
  it('名单总量固定且增长，新怪按设计引入，种子可重放', () => {
    let previousTotal = 0;
    for (let wave = 1; wave <= 100; wave++) {
      const counts = waveCounts(wave);
      const currentTotal = Object.values(counts).reduce((a,b) => a+b);
      expect(currentTotal).toBeGreaterThanOrEqual(previousTotal); previousTotal = currentTotal;
      expect(waveEnemies(wave, seededRandom(31))).toEqual(waveEnemies(wave, seededRandom(31)));
      expect(waveRate(wave)).toBeLessThanOrEqual(2);
    }
    expect(waveCounts(2).football).toBe(0);
    expect(waveEnemies(3, seededRandom(1))[0]).toBe('football');
    expect(waveEnemies(4, seededRandom(1))[0]).toBe('wizard');
    // 第 2、4 波是新增的插入波（普通 12/路障 3、普通 15/路障 4/铁桶 2/巫师 1）。
    const totals = [1,2,3,4].map(wave => Object.values(waveCounts(wave)).reduce((a,b) => a+b));
    expect(totals).toEqual([10,15,19,22]);
    expect(waveRate(1)).toBe(1.6);
    // 单只间隔最快 0.5 秒（2 只/秒）后不再加快。
    expect(waveRate(4)).toBeCloseTo(21 / 11, 5);
    expect(waveRate(5)).toBe(2);
    const late = waveCounts(30);
    expect(late.normal).toBeGreaterThanOrEqual(waveCounts(20).normal);
    expect(late.berserker + late.giant + late.charger + late.howler).toBeGreaterThan(0);
  });
  it('暂时全歼不提前过波，失败出生重试不丢名额，最终只生成固定总数', () => {
    const encounter = new Encounter(); encounter.reset('survival', 'hard'); encounter.startWave(['normal','cone'], 1);
    encounter.update(.1, () => null); expect(encounter.totalSpawned).toBe(0);
    encounter.update(.1, () => ({x: 0,z:-100})); expect(encounter.totalSpawned).toBe(1);
    encounter.hit(encounter.zombies[0].id, true, 1000); expect(encounter.waveCleared).toBe(false);
    encounter.update(2, () => ({x:0,z:-100})); expect(encounter.totalSpawned).toBe(2);
    encounter.hit(encounter.zombies.find(z => z.health > 0)!.id, true, 1000); expect(encounter.waveCleared).toBe(true);
    encounter.update(20, () => ({x:0,z:-100})); expect(encounter.totalSpawned).toBe(2);
  });
  it('占满槽位时保留名额，回收后继续投放', () => {
    const encounter = new Encounter(); encounter.reset('survival','hard'); encounter.startWave(['wizard'],10);
    encounter.zombies = Array.from({length:256}, (_,id) => ({...actor('normal',id*4,-10000), id}));
    encounter.update(.1, () => ({x:0,z:-1000})); expect(encounter.waveQueue).toEqual(['wizard']);
    encounter.zombies.pop(); encounter.update(.1, () => ({x:0,z:-1000})); expect(encounter.waveQueue).toEqual([]);
  });
  it('波内投放率保留分数余量，不因帧率改变总数', () => {
    const counts = [20, 60, 144].map(fps => {
      const encounter = new Encounter(); encounter.reset('survival', 'hard'); encounter.startWave(Array(100).fill('normal'), 2.15);
      for (let frame = 0; frame < fps * 10; frame++) encounter.update(1 / fps, () => ({ x: 0, z: -10000 }));
      return encounter.waveSpawned;
    });
    expect(counts).toEqual([21, 21, 21]);
  });
  it('升级公式、满级池与动画时长保持一致，不修改全局配置', () => {
    const levels = freshLevels(), base = pistolStats(levels);
    levels.damage=2; expect(pistolStats(levels).damage * 2).toBeCloseTo(126);
    for (const id of ['damage','rate','magazine','reload','critical_chance'] as const) levels[id]=Math.min(5,UPGRADES[id].max);
    const max = pistolStats(levels); expect(max.damage).toBe(90); expect(max.headMultiplier).toBe(2); expect(max.capacity).toBe(30);
    expect(max.fireDuration).toBeLessThanOrEqual(max.interval); expect(max.reloadDuration).toBeCloseTo(1.7/2); // 装填不再限 4 级
    levels.critical_chance = 10;
    expect(upgradeChoices(levels, seededRandom(1))).not.toContain('critical_chance');
    expect(new Set(upgradeChoices(freshLevels(), seededRandom(1))).size).toBe(3); expect(base.damage).toBe(45);
  });
});
describe('高级僵尸', () => {
  it('连续步枪命中，存活巫师只反应一次，死亡者不瞬移', () => {
    const nav = new Navigation([]), e = new Encounter(); e.reset('survival', 'hard');
    const z = actor('wizard'); e.zombies = [z];
    // 暴击点满保证每一枪都暴击，伤害公式才是一个定值。
    const critLevels = { ...freshLevels(), critical_chance: 10 };
    const shot = createShot(WEAPONS.find(w => w.id === 'rifle')!, critLevels, false, () => .99);
    for (let i = 0; i < 3; i++) hitWithShot(e, shot, z.id, false);
    expect(z.x).toBe(0); expect(z.z).toBe(-30);
    expect(z.health).toBe(ZOMBIE_TYPES.wizard.health - shot.weapon.damage * 1.5 * 3);
    expect(resolveWizardTeleports(.49, e.zombies, nav, () => true, seededRandom(77))).toEqual([]);
    e.elapsed = .49; e.hit(z.id, false, 1);
    const events = resolveWizardTeleports(.5, e.zombies, nav, () => true, seededRandom(77));
    expect(events).toHaveLength(1);
    expect(Math.hypot(z.x, z.z - 9)).toBeCloseTo(39, 10);
    e.hit(z.id, false, 1); e.hit(z.id, true, 10000);
    const random = vi.fn(() => .5);
    expect(resolveWizardTeleports(1, e.zombies, nav, () => true, random)).toEqual([]);
    expect(random).not.toHaveBeenCalled();
    expect(resolveWizardTeleports(1, [actor('wizard')], nav, () => true, random)).toEqual([]);
  });
  it('速度倍率、掉护甲后物种与总生命保持正确', () => {
    for (const [kind,speed] of [['normal',1.4],['football',2.8],['giant',.7],['wizard',1.4]] as const) {
      const z=actor(kind); new CrowdMovement().advance([z],1,1.4); expect(z.z+30).toBeCloseTo(speed);
    }
    const e=new Encounter(); e.reset('survival','hard');
    for (const kind of ['football','giant'] as const) { e.zombies=[actor(kind)]; e.hit(1,false,ZOMBIE_TYPES[kind].armor); expect(e.zombies[0].kind).toBe(kind); expect(e.zombies[0].armorHealth).toBe(0); expect(e.zombies[0].health).toBe(ZOMBIE_TYPES[kind].health-ZOMBIE_TYPES[kind].armor); }
  });
  it('瞬移保持半径且不进入障碍、其他敌人或不可见区域，无候选时原地', () => {
    const nav=new Navigation([]), z=actor('wizard');
    const point=teleportPoint(z,[z],nav,p=>p.x>0,seededRandom(77)); expect(point).not.toBeNull();
    expect(Math.hypot(point!.x,point!.z-9)).toBeCloseTo(39,10); expect(point!.x).toBeGreaterThan(0);
    expect(teleportPoint(z,[z],nav,()=>false,seededRandom(77))).toBeNull();
    const other={...actor('giant',point!.x,point!.z),id:2};
    const blocked=teleportPoint(z,[z,other],nav,p=>Math.hypot(p.x-point!.x,p.z-point!.z)<.1,seededRandom(77)); expect(blocked).toBeNull();
  });
  it('巨人头部真实可命中，护甲移除不残留碰撞', () => {
    const e=new Encounter(); e.reset('survival','hard'); e.zombies=[actor('giant')]; const field=new ZombieField(); field.sync(e);
    const ray=new Raycaster(new Vector3(0,1.83*2.5,10),new Vector3(0,0,-1));
    expect(field.decode(ray.intersectObject(field)[0])).toEqual({id:1,head:true});
    e.hit(1,false,1000); field.sync(e);
    const armorParts = bodyHits('giant').filter(part => part.armor).length;
    expect(armorParts).toBeGreaterThan(0);
    expect(field.captureArmor(1,'giant')).toHaveLength(armorParts);
    expect(field.captureArmor(1,'giant').length).toBeGreaterThan(0); field.dispose();
  });
  it('真实场景存在巨人宽通道，整个身体一路无碰撞抵达', () => {
    vi.stubGlobal('document',{createElement:()=>({getContext:()=>({fillRect(){},strokeRect(){},fillText(){}})})});
    try {
      const world=createWorld(new Scene()), nav=new Navigation(world.obstacles,NAV_RADIUS*2.5);
      const camera=new PerspectiveCamera(61,1.6,.025,220); camera.position.set(0,4.8,9); camera.rotation.x=-.105; camera.updateMatrixWorld();
      const spawns=new SpawnDirector(seededRandom(31)); let tested=0;
      for(let i=0;i<32 && tested<4;i++) {
        const spawn=nav.spawn(spawns.next(camera)); if(!spawn)continue;
        const z=actor('giant',spawn.x,spawn.z), movement=new CrowdMovement(undefined,nav); let failed=false;
        for(let j=0;j<5000 && !failed;j++){const before={...z}; failed=movement.advance([z],.05,1.4).failed; expect(nav.clear(before,z)).toBe(true);}
        expect(failed,`巨人入口 ${spawn.spawnZone}`).toBe(true); tested++;
      }
      expect(tested).toBe(4);
    } finally {vi.unstubAllGlobals();}
  },20000);
});
describe('波数榜', () => {
  const result=(id:string,completed:number,kills:number):RunResult=>({id,difficulty:'hard',duration:100,kills,shots:100,hits:100,endedAt:'2026-09-04T00:00:00Z',rogue:{version:2,weapon:'pistol',seed:1,completed,failedWave:completed+1,waveKills:0,waveTotal:Object.values(waveCounts(completed + 1)).reduce((sum, count) => sum + count),clearTime:0,levels:{...freshLevels(),damage:completed}}});
  it('只按通过波数与总击杀排序，个人纪录按波数',()=>{
    const a=result('a',2,3), b=result('b',2,4), c=result('c',3,0);
    expect(rankEntries([a,b,c].map(entry=>({id:entry.id,waves:entry.rogue!.completed,kills:entry.kills}))).map(entry=>entry.id)).toEqual(['c','b','a']);
    expect(personalRecord(c,[{id:'a',waves:2,kills:3}]).difference).toBe(1); expect(personalRecord(b,[{id:'a',waves:2,kills:3}]).status).toBe('tied');
    // 波数必须是整数：手改出来的小数不会成为一条成绩。
    expect(rankEntries([{id:'x',waves:1.5,kills:0}])).toHaveLength(0);
  });
  it('新榜独立保存，不改旧榜，重新读取与原数据一致',()=>{
    const data=new Map([[LEADERBOARD_KEY,'old']]); const storage={getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
    const store=new LeaderboardStore(storage,ROGUE_KEY); store.record(result('a',1,2)); expect(data.get(LEADERBOARD_KEY)).toBe('old'); expect(new LeaderboardStore(storage,ROGUE_KEY).read()).toEqual([{id:'a',waves:1,kills:2,weapon:'pistol'}]);
  });
});
