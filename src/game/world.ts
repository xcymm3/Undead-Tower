import * as THREE from 'three';
import { addBaySkyline, loadBayArt, type BayArt } from './baySkyline';
import { BayProps } from './bayProps';
import { bayBoxes } from './bayMaterials';
import settings from '../../configs/game.json';
import { batchStaticBoxes, box, material } from './geometry';
import type { Obstacle } from './navigation';

// 保留原广告牌薄面、车轮及栏杆等精确射线几何。图集中的透明空隙不改变旧版规则。
function sign(parent: THREE.Object3D, x: number, y: number, z: number, width: number) {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 160 / 512), material(0x26678a));
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function building(scene: THREE.Object3D, x: number, z: number) {
  const group=new THREE.Group();group.position.set(x,0,z);scene.add(group);
  box(group,[8.2,.23,8],[0,.12,0],0x899598);
  box(group,[6.8,2.05,5.9],[0,1.18,0],0x41636a);
  for(const post of [-3.7,-1.5,1.5,3.7])box(group,[.12,2.8,.12],[post,1.4,3.7],0x566c70);
  box(group,[8.9,.17,8.5],[0,2.86,0],0x53676a);
  for(let i=0;i<11;i++)box(group,[.29,.13,8.55],[-4+i*.8,2.99,0],0xa08a74);
  box(group,[8.7,.065,.12],[0,2.77,4.19],0xf1c392);
  sign(group,0,1.82,3.02,3.45);
  const tubes: THREE.Mesh[] = [
    box(group,[8.9,.18,.18],[0,2.96,4.3],0x9fe8ff),
    box(group,[.18,2.95,.18],[-3.7,1.5,3.74],0x9fe8ff),
    box(group,[.18,2.95,.18],[3.7,1.5,3.74],0x9fe8ff),
    box(group,[8.4,.18,.18],[0,.28,4.05],0x9fe8ff),
  ];
  return {group,tubes};
}

function barrier(scene: THREE.Object3D, x: number, z: number, angle = 0) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = angle; scene.add(group);
  box(group, [3.8, 0.4, 0.9], [0, 0.2, 0], 0x7d8272);
  box(group, [3.5, 0.9, 0.55], [0, 0.73, 0], 0xb1ae8b);
  for (let i = 0; i < 7; i++) box(group, [0.27, 0.35, 0.01], [-1.42 + i * 0.47, 0.9, 0.284], i % 2 ? 0xc7af6f : 0x424b42);
  return group;
}

/** 四对轮子共用两份几何：原来每个轮子都新建一次，初始化时白建 6 份。 */
const wheelGeometry = new THREE.CylinderGeometry(0.56, 0.56, 0.3, 8);
const hubGeometry = new THREE.CylinderGeometry(0.25, 0.25, 0.33, 8);

function pickup(scene: THREE.Object3D, x: number, z: number) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = -0.24; scene.add(group);
  box(group, [2.5, 0.8, 4.8], [0, 1, 0], 0x71877d);
  box(group, [2.3, 0.85, 1.7], [0, 1.6, -1.65], 0x7d9387);
  box(group, [2.25, 1.05, 1.9], [0, 2.03, -0.07], 0x465f58);
  box(group, [2.1, 0.75, 0.025], [0, 2.1, 0.91], 0x304949);
  box(group, [2.5, 0.17, 2.1], [0, 2.63, -0.07], 0x90a091);
  box(group, [2.1, 0.15, 1.35], [0, 1.43, 1.61], 0x52695f);
  box(group, [0.15, 0.48, 1.5], [-1.15, 1.6, 1.6], 0x7d9387);
  box(group, [0.15, 0.48, 1.5], [1.15, 1.6, 1.6], 0x7d9387);
  box(group, [2.5, 0.38, 0.18], [0, 1.4, 2.43], 0x879587);
  box(group, [2.6, 0.18, 0.2], [0, 0.8, 2.52], 0x444f48);
  for (const tx of [-1.22, 1.22]) for (const tz of [-1.5, 1.5]) {
    const wheel = new THREE.Mesh(wheelGeometry, material(0x303b37));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(tx, 0.56, tz); wheel.castShadow = true; group.add(wheel);
    const hub = new THREE.Mesh(hubGeometry, material(0x7b8577));
    hub.rotation.z = Math.PI / 2; hub.position.copy(wheel.position); group.add(hub);
  }
  for (const sx of [-0.95, 0.95]) box(group, [0.26, 0.24, 0.03], [sx, 1.4, 2.54], 0xa9644e);
  return group;
}

export function createWorld(scene: THREE.Scene, art: BayArt = loadBayArt()) {
  const obstacles: Obstacle[] = [];
  const solid = (object: THREE.Object3D, id: string) => {
    object.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(object);
    obstacles.push({ id, minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z });
  };
  const paint = bayBoxes();
  const props = new BayProps();
  // 交互与外观分层。图集解码前直接显示旧几何，解码后它们继续参与射线和寻路。
  const proxies = new THREE.Group();
  proxies.name = 'bay-collision';
  scene.background = new THREE.Color(settings.background);
  scene.fog = new THREE.Fog(0xb9cfff, 54, 160);
  scene.add(new THREE.HemisphereLight(0xfff5f2, 0x9aa5ef, 1.45));
  const sun = new THREE.DirectionalLight(0xffebbf, 1.55);
  sun.position.set(-30, 35, 14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-42,right:42,top:45,bottom:-45,near:1,far:118});
  sun.shadow.normalBias=.035;
  sun.target.position.set(0,0,-20);
  scene.add(sun, sun.target);

  // 步道和横向广场衔接两侧出生区。沿用每层的原始高度，骑行道标线最高 .0575 米。
  paint(scene,[38,1,84],[0,-.51,-26],0xb5c5f7,'paving');
  for(const x of [-45.25,45.25]) paint(scene,[52.5,1,25],[x,-.51,-17.5],0xb5c5f7,'paving');
  paint(scene,[9,.045,82],[0,.014,-26],0xcabff3,'paving');
  paint(scene,[4.2,.045,82],[7,.016,-26],0xf86a81,'cycle');
  for(const x of [4.84,9.16]) paint(scene,[.08,.015,82],[x,.05,-26],0xfff4de,'paint');
  for(let z=9;z>=-64;z-=4) {
    paint(scene,[.09,.013,1.8],[7,.05,z],0xfff8e1,'paint');
    box(proxies,[9,.012,.038],[0,.044,z],0x877e7a);
  }
  const stone=0xffeddb, rail=0x7473b4, warm=0xffad33;
  for(const x of [-18.65,18.65]) for(let z=-65;z<13;z+=3) {
    if(z>=-30 && z<=-5) continue;
    paint(scene,[.12,1.02,.12],[x,.51,z],warm);
    paint(scene,[.12,.105,3],[x,1.0,z+1.47],stone);
    for(const y of [.40,.65])paint(scene,[.035,.035,3],[x,y,z+1.47],rail);
  }
  // 导航边界沿驳岸转角，保证普通敌人与巨人从陆地绕行。
  for(const side of [-1,1])for(const [near,far] of [[-68,-30],[-5,16]]) {
    const a=side*19,b=side*96;
    obstacles.push({id:`shore-${side}-${near}`,minX:Math.min(a,b),maxX:Math.max(a,b),minZ:near,maxZ:far});
  }
  obstacles.push({id:'seawall',minX:-96,maxX:96,minZ:-158,maxZ:-68});

  // ---------- 玩家背后的撤离广场 ----------
  // 主地面只铺到 z=16，这里把广场接出去，补上地砖、路障、围墙与路灯；
  // 不再摆大巴和楼群，镜头开局就面向战场，背后只留一块收边的广场。
  paint(scene,[72,1,30],[0,-.51,31],0xb5c5f7,'paving');
  paint(scene,[34,.045,28],[0,.014,31],0xaebbe5,'paving');
  // 广场地砖：与主步道同色系，但换成更冷的灰蓝，区分撤离区
  for(let z=18;z<=44;z+=2.4) paint(scene,[33,.012,.06],[0,.04,z],0xaaa3da);
  for(let x=-16;x<=16;x+=2.4) paint(scene,[.06,.012,27],[x,.041,31],0xaaa3da);
  // 撤离方向的警戒栏：黄色横杆 + 红白路障
  for(const x of [-14,-7,0,7,14]) {
    paint(scene,[.14,1.05,.14],[x,.52,42],0x8b939a);
    paint(scene,[.14,1.05,.14],[x,.52,38.5],0x8b939a);
    paint(scene,[6.6,.12,.12],[x+3.3,1.0,42],0xd8b04a);
    paint(scene,[6.6,.12,.12],[x+3.3,1.0,38.5],0xd8b04a);
  }
  for(const [x,z] of [[-11,40.2],[-3,40.2],[5,40.2],[13,40.2]]) {
    paint(scene,[1.6,.9,.12],[x,.5,z],0xc9483a);
    paint(scene,[1.6,.14,.14],[x,.62,z],0xf2f0e6);
  }
  // 两侧翼地面：主地面只到 x ±19，两侧原本直接是空的。
  // 顶面必须比主地面 / 横向广场 / 撤离广场低 2cm：这三块和它在 x≈±19~45 处重叠，
  // 若共面且颜色不同，低视角下深度判定会逐帧翻转，屏幕两侧就是持续的棋盘状闪烁。
  for (const side of [-1, 1]) paint(scene, [26, 1, 64], [side * 32, -.53, -12], 0xaebbe5,'paving');
  // 广场围墙：压住低角度地平线，别让地面边缘直接对着天空
  for (const side of [-1, 1]) paint(scene,[.6,2.6,30],[side*20,1.3,31],0xb4b8ed);
  paint(scene,[40.6,2.6,.6],[0,1.3,46],0xb4b8ed);
  for (const side of [-1, 1]) paint(scene,[.16,.16,30],[side*20,2.72,31],0x7268ab);
  // 路灯：沿广场两侧，暖黄光斑落在地面
  for (const [lx,lz] of [[-16,24],[-16,34],[16,24],[16,34]]) {
    paint(scene,[.16,5.2,.16],[lx,2.6,lz],0x4a545c);
    paint(scene,[.9,.16,.9],[lx,5.2,lz],0x3d464d);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(.22,10,8), new THREE.MeshBasicMaterial({color:0xffd9a0}));
    bulb.position.set(lx,5.02,lz); scene.add(bulb);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(2.6,18), new THREE.MeshBasicMaterial({color:0xffc98a,transparent:true,opacity:.16,depthWrite:false}));
    pool.rotation.x=-Math.PI/2; pool.position.set(lx,.06,lz); scene.add(pool);
  }

  const palmSites = [[-13,-7,6.8],[14,-11,7.6],[12.4,-33,5.8],[-13,-40,6],[-15,-54,5],
    [23,-25,6.5],[-27,-23,7],[32,-18,6.5],[-36,-15,7],[-9,-63,5.1]];
  for (const [x,z,h] of palmSites) {
    solid(box(proxies,[.28,h,.31],[x,h/2,z],0x897a6c),`palm-${x}-${z}`);
    const scale = Math.abs(x) > 20 ? 1 : 1.26;
    props.place('palm', x, z, (x > 0 ? -1 : 1) * h * scale * .73, h * scale, 0, undefined, .52);
    props.shadow(x + 1.05, z - .6, 2.05, .60, .46);
  }
  const lampPositions = [[-8.8,-10],[10.4,-20],[-15.6,-35],[11,-45],[-9,-56],[10,-61]];
  for(const [x,z] of lampPositions) {
    solid(box(proxies,[.15,4.5,.17],[x,2.25,z],rail),`light-${x}-${z}`);
    box(proxies,[1.25,.14,.25],[x+.53,4.52,z],rail);
    box(proxies,[.9,.09,.25],[x+.68,4.42,z],warm);
    props.place('lamp', x, z, 1.81, 4.63, 0, 0, .26);
    props.shadow(x, z, .59, .28);
  }
  for(const z of [-13,-39,-51]) {
    solid(box(proxies,[3.2,.45,.85],[-12,.42,z],0x817262),`bench-${z}`);
    box(proxies,[3.2,.35,.12],[-12,.8,z-.36],0xa58e74);
    props.place('bench', -12, z, 3.2, 1.31);
    props.shadow(-12, z, 1.9, .59);
  }
  for(const [x,z,width] of [[-14,-3,4],[-18,-13,5],[-16,-20,3.1],[-23,-20,4],[16,-19,3.6],[14,-43,4],[-12,-49,3.7],[11,-58,3.3]]) {
    solid(paint(scene,[width,.52,1.25],[x,.26,z],0xfbdfcf),`planter-${x}-${z}`);
    for(const side of [-1,1]) props.place('flowers', x + width*.215*side,z, width*.65, 1.33 + side*.15,.42,0);
    props.shadow(x, z, width*.61, .94);
  }
  const station = building(proxies,-13.5,-26);
  solid(station.group,'station');
  props.place('aquarium', -13.5,-24, 11.2, 5.65);
  props.shadow(-13.5,-24,5.7,2.7);
  solid(pickup(proxies,10.2,-19),'pickup');
  props.place('truck',10.2,-18.5,4.08,2.99);
  props.shadow(10.2,-18.5,2.21,1.2);
  const stops = [
    [-3,-12,-.08,'barrier-near'], [4.5,-26,.11,'barrier-east'], [-1.5,-40,0,'barrier-north'],
  ] as const;
  for (const [x,z,angle,id] of stops) {
    solid(barrier(proxies,x,z,angle),id);
    props.place('barrier',x,z+.23,4.02,1.3,0,angle);
    props.shadow(x,z,2.1,.67,angle);
  }
  solid(paint(scene,[4.3,2.45,.28],[13.1,2.05,-14],0x2c3481),'bay-wayfinding');
  for(const x of [11.4,14.8])paint(scene,[.14,1.24,.14],[x,.62,-14],warm);
  sign(proxies,13.1,2.1,-13.85,4.22);
  props.place('poster',13.1,-13.84,4.12,2.26,.92,0);
  props.shadow(13.1,-14,2.4,.43);

  // 玩家所在观景台。保留原扶手和栏杆的碰撞范围，后加的搪瓷饰件只参与显示。
  paint(scene,[11,.25,7],[0,2.46,8],0x948fd1,'platform');
  paint(scene,[10.6,.10,.14],[0,2.97,5.3],stone);
  const posts = [-4.8,-2.4,0,2.4,4.8];
  for(const x of posts) paint(scene,[.08,.58,.09],[x,2.7,5.3],rail);
  batchStaticBoxes(scene, new Set());
  // 旧驿站灯管计入占地，不参与射线。
  const trim = new Set<THREE.Object3D>(station.tubes);
  batchStaticBoxes(proxies,trim);
  scene.add(proxies);
  const surfaces: THREE.Object3D[] = [];
  scene.traverse(obj => { if (obj instanceof THREE.Mesh && !trim.has(obj)) surfaces.push(obj); });

  const accents = new THREE.Group();
  for (const x of posts) {
    paint(accents,[.185,.17,.206],[x,2.97,5.30],0xff951d);
    paint(accents,[.155,.33,.14],[x,2.74,5.30],0xffbb3a);
    paint(accents,[.26,.092,.23],[x,2.62,5.30],rail);
  }
  paint(accents,[10.6,.053,.12],[0,2.90,5.3],0x6962ac);
  for(const side of [-1,1]) {
    const x = side < 0 ? -2.45 : 2.54;
    props.place('flowers', x, 6.53, -side * 1.67, side < 0 ? 1.49 : 1.24, 2.60, 0);
    paint(accents,[1.58,.27,.51],[x,2.71,6.53],stone);
    paint(accents,[1.62,.07,.55],[x,2.84,6.53],warm);
    paint(accents,[.27,.48,.28],[side*2.56,2.81,5.21],warm);
    paint(accents,[.245,.16,.255],[side*2.56,3.11,5.21],0xffec99);
    paint(accents,[.28,.046,.29],[side*2.56,3.21,5.21],0xff9821);
  }
  batchStaticBoxes(accents, new Set());
  scene.add(accents);
  props.place('portal',0,-67.6,16.6,8.2,.01);
  const sky = addBaySkyline(scene,art.sky);
  const layer = props.build(scene,art.props);
  const ambient = {
    update(time: number) {
      sky.visible = !!art.sky.image;
      layer.props.visible = layer.shadows.visible = !!art.props.image;
      proxies.visible = !layer.props.visible;
      layer.props.material.uniforms.uTime.value = time;
    },
  };
  ambient.update(0);
  return {surfaces,obstacles,ambient};
}
