import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createServer } from 'vite';

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
const load = name => server.ssrLoadModule('/src/game/' + name + '.ts');
try {
  const { prepareWeapon } = await load('weapon');
  const { WEAPONS } = await load('weapons');
  assert.equal(WEAPONS.length, 5);
  const pistolIndex = WEAPONS.findIndex(gun => gun.id === 'pistol');
  const pistol = WEAPONS[pistolIndex];
  assert.equal(pistol.id, 'pistol');
  const bytes = await readFile(new URL('../public/models/pistol.glb', import.meta.url));
  const gltf = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  gltf.scene.animations = gltf.animations;
  const rig = prepareWeapon(gltf.scene, pistol);
  assert.ok(Number.isFinite(rig.holder.scale.x) && rig.holder.scale.x > 0);
  assert.ok(Math.abs(rig.muzzleZ + pistol.length * .72) < 1e-6);
  const idle = rig.diagnostics().bones;
  for (const kind of ['fire', 'reload']) {
    assert.ok(rig.clips[kind].duration > 0);
    assert.ok(rig.clips[kind].tracks.length > 0);
    const animated = [.15, .3, .5, .7].some(progress => {
      rig.sample(kind, progress);
      return rig.diagnostics().bones.some((bone, i) =>
        bone.position.some((value, j) => Math.abs(value - idle[i].position[j]) > 1e-4) ||
        bone.quaternion.some((value, j) => Math.abs(value - idle[i].quaternion[j]) > 1e-4));
    });
    assert.ok(animated, kind + ' must move a bone');
    rig.sample('idle');
    assert.deepEqual(rig.diagnostics().bones, idle);
  }
  console.log('PASS converted GLB, animated bones, restore pose, muzzle scale');

  const { Encounter } = await load('encounter');
  const { ZombieField } = await load('zombies');
  const { createWorld } = await load('world');
  const { pointerToNdc, weaponQuaternion } = await load('aim');
  const { CONFIG } = await load('config');
  const { frameClocks } = await load('timing');
  const { Arsenal } = await load('arsenal');
  const scene = new THREE.Scene();
  const world = createWorld(scene);
  const targets = new ZombieField();
  const encounter = new Encounter();
  scene.add(targets);
  targets.sync(encounter);
  scene.updateMatrixWorld(true);
  assert.equal(encounter.zombies.length, 4);
  const target = encounter.zombies[1];
  const camera = new THREE.PerspectiveCamera(CONFIG.camera.fov, 1.6, .025, 220);
  camera.position.set(0, CONFIG.camera.height, 9); camera.rotation.x = -.105; camera.updateMatrixWorld(true);
  const center = new THREE.Vector3(target.x, 1.83, target.z).project(camera);
  const screen = pointerToNdc((center.x+1)*640,(1-center.y)*400,{left:0,top:0,width:1280,height:800});
  const aim = new THREE.Raycaster();
  aim.setFromCamera(screen, camera);
  const surfaces = [...world.surfaces, targets];
  const hit = aim.intersectObjects(surfaces, false)[0];
  assert.equal(targets.decode(hit)?.id, target.id);
  const grip = new THREE.Vector3(.38,-.32,-1.16);
  const pose = weaponQuaternion(grip, camera.worldToLocal(hit.point.clone()));
  const muzzle = camera.localToWorld(new THREE.Vector3(0,0,rig.muzzleZ).applyQuaternion(pose).add(grip));
  const flight = hit.point.clone().sub(muzzle).normalize();
  const impact = new THREE.Raycaster(muzzle, flight).intersectObjects(surfaces, false)[0];
  assert.equal(targets.decode(impact)?.id, target.id);
  assert.equal(targets.decode(impact)?.head, true);
  const away = new THREE.Raycaster(); away.setFromCamera(new THREE.Vector2(.85,.8),camera);
  assert.equal(targets.decode(away.intersectObjects(surfaces,false)[0]), null);

  // Exercise the production Game methods with a flat backdrop so every unobstructed
  // shot has a measurable impact, including shots near each corner of the canvas.
  const { Game } = await load('Game');
  const { freshLevels: baseLevels } = await load('upgrades');
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(500,500), new THREE.MeshBasicMaterial());
  backdrop.position.z = -25;
  backdrop.updateMatrixWorld(true);
  const root = new THREE.Group();
  const muzzleNode = new THREE.Object3D();
  muzzleNode.position.z = rig.muzzleZ;
  root.add(muzzleNode); camera.add(root);
  const crosshair = new Map();
  const fixture = Object.assign(Object.create(Game.prototype), {
    phase: 'playing', selectedWeapon: 'pistol', camera, scene, encounter, zombieField: targets,
    world: { surfaces: [backdrop] }, arsenal: new Arsenal(), skill: { active: false },
    weapon: { loaded: true, root, muzzle: muzzleNode, offhand: new THREE.Group(), animate() {} },
    raycaster: new THREE.Raycaster(), aim: new THREE.Vector2(), aimPoint: new THREE.Vector3(),
    levels: baseLevels(), criticalRandom: () => .9, recoil: 0, hitCount: 0, headHitCount: 0,
    host: { dataset: {}, style: { setProperty: (k,v) => crosshair.set(k,v) } },
    audio: { shot() {}, tone() {} }, callbacks: { onHit() {} }, publish() {},
    addEffect: () => new THREE.Object3D(),
  });
  const samples = [[.04,.06], [.87,.09], [.5,.5], [.13,.82], [.96,.94]];
  for (const [width,height,scale] of [[1280,800,1],[2560,1080,.8],[1000,1000,1.25],[600,900,.75]]) {
    camera.aspect = width / height; camera.updateProjectionMatrix();
    const bounds = { left: 37.5, top: 29.25, width: width*scale, height: height*scale };
    fixture.renderer = { domElement: { getBoundingClientRect: () => bounds } };
    const head = new THREE.Vector3(target.x,1.83,target.z).project(camera);
    const headUV = [(head.x+1)/2,(1-head.y)/2];
    for (const uv of [...samples, headUV]) {
      const [u,v] = uv;
      fixture.pointerClient = new THREE.Vector2(bounds.left + u*bounds.width, bounds.top + v*bounds.height);
      fixture.syncPointerAim();
      fixture.arsenal.reset();
      fixture.arsenal.active = fixture.arsenal.requested = pistolIndex;
      fixture.updateAim(); target.health = target.maxHealth;
      targets.sync(encounter); fixture.shoot();
      const projected = new THREE.Vector3().fromArray(fixture.lastShot.impact).project(camera);
      assert.ok(Math.abs(((projected.x+1)/2-u)*bounds.width)<.01);
      assert.ok(Math.abs(((1-projected.y)/2-v)*bounds.height)<.01);
      assert.ok(Math.abs(parseFloat(crosshair.get('--aim-x'))-u*100)<1e-7);
      assert.ok(Math.abs(parseFloat(crosshair.get('--aim-y'))-v*100)<1e-7);
      if (uv === headUV) assert.equal(fixture.lastShot.hitTarget,target.id);
    }
    assert.equal(camera.rotation.x, CONFIG.camera.pitch);
    assert.equal(camera.rotation.y, 0);
  }
  target.health = target.maxHealth;
  console.log('PASS 24 actual Game shots across four viewport sizes with scaled/offset canvases');

  const arsenal = new Arsenal();
  arsenal.active = arsenal.requested = pistolIndex;
  assert.equal(arsenal.gun.ammo, 15);
  assert.ok(arsenal.fire()); assert.equal(arsenal.gun.ammo, 14);
  assert.equal(arsenal.fire(), false);
  arsenal.update(.25); assert.ok(arsenal.reload()); arsenal.update(.35);
  const remaining = arsenal.gun.reloadRemaining;
  encounter.hit(target.id, true, 100);
  const down = target.downTime;
  for (let i=0; i<80; i++) {
    const clock = frameClocks('paused',0,.1);
    arsenal.update(clock.player); encounter.update(clock.enemy, () => null);
  }
  assert.equal(arsenal.gun.reloadRemaining, remaining); assert.equal(target.downTime, down);
  assert.equal(arsenal.fire(), false);
  for (let i=0; i<31; i++) {
    const clock = frameClocks('playing',0,.1);
    arsenal.update(clock.player); encounter.update(clock.enemy, () => null);
  }
  assert.equal(arsenal.gun.ammo,15); assert.equal(encounter.alive,4);
  assert.equal(encounter.zombies[1].id, target.id);
  console.log('PASS practice target, screen ray, muzzle ray, miss, reload, pause clocks and respawn');

  const { waveEnemies, waveRate, freshLevels, upgradeChoices, applyUpgrade, weaponStats } = await load('rogue');
  const levels = freshLevels();
  encounter.reset('survival','hard');
  const wave = waveEnemies(1, Math.random);
  encounter.startWave(wave,waveRate(1));
  for (let i=0; i<1200 && !encounter.waveCleared; i++) {
    encounter.update(.05, () => ({ x: 0, z: -30 }));
    for (const zombie of encounter.zombies.filter(z => z.health > 0)) encounter.hit(zombie.id, true, 100);
  }
  assert.ok(encounter.waveCleared);
  assert.equal(encounter.waveKills, wave.length);
  const offers = upgradeChoices(levels, Math.random, 'pistol');
  assert.equal(new Set(offers).size, 3);
  const upgraded = applyUpgrade('pistol', levels, offers, offers[0]);
  assert.equal(upgraded[offers[0]], 1);
  assert.equal(weaponStats('pistol', upgraded).id, 'pistol');
  encounter.startWave(waveEnemies(2, Math.random),waveRate(2));
  assert.ok(encounter.waveTotal > wave.length && !encounter.waveCleared);
  console.log('PASS first wave, three distinct upgrade choices and next wave');
} finally {
  await server.close();
}
