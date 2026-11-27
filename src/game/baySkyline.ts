import * as THREE from 'three';
import { seededRandom } from './geometry';

type Point = [number, number, number];

// 远岸采用共用顶点色批次，小窗、屋脊和塔身随相机产生真实视差。
export function addBaySkyline(scene: THREE.Scene, horizon: string) {
  const positions: number[] = [], colors: number[] = [];
  const random = seededRandom(6813);
  function quad(a: Point, b: Point, c: Point, d: Point, color: THREE.Color) {
    for (const v of [a,b,c,a,c,d]) { positions.push(...v); colors.push(color.r,color.g,color.b); }
  }
  function facade(x: number, z: number, w: number, depth: number, h: number, tint: number) {
    const front = new THREE.Color(tint), side = front.clone().multiplyScalar(.71);
    quad([x,0,z],[x+w,0,z],[x+w,h,z],[x,h,z],front);
    const edge = x > 0 ? x : x+w;
    quad([edge,0,z],[edge,0,z-depth],[edge,h,z-depth],[edge,h,z],side);
    quad([x,h,z],[x+w,h,z],[x+w,h,z-depth],[x,h,z-depth],front.clone().multiplyScalar(1.3));
    for (let y=1.2;y<h-.8;y+=1.15) for(let dx=.45;dx<w-.65;dx+=1.05) {
      if (random()>.59) continue;
      const light = new THREE.Color(random()<.23 ? '#f0c58f' : '#92b8d1').lerp(front,.22);
      quad([x+dx,y,z+.10],[x+dx+.48,y,z+.10],[x+dx+.48,y+.22,z+.10],[x+dx,y+.22,z+.10],light);
    }
  }
  // 对岸基座压住楼群底边，远山留出高低变化的剪影。
  for(let i=0;i<52;i++){
    const x=-183+i*7, y=(v:number)=>7+5*Math.sin(v*.044)+2.6*Math.sin(v*.115)+1.3*Math.cos(v*.243);
    quad([x,-1,-174],[x+7,-1,-174],[x+7,y(x+7),-174],[x,y(x),-174],new THREE.Color('#25344c'));
  }
  for(let i=0;i<46;i++){
    const x=-162+i*7,h=1.1+random()*1.5;
    quad([x,-.68,-137],[x+7.1,-.68,-137],[x+7.1,h,-138],[x,h*.78,-138],new THREE.Color('#162a36'));
  }
  for(const [x,h,w] of [[-82,23,6.1],[-67,18,5.2],[-28,20,5],[15,17,5.8],[62,30,7.3],[82,21,5.4],[91,15,6.1]]){
    facade(x,-145,w,5,h,0x1b2a3c);facade(x+.65,-145.6,w-1.3,4,h+1.65,0x23364b);
  }
  for(let x=-168;x<165;) {
    const w=3+random()*5, h=4+random()*14; facade(x,-147-random()*18,w,4+random()*3,h,random()<.5?0x192639:0x203044);
    x+=w+.7+random()*2;
  }
  // 中国华润大厦：弧形收分，放射状竖肋，顶端保留一小段通透的冠部。
  const segments=32, baseX=46, baseZ=-122, towerH=51;
  const rings=[[0,5.2],[.16,6.1],[.34,6.35],[.53,5.9],[.71,4.9],[.84,3.45],[.94,1.85],[1,.14]];
  function towerPoint(i:number, y:number,r:number):Point {
    const a=i*Math.PI*2/segments;return [baseX+Math.cos(a)*r,y*towerH,baseZ+Math.sin(a)*r];
  }
  for(let j=0;j<rings.length-1;j++) for(let i=0;i<segments;i++){
    const [h,r]=rings[j], [h2,r2]=rings[j+1], angle=(i+.5)*2*Math.PI/segments;
    const color=new THREE.Color('#11253e').lerp(new THREE.Color('#386982'), .15+.7*Math.max(0,Math.cos(angle-2.55))**3);
    const a=towerPoint(i,h,r), b=towerPoint(i+1,h,r), c=towerPoint(i+1,h2,r2), d=towerPoint(i,h2,r2);
    quad(a,b,c,d,color);
    quad(towerPoint(i,h,r+.11),towerPoint(i+.095,h,r+.11),towerPoint(i+.095,h2,r2+.11),towerPoint(i,h2,r2+.11),new THREE.Color(j===6?'#c1e8ff':'#83c4ec'));
    const levels=Math.round((h2-h)*45);
    for(let k=1;k<=levels;k++){const t=k/(levels+1), yh=h+(h2-h)*t, radius=r+(r2-r)*t;
      quad(towerPoint(i+.12,yh,radius+.09),towerPoint(i+.92,yh,radius+.09),towerPoint(i+.92,yh+.002,radius+.09),towerPoint(i+.12,yh+.002,radius+.09),new THREE.Color(random()<.2?'#ebc99b':'#436780'));
    }
  }
  // 深圳湾体育中心：非对称茧形屋盖，椭圆开口上翻，菱形格栅沿壳面弯曲。
  function shell(angle:number,t:number):Point {
    const c=Math.cos(angle),s=Math.sin(angle), radius=1-.40*t;
    return [-43+27*c*radius,1.5+Math.sin(t*Math.PI*.57)*(9+2.8*c)+1.2*Math.sin(angle*2),-99+11*s*radius+2.6*c];
  }
  const steel=new THREE.Color('#a1d3da');
  for(let i=0;i<84;i++) for(let j=0;j<8;j++){
    const a=i*Math.PI/42,b=(i+1)*Math.PI/42,t=j/8,u=(j+1)/8;
    const q=shell(a,t),v=shell(b,t),w=shell(b,u),e=shell(a,u);
    const panel=new THREE.Color('#183142').lerp(new THREE.Color('#417b88'),.18+.42*Math.max(0,Math.cos(a-2))+.12*t);
    quad(q,v,w,e,panel);
    const strip=(l:Point,r:Point,offset:number)=>{const shift=(p:Point,d:number):Point=>[p[0]+d,p[1]+.035,p[2]+.035];quad(shift(l,-offset),shift(l,offset),shift(r,offset),shift(r,-offset),steel);};
    strip(q,w,.065);strip(v,e,.065);
    if(j===7){const edge1=shell(a,.973),edge2=shell(b,.973);quad(edge1,edge2,w,e,steel);}
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const landmarks=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false,fog:false}));
  scene.add(landmarks);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(206,48,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false, uniforms:{horizon:{value:new THREE.Color(horizon)}},
    vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 dir; uniform vec3 horizon;
      void main() {
        vec3 d = normalize(dir);
        float y = max(d.y, 0.);
        vec3 c = mix(horizon, vec3(.0013,.003,.012), smoothstep(.0,.53,y));
        vec3 moon = normalize(vec3(-.36,.29,-1.));
        float r = length(d-moon);
        c += vec3(.022,.045,.082)*exp(-25.*r);
        vec2 skyUV = vec2(atan(d.x,-d.z),asin(d.y))*145.;
        vec2 cell = floor(skyUV);
        float seed = fract(sin(dot(cell,vec2(12.9898,78.233)))*4375.5);
        float star = (1.-smoothstep(.04,.14,length(fract(skyUV)-.5)))*step(.979,seed);
        c += vec3(.28,.38,.53)*star*smoothstep(.02,.22,y);
        float disc = 1.-smoothstep(.016,.0175,r);
        float shadow = smoothstep(.011,.022,length(d-normalize(moon+vec3(.014,.004,0.))));
        c = mix(c, mix(vec3(.12,.20,.32),vec3(.74,.84,1.),shadow),disc);
        gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }`
  }));sky.renderOrder=-10;scene.add(sky);
  const water=new THREE.Mesh(new THREE.PlaneGeometry(375,203),new THREE.ShaderMaterial({
    vertexShader:'varying vec3 p;void main(){vec4 world=modelMatrix*vec4(position,1.);p=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}',
    fragmentShader:`varying vec3 p;void main(){float a=sin(p.z*4.3+2.7*sin(p.x*.31+p.z*.72))+sin(p.z*7.8+p.x*.67);
      float ripple=smoothstep(1.1,1.88,a);float glint=exp(-abs(p.x+.36*(9.-p.z))*.14);
      vec3 c=mix(vec3(.004,.014,.027),vec3(.016,.038,.060),clamp((-p.z)/135.,0.,1.));
      vec3 reflected=reflect(normalize(p-cameraPosition),vec3(0.,1.,0.));
      if(reflected.z<-.01){vec3 tower=p+reflected*((-122.-p.z)/reflected.z);
        float width=6.*(1.-smoothstep(20.,55.,tower.y));
        float towerReflection=(1.-smoothstep(width,width+1.4,abs(tower.x-46.+a*.45)))*(1.-smoothstep(48.,52.,tower.y));
        c+=vec3(.035,.15,.25)*towerReflection*(.17+ripple);
        vec3 shell=p+reflected*((-99.-p.z)/reflected.z);
        float stadium=1.-smoothstep(.80,1.08,length(vec2((shell.x+43.+a*.7)/27.,shell.y/10.)));
        c+=vec3(.025,.14,.16)*stadium*(.12+ripple);}
      c+=ripple*(vec3(.010,.023,.036)+glint*vec3(.14,.22,.34));gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }`
  }));water.rotation.x=-Math.PI/2;water.position.set(0,-.67,-80);scene.add(water);
}

