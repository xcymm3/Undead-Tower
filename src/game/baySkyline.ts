import * as THREE from 'three';
import { seededRandom } from './geometry';

type Point = [number, number, number];

// 远岸采用共用顶点色批次，小窗、屋脊和塔身随相机产生真实视差。
// 窗灯单独成一批：每扇窗带一个种子，用 uTime 做各自不同步的呼吸，
// 再叠一条沿楼群横向缓慢流动的光带——主界面就能看到「大楼光晕流转」。
// 返回的 update(time) 由 Game 的渲染循环驱动。
export function addBaySkyline(scene: THREE.Scene, horizon: string) {
  const positions: number[] = [], colors: number[] = [];
  const litPositions: number[] = [], litColors: number[] = [], litSeeds: number[] = [];
  const random = seededRandom(6813);
  // 窗灯种子走独立序列，避免打乱楼群高度与窗户分布的既有构图。
  const seed = seededRandom(9137);
  function quad(a: Point, b: Point, c: Point, d: Point, color: THREE.Color) {
    for (const v of [a,b,c,a,c,d]) { positions.push(...v); colors.push(color.r,color.g,color.b); }
  }
  /** 会呼吸的灯：同一扇窗的六个顶点共用一个种子，整块一起亮暗。 */
  function lit(a: Point, b: Point, c: Point, d: Point, color: THREE.Color) {
    const s = seed();
    for (const v of [a,b,c,a,c,d]) { litPositions.push(...v); litColors.push(color.r,color.g,color.b); litSeeds.push(s); }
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
      lit([x+dx,y,z+.10],[x+dx+.48,y,z+.10],[x+dx+.48,y+.22,z+.10],[x+dx,y+.22,z+.10],light);
    }
  }
  // 对岸基座压住楼群底边，远山留出高低变化的剪影。
  for(let i=0;i<52;i++){
    const x=-183+i*7, y=(v:number)=>7+5*Math.sin(v*.044)+2.6*Math.sin(v*.115)+1.3*Math.cos(v*.243);
    quad([x,-1,-174],[x+7,-1,-174],[x+7,y(x+7),-174],[x,y(x),-174],new THREE.Color('#25344c'));
  }
  // 远岸压边的暗堤只留不到一米，昔日两米多高的剪影会把整条水带遮掉。
  for(let i=0;i<46;i++){
    const x=-162+i*7,h=.35+random()*.55;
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
    lit(towerPoint(i,h,r+.11),towerPoint(i+.095,h,r+.11),towerPoint(i+.095,h2,r2+.11),towerPoint(i,h2,r2+.11),new THREE.Color(j===6?'#c1e8ff':'#83c4ec'));
    const levels=Math.round((h2-h)*45);
    for(let k=1;k<=levels;k++){const t=k/(levels+1), yh=h+(h2-h)*t, radius=r+(r2-r)*t;
      lit(towerPoint(i+.12,yh,radius+.09),towerPoint(i+.92,yh,radius+.09),towerPoint(i+.92,yh+.002,radius+.09),towerPoint(i+.12,yh+.002,radius+.09),new THREE.Color(random()<.2?'#ebc99b':'#436780'));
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
    const strip=(l:Point,r:Point,offset:number)=>{const shift=(p:Point,d:number):Point=>[p[0]+d,p[1]+.035,p[2]+.035];lit(shift(l,-offset),shift(l,offset),shift(r,offset),shift(r,-offset),steel);};
    strip(q,w,.065);strip(v,e,.065);
    if(j===7){const edge1=shell(a,.973),edge2=shell(b,.973);lit(edge1,edge2,w,e,steel);}
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  const landmarks=new THREE.Mesh(geo,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,toneMapped:false,fog:false}));
  scene.add(landmarks);

  // 窗灯：每扇窗独立呼吸 + 横向流动的光带；深圳塔另有一道沿塔身上行的光带与冠部旋转流光。
  const litGeo=new THREE.BufferGeometry();
  litGeo.setAttribute('position',new THREE.Float32BufferAttribute(litPositions,3));
  litGeo.setAttribute('color',new THREE.Float32BufferAttribute(litColors,3));
  litGeo.setAttribute('seed',new THREE.Float32BufferAttribute(litSeeds,1));
  const litMaterial=new THREE.ShaderMaterial({
    vertexColors:true, side:THREE.DoubleSide, fog:false,
    // 窗灯是贴在楼面上的独立面片；远景深度精度只有几厘米，
    // 给一点深度偏移，避免相机轻微移动时窗格和楼面互相抢占像素而闪。
    polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-2,
    uniforms:{uTime:{value:0}},
    vertexShader:`attribute float seed; varying vec3 vColor; varying float vSeed; varying vec3 vWorld;
      void main(){ vColor=color; vSeed=seed; vec4 world=modelMatrix*vec4(position,1.); vWorld=world.xyz;
        gl_Position=projectionMatrix*viewMatrix*world; }`,
    fragmentShader:`uniform float uTime; varying vec3 vColor; varying float vSeed; varying vec3 vWorld;
      void main(){
        // 每扇窗只保留很慢的呼吸：周期拉到十几秒，远看是楼群在换气，
        // 不会让成片窗灯以每秒数次的速度明灭。高频微闪已去掉。
        float rate=(.18+vSeed*.22)*(6.2831853/6.);
        float breathe=.5+.5*sin(uTime*rate+vSeed*43.7);
        float pulse=breathe*breathe*(2.-breathe);
        float shimmer=.94+.06*sin(uTime*(.45+vSeed*.35)+vSeed*21.3);
        // 横向光带也放慢，只留下轻微的明暗坡度。
        float sweep=.85+.15*sin(vSeed*11.3-uTime*.30);
        // 亮度收在 65%–115%，避免整片窗格反复亮暗成闪烁噪点。
        vec3 lit=vColor*(.65+.50*pulse*shimmer*sweep);

        // 深圳塔（中国华润大厦，塔心 x=46 z=-122，高 51）：只在这一圈内加流光。
        float dxz=length(vWorld.xz-vec2(46.,-122.));
        float tower=1.-smoothstep(9.,13.,dxz);
        if(tower>.001){
          float h=clamp(vWorld.y/51.,0.,1.);
          // 上行光带与环向流光都放慢，避免塔身出现快速跳动的亮点。
          float d=(h-fract(uTime*.10))*6.;
          float band=exp(-d*d);
          float ang=atan(vWorld.z+122.,vWorld.x-46.);
          float spin=.5+.5*sin(ang*4.+uTime*.55);
          // 塔冠常亮，不再按秒闪烁。
          float crown=smoothstep(.90,1.,h)*.85;
          lit+=vColor*tower*(band*2.4+spin*.40*(1.-h*.55)+crown*.9);
        }

        // 深圳湾体育中心（壳面中心约 x=-43 z=-99，半径约 27）：格栅上加一道横向扫过的强光。
        float stadium=1.-smoothstep(24.,30.,length(vWorld.xz-vec2(-43.,-99.)));
        if(stadium>.001){
          float travel=.5+.5*sin(vWorld.x*.32+uTime*.32);
          float t2=travel*travel;
          float beam=t2*t2*t2;
          lit+=vColor*stadium*(beam*2.6+.35);
        }
        gl_FragColor=vec4(lit,1.);
      #include <colorspace_fragment>
      }`
  });
  const lights=new THREE.Mesh(litGeo,litMaterial);
  scene.add(lights);

  const sky = new THREE.Mesh(new THREE.SphereGeometry(206,48,24),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false, uniforms:{horizon:{value:new THREE.Color(horizon)},uTime:{value:0}},
    vertexShader:'varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 dir; uniform vec3 horizon; uniform float uTime;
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
        // 星点本身不到一个像素，硬边在缩放下会闪；边缘放软到两像素左右，缩略后是干净的亮点。
        float star = (1.-smoothstep(.03,.26,length(fract(skyUV)-.5)))*step(.976,seed);
        // 星点各自缓慢明灭，幅度压小，避免远景点状光源像噪点一样闪。
        float twinkle = .88+.12*sin(uTime*.55+seed*62.83);
        c += vec3(.28,.38,.53)*star*twinkle*smoothstep(.02,.22,y);
        float disc = 1.-smoothstep(.016,.0175,r);
        float shadow = smoothstep(.011,.022,length(d-normalize(moon+vec3(.014,.004,0.))));
        c = mix(c, mix(vec3(.12,.20,.32),vec3(.74,.84,1.),shadow),disc);
        gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
      }`
  }));
  // 天空球放在不透明队列最后画：depthTest 会把被楼群、地面挡住的像素整块剔掉，
  // 只对真正露出来的天空跑这段片元着色器，画面结果与先画天空完全一致。
  sky.renderOrder=1000;scene.add(sky);
  // 水面：只用一个平面 + 一次片元着色，没有额外 RT、没有额外 draw call。
  // 观景平台把视线压得很低，水带在屏幕上只有十几像素；远岸暗堤又必须压低，否则会把水面挡掉大半。
  // 掠射角下按世界 z 布波会混叠成静止横纹，所以大涌浪用低频，细浪线、灯影与碎光按屏幕坐标布相。
  // 夜景远海真正让人认出是水的，是冷色浪线、月光碎光路和被浪切短的窄灯火倒影。
  // 这些细节全部是静态空间纹理：按屏幕行布相的窄亮线一旦随时间平移，
  // 掠射角下每个像素都会被反复扫过，屏幕两侧读出来就是持续闪烁。
  const moonDirection = new THREE.Vector3(-.36, .29, -1).normalize();
  const waterUniforms = {
    uHorizon: { value: new THREE.Color(horizon) },
    uZenith: { value: new THREE.Color('#040a16') },
    uMoon: { value: moonDirection },
    uFogNear: { value: 56 },
    uFogFar: { value: 186 },
  };
  const water = new THREE.Mesh(new THREE.PlaneGeometry(375, 203), new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: 'varying vec3 p;void main(){vec4 world=modelMatrix*vec4(position,1.);p=world.xyz;gl_Position=projectionMatrix*viewMatrix*world;}',
    fragmentShader: `varying vec3 p;
      uniform vec3 uHorizon; uniform vec3 uZenith; uniform vec3 uMoon;
      uniform float uFogNear; uniform float uFogFar;

      void main(){
        vec3 toEye = cameraPosition - p;
        float dist = length(toEye);

        // ── 这条水带的真实尺寸 ────────────────────────────────────
        // 压低远岸暗堤后，720p 下能看见的仍是十几行；颜色与亮度都按「几像素一档」设计。
        float across = clamp((p.z + 68.) / -68., 0., 1.);

        // 掠射角反射天光，但上限压到 0.42：水必须明显暗于天空才分得出来。
        float fresnel = mix(.03, .42, smoothstep(60., 165., dist));
        vec3 deep = vec3(.0010, .0034, .0095);
        vec3 color = mix(deep, uHorizon * .62, fresnel);

        // 近岸到远岸的纵向亮度梯度：贴着看的那一头最暗，往对岸逐渐抬起来。
        color *= .70 + .95 * across;

        // 大涌浪只按空间坐标布相：不再带时间相位，整条水带不会周期性明暗滚动。
        float band = sin(p.z * .035 + p.x * .016) * .58
                   + sin(p.z * .060 - p.x * .034) * .42;
        color *= .62 + .88 * (band * .5 + .5);

        // 按屏幕行布相，用固定的细格把横浪切成短划。
        // 碎光格不再随时间换种子——那会让每个像素逐帧重掷，整条水带看起来一直在闪。
        float row = gl_FragCoord.y;
        vec2 grain = floor(vec2(gl_FragCoord.x / 18., row / 2.));
        float seed = fract(sin(dot(grain, vec2(12.9898, 78.233))) * 43758.5453);
        float fleck = smoothstep(.66, .92, seed);
        float crest = pow(.5 + .5 * sin(row * .34 + p.x * .012), 4.);
        float crest2 = pow(.5 + .5 * sin(row * .52 - p.x * .018), 6.);
        float ripple = max(crest, crest2 * .70) * (.22 + .78 * fleck);
        color += vec3(.012, .035, .058) * ripple * (.45 + .55 * across);

        // ── 对岸灯火倒影 ──────────────────────────────────────────
        // 灯影同样按屏幕列布相：约八十像素一柱，再被固定的空间浪线切成短划，
        // 所以既不会是世界坐标混叠出的斜纹，也不会连成一条棕色带。
        float lane = floor(gl_FragCoord.x / 84.);
        float jitter = fract(sin(lane * 12.9898) * 43758.5453);
        float column = pow(.5 + .5 * sin(gl_FragCoord.x * (.072 + jitter * .021) + jitter * 6.28), 8.);
        float broken = pow(.5 + .5 * sin(row * .46 + p.x * .004 + jitter * 5.1), 3.);
        float streak = pow(column * broken, .70);
        color += vec3(.090, .056, .030) * streak * (.45 + .55 * across) * (.35 + .65 * fleck);

        // ── 月光碎光路 ────────────────────────────────────────────
        // 沿月亮方位把倒影投到水面上：宽度随距离略张，亮线是固定的空间起伏。
        float moonSlope = uMoon.x / uMoon.z;
        float moonX = moonSlope * (p.z - cameraPosition.z);
        float width = 6. + .055 * dist;
        float offset = (p.x - moonX) / width;
        float path = exp(-offset * offset);
        float shimmer = .55 + .45 * sin(row * .38 + p.x * .010);
        float glitter = pow(.5 + .5 * sin(row * .62 - p.x * .014), 5.);
        // 连续的淡蓝底把月光带的位置托出来，上面再叠固定的碎光格。
        color += vec3(.035, .065, .100) * path;
        color += vec3(.170, .250, .340) * path * shimmer * (.30 + .90 * glitter) * (.30 + .70 * fleck);

        // ── 水线 ──────────────────────────────────────────────────
        // 放宽到十几米，远处才不会缩成一根发白、容易闪的子像素线。
        float wl = (p.z + 135.) / 14.;
        color += uHorizon * .45 * exp(-wl * wl);

        // 雾往更暗处收：往天空色收会把刚分出来的明暗差又抹平。
        color = mix(color, uHorizon * .55, smoothstep(uFogNear, uFogFar, dist) * .10);

        // 极轻抖动，压掉大块暗部渐变上的色阶。
        float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        color += (dither - .5) * .0025;

        gl_FragColor = vec4(color, 1.);
      #include <colorspace_fragment>
      }`
  }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, -.67, -80); scene.add(water);
  // 水面刻意不进时间轴：它的输出只由世界坐标与屏幕坐标决定，任何时候都不闪烁。
  const timed = [litMaterial, sky.material as THREE.ShaderMaterial];
  return (time: number) => { for (const material of timed) material.uniforms.uTime.value = time; };
}

