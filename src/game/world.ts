import * as THREE from 'three';
import { addBaySkyline } from './baySkyline';
import settings from '../../configs/game.json';
import { batchStaticBoxes, box, material, seededRandom } from './geometry';
import type { Obstacle } from './navigation';

function sign(parent: THREE.Object3D, text: string, subtitle: string, x: number, y: number, z: number, width = 5) {
  // Headless rule simulations retain the same sign geometry without a DOM texture.
  if (typeof document === 'undefined') {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 160 / 512), material(0x303e38));
    mesh.position.set(x, y, z); parent.add(mesh); return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512; canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#224855'; ctx.fillRect(0, 0, 512, 160);
  ctx.strokeStyle = '#7fb2b2'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, 496, 144);
  ctx.fillStyle = '#e4dfbd'; ctx.textAlign = 'center'; ctx.font = 'bold 58px Microsoft YaHei, sans-serif';
  ctx.fillText(text, 256, 83);
  ctx.fillStyle = '#b8bfaa'; ctx.font = '23px monospace'; ctx.fillText(subtitle, 256, 123);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width * 160 / 512), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function building(scene: THREE.Scene, x: number, z: number) {
  const group=new THREE.Group();group.position.set(x,0,z);scene.add(group);
  box(group,[8.2,.23,8],[0,.12,0],0x899598);
  box(group,[6.8,2.05,5.9],[0,1.18,0],0x41636a);
  for(const post of [-3.7,-1.5,1.5,3.7])box(group,[.12,2.8,.12],[post,1.4,3.7],0x566c70);
  box(group,[8.9,.17,8.5],[0,2.86,0],0x53676a);
  for(let i=0;i<11;i++)box(group,[.29,.13,8.55],[-4+i*.8,2.99,0],0xa08a74);
  box(group,[8.7,.065,.12],[0,2.77,4.19],0xf1c392);
  sign(group,'滨海驿站','BAY PROMENADE',0,1.82,3.02,3.45);
  return group;
}

function barrier(scene: THREE.Scene, x: number, z: number, angle = 0) {
  const group = new THREE.Group(); group.position.set(x, 0, z); group.rotation.y = angle; scene.add(group);
  box(group, [3.8, 0.4, 0.9], [0, 0.2, 0], 0x7d8272);
  box(group, [3.5, 0.9, 0.55], [0, 0.73, 0], 0xb1ae8b);
  for (let i = 0; i < 7; i++) box(group, [0.27, 0.35, 0.01], [-1.42 + i * 0.47, 0.9, 0.284], i % 2 ? 0xc7af6f : 0x424b42);
  return group;
}

function pickup(scene: THREE.Scene, x: number, z: number) {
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
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.3, 8), material(0x303b37));
    wheel.rotation.z = Math.PI / 2; wheel.position.set(tx, 0.56, tz); wheel.castShadow = true; group.add(wheel);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.33, 8), material(0x7b8577));
    hub.rotation.z = Math.PI / 2; hub.position.copy(wheel.position); group.add(hub);
  }
  for (const sx of [-0.95, 0.95]) box(group, [0.26, 0.24, 0.03], [sx, 1.4, 2.54], 0xa9644e);
  return group;
}

export function createWorld(scene: THREE.Scene) {
  const obstacles: Obstacle[] = [];
  const solid = (object: THREE.Object3D, id: string) => {
    object.updateWorldMatrix(true, true);
    const bounds = new THREE.Box3().setFromObject(object);
    obstacles.push({ id, minX: bounds.min.x, maxX: bounds.max.x, minZ: bounds.min.z, maxZ: bounds.max.z });
  };
  scene.background = new THREE.Color(settings.background);
  scene.fog = new THREE.Fog(settings.background, 50, 165);
  scene.add(new THREE.HemisphereLight(0xb3cdef, 0x59657a, .84));
  const moon = new THREE.DirectionalLight(0xb2cfff, .92);
  moon.position.set(-30, 35, 14); moon.castShadow = true; moon.shadow.mapSize.set(1024,1024);
  Object.assign(moon.shadow.camera,{left:-42,right:42,top:45,bottom:-45,near:1,far:118});
  moon.shadow.normalBias=.035; moon.target.position.set(0,0,-20); scene.add(moon,moon.target);

  // 步道和横向广场衔接两侧出生区，水面低于驳岸。
  box(scene,[38,1,84],[0,-.51,-26],0x838b91);
  for(const x of [-45.25,45.25]) box(scene,[52.5,1,25],[x,-.51,-17.5],0x838b91);
  box(scene,[9,.045,82],[0,.014,-26],0xb39a8c);
  box(scene,[4.2,.045,82],[7,.016,-26],0xb66d63);
  for(const x of [4.84,9.16]) box(scene,[.08,.015,82],[x,.05,-26],0xf4cfaa);
  for(let z=9;z>=-64;z-=4) {
    box(scene,[.09,.013,1.8],[7,.05,z],0xf6dbbc);
    box(scene,[9,.012,.038],[0,.044,z],0x877e7a);
  }
  const stone=0x788589, rail=0x435b66, warm=0xffc48e;
  for(const x of [-18.65,18.65]) for(let z=-65;z<13;z+=3) {
    if(z>=-30 && z<=-5) continue;
    box(scene,[.12,1.02,.12],[x,.51,z],rail);
    box(scene,[.12,.105,3],[x,1.0,z+1.47],stone);
    for(const y of [.40,.65])box(scene,[.035,.035,3],[x,y,z+1.47],rail);
  }
  // 导航边界沿驳岸转角，保证普通敌人与巨人从陆地绕行。
  for(const side of [-1,1])for(const [near,far] of [[-68,-30],[-5,16]]) {
    const a=side*19,b=side*96;
    obstacles.push({id:`shore-${side}-${near}`,minX:Math.min(a,b),maxX:Math.max(a,b),minZ:near,maxZ:far});
  }
  obstacles.push({id:'seawall',minX:-96,maxX:96,minZ:-158,maxZ:-68});

  const leafPos:number[]=[],leafColors:number[]=[];
  const random=seededRandom(5402);
  function palm(x:number,z:number,height:number) {
    const trunk=box(scene,[.28,height,.31],[x,height/2,z],0x897a6c);
    solid(trunk,`palm-${x}-${z}`);
    for(let k=0;k<9;k++){
      const angle=k*.698+random()*.23, length=height*(.43+random()*.18), color=new THREE.Color(k%2?0x213d47:0x142c35);
      const point=(t:number,lateral:number):[number,number,number]=>[x+Math.cos(angle)*length*t-Math.sin(angle)*lateral,height+Math.sin(t*2.7)*height*.19-t*t*height*.25,z+Math.sin(angle)*length*t+Math.cos(angle)*lateral];
      for(let j=0;j<11;j++){
        const t=j/11,u=(j+1)/11, width=.045+height*.115*Math.sin((t+.04)*Math.PI);
        for(const side of [-1,1])for(const p of [point(t,-.06*side),point(u+.075,side*width),point(u,.07*side),point(t,0),point(u,.07*side),point(u,0)]) {leafPos.push(...p);leafColors.push(color.r,color.g,color.b);}
      }
    }
  }
  for(const [x,z,h] of [[-13,-7,6.8],[14,-11,7.6],[12.4,-33,5.8],[-13,-40,6],[-15,-54,5],[23,-25,6.5],[-27,-23,7],[32,-18,6.5],[-36,-15,7],[-9,-63,5.1]]) palm(x,z,h);
  const leaves=new THREE.BufferGeometry();leaves.setAttribute('position',new THREE.Float32BufferAttribute(leafPos,3));leaves.setAttribute('color',new THREE.Float32BufferAttribute(leafColors,3));
  const palms=new THREE.Mesh(leaves,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide}));scene.add(palms);

  const lampPositions = [[-8.8,-10],[10.4,-20],[-15.6,-35],[11,-45],[-9,-56],[10,-61]];
  const lampMaterial = new THREE.MeshStandardMaterial({color:0x100c07,emissive:0xffdaac,toneMapped:false});
  for(const [x,z] of lampPositions) {
    solid(box(scene,[.15,4.5,.17],[x,2.25,z],rail),`light-${x}-${z}`);
    box(scene,[1.25,.14,.25],[x+.53,4.52,z],rail);
    box(scene,[.9,.09,.25],[x+.68,4.42,z],warm).material = lampMaterial;
  }
  for(const z of [-13,-39,-51]) {
    solid(box(scene,[3.2,.45,.85],[-12,.42,z],0x817262),`bench-${z}`);
    box(scene,[3.2,.35,.12],[-12,.8,z-.36],0xa58e74);
  }
  // 三角梅花池沿广场外围布置，树冠与花簇共享一次实例绘制。
  const beds=[[-14,-3,4],[-18,-13,5],[-16,-20,3.1],[-23,-20,4],[16,-19,3.6],[14,-43,4],[-12,-49,3.7],[11,-58,3.3]];
  const crowns=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshStandardMaterial({flatShading:true,roughness:1}),beds.length*17);
  const tuft=new THREE.Object3D();let tuftIndex=0;
  for(const [x,z,width] of beds){
    solid(box(scene,[width,.52,1.25],[x,.26,z],0xa0a4a0),`planter-${x}-${z}`);
    for(let i=0;i<17;i++){
      const flower=i>=7;
      tuft.position.set(x+(random()-.5)*(width-.65),flower?.99+random()*.30:.73+random()*.18,z+(random()-.5)*.8);
      tuft.scale.setScalar(flower?.24+random()*.24:.55+random()*.25);tuft.scale.x*=1.35;
      tuft.rotation.set(random(),random()*5,random());tuft.updateMatrix();crowns.setMatrixAt(tuftIndex,tuft.matrix);
      crowns.setColorAt(tuftIndex++,new THREE.Color(flower?(i%3?0xb24c72:0xd87991):(i%2?0x34645d:0x527567)));
    }
  }
  scene.add(crowns);
  solid(building(scene,-13.5,-26),'station');
  solid(pickup(scene,10.2,-19),'pickup');
  solid(barrier(scene,-3,-12,-.08),'barrier-near');
  solid(barrier(scene,4.5,-26,.11),'barrier-east');
  solid(barrier(scene,-1.5,-40),'barrier-north');
  const board=box(scene,[4.3,2.45,.28],[13.1,2.05,-14],0x284e5d);
  solid(board,'bay-wayfinding');
  for(const x of [11.4,14.8])box(scene,[.14,1.24,.14],[x,.62,-14],rail);
  sign(scene,'深圳湾公园','SHENZHEN BAY PARK',13.1,2.1,-13.85,4.22);
  // 玩家站在滨海观景平台，近处压低扶手，保持准星下方的视野。
  box(scene,[11,.25,7],[0,2.46,8],0x65767c);
  box(scene,[10.6,.10,.14],[0,2.97,5.3],rail);
  for(const x of [-4.8,-2.4,0,2.4,4.8])box(scene,[.08,.58,.09],[x,2.7,5.3],stone);
  batchStaticBoxes(scene,new Set());
  const surfaces:THREE.Object3D[]=[];
  scene.traverse(obj=>{if(obj instanceof THREE.Mesh && obj!==palms && obj!==crowns)surfaces.push(obj);});
  // 远岸、海与天空只作布景，不参与逐帧射线检测或阴影绘制。
  // 一批静态柔光落在路灯下的步道上，不增加逐灯阴影或瞄准碰撞。
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(9,10),new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    vertexShader:'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec2 vUv;void main(){float k=clamp(1.-length(2.*vUv-1.),0.,1.);gl_FragColor=vec4(.86,.50,.22,.34*k*k);
    #include <colorspace_fragment>
    }`
  }),lampPositions.length);
  lampPositions.forEach(([x,z],i)=>{
    const pose=new THREE.Matrix4().makeRotationX(-Math.PI/2);
    pose.setPosition(x+.68,.067,z);pools.setMatrixAt(i,pose);
  });
  scene.add(pools);
  addBaySkyline(scene,settings.background);
  return {surfaces,obstacles};
}
