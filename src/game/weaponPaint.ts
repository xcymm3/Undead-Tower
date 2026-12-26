import * as T from 'three';

// 光照、描边和能量灯都在同一遍绘制中完成。所有型号共用这组色板。
export const paint = {
  pearl: 0xfff8ff, ice: 0xc6c7ed, steel: 0x757da9, navy: 0x383963, dark: 0x1e1c3c,
  orange: 0xff8617, gold: 0xffba37,
  blue: 0x008ef9, cyan: 0x00eaff, white: 0xa1fffd,
};

export function weaponPaint() {
  return new T.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      pulse: { value: 0 }, rim: { value: new T.Color() }, rimPower: { value: 0 },
      tint: { value: new T.Color() }, tintPower: { value: 0 },
    },
    vertexShader: `
      attribute vec3 enamel;
      attribute float finish;
      varying vec3 base, face, sight, localPoint;
      varying float layer;
      void main() {
        vec4 point = modelViewMatrix * vec4(position, 1.);
        vec3 n = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * point;
        // 反向壳沿平滑的外法线扩张，保持远端枪口和近端枪托的墨线粗细接近。
        if (finish < 0.) {
          vec2 aspect = vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.);
          gl_Position.xy += aspect * n.xy * gl_Position.w * (-finish * .0085);
          gl_Position.z += .000045 * gl_Position.w;
        }
        base = enamel;
        localPoint = position;
        face = n;
        sight = -point.xyz;
        layer = finish;
      }`,
    fragmentShader: `
      uniform float pulse, rimPower, tintPower;
      uniform vec3 rim, tint;
      varying vec3 base, face, sight, localPoint;
      varying float layer;
      void main() {
        vec3 n = normalize(face);
        vec3 v = normalize(sight);
        float light = dot(n, normalize(vec3(-.55, .81, .27)));
        float edge = 1. - abs(dot(n, v));
        vec3 c = mix(base, tint, tintPower);
        // 奶白色向光面、淡紫色背光面和分级反光带。
        c *= mix(vec3(.49,.41,.69), vec3(.78,.69,.94), smoothstep(-.39,-.29, light));
        c = mix(c, mix(base, tint, tintPower), smoothstep(.57,.64,light));
        c *= .93 + .18 * light;
        c += vec3(.17,.15,.10) * smoothstep(.82,.87,light);
        c += vec3(.20,.17,.15) * smoothstep(.93,.95,dot(n,normalize(vec3(-.23,.85,.48))));
        c += vec3(.09,.12,.20) * smoothstep(.81,.87,edge);
        // 跨过面板的窄反光带，与枪身一起运动。
        float sweep = fract(dot(localPoint,vec3(.29,.38,1.)) / 224.);
        float sheen = smoothstep(.53,.55,sweep) - smoothstep(.64,.66,sweep);
        c += (.036 + .1 * base) * sheen * smoothstep(.01,.36,light);
        c += vec3(.015,.006,.009) * pulse;
        c += rim * pow(edge,2.4) * rimPower;
        if (layer > .5) {
          c = base * (.93 + .24 * n.y + .5 * pulse) + vec3(.21,.34,.46) * pulse;
          c += vec3(.26,.23,.34) * sheen;
        }
        if (layer < 0.) c = vec3(.009,.006,.036);
        gl_FragColor = vec4(c,1.);
        #include <colorspace_fragment>
      }`,
  });
}

type Point = [number, number];
type Axis = 'x' | 'y' | 'z';
const V = T.Vector3;

/**
 * 每根可动骨骼对应一批装甲片。侧视图用 [距离枪口, 高度] 表示，右手方向为 +X。
 * 沿截面挤出带倒角的凸壳，平面使用面法线，外描边使用连续的顶点法线。
 */
export class Armor {
  private positions: number[] = [];
  private normals: number[] = [];
  private colors: number[] = [];
  private finishes: number[] = [];
  private indices: number[] = [];

  private shell(col: number, profile: Point[], axis: Axis, start: number, end: number,
    bevel: number, ink: number) {
    const emit = col === paint.blue || col === paint.cyan || col === paint.white;
    const rgb = new T.Color(col);
    const n = profile.length;
    const vertex = (p: T.Vector3, normal: T.Vector3, layer: number) => {
      this.positions.push(p.x, p.y, p.z);
      this.colors.push(rgb.r, rgb.g, rgb.b);
      this.normals.push(normal.x, normal.y, normal.z);
      this.finishes.push(layer);
      return this.finishes.length - 1;
    };
    // 每一个顶点的外侧平分线，保留切角处的等宽内缩。
    const offsets = profile.map(([z,y], i) => {
      const prev = profile[(i+n-1)%n], next = profile[(i+1)%n];
      const a = new T.Vector2(z-prev[0], y-prev[1]).normalize();
      const b = new T.Vector2(next[0]-z, next[1]-y).normalize();
      return new T.Vector2(-a.y-b.y, a.x+b.x).multiplyScalar(1/Math.max(.3,1+a.dot(b)));
    });
    const orient = (x: number, y: number, z: number) => axis === 'x' ? new V(x,y,z)
      : axis === 'z' ? new V(-z,y,x) : new V(-y,x,z);
    const outline = this.finishes.length;
    const ring = (x: number, inset: number, side: number) => profile.map(([z,y],i) => {
      const {x:dz, y:dy} = offsets[i];
      const pos = orient(x, y-inset*dy, z-inset*dz);
      if (ink) vertex(pos, orient(side,dy,dz).normalize(), -ink);
      return pos;
    });
    const rings = bevel
      ? [ring(start,bevel,-1.5),ring(start+bevel,0,-.37),ring(end-bevel,0,.37),ring(end,bevel,1.5)]
      : [ring(start,0,-1),ring(end,0,1)];
    const points = rings.flat();
    const face = (ids: number[]) => {
      const [a,b,c] = ids.map(i => points[i]);
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      const index = this.finishes.length;
      for (const i of ids) vertex(points[i],normal,emit ? 1 : 0);
      for (let k=1; k<ids.length-1; k++) {
        this.indices.push(index, index+k, index+k+1);
        if (ink) this.indices.push(outline+ids[0], outline+ids[k+1], outline+ids[k]);
      }
    };
    face(profile.map((_,i) => n-i-1));
    for (let row=0; row<rings.length-1; row++) {
      for (let i=0; i<n; i++) {
        const a = row*n+i, b = row*n+(i+1)%n;
        face([a,b,b+n,a+n]);
      }
    }
    face(profile.map((_,i) => points.length-n+i));
  }

  panel(col: number, profile: Point[], width: number, bevel = 0, ink = 1, x = 0) {
    this.shell(col,profile,'x',x-width/2,x+width/2,bevel,ink);
  }

  badge(col: number, z: number, profile: Point[]) {
    this.shell(col,profile,'z',z-2,z,0,0);
  }

  block(col: number, z0: number, z1: number, y0: number, y1: number, width: number,
    cut = 0, bevel = 0, ink = 1, x = 0) {
    const r = Math.min(cut,(y1-y0)*.49,(z1-z0)*.49);
    this.panel(col, r ? [[z0+r,y1],[z1-r,y1],[z1,y1-r],[z1,y0+r],
      [z1-r,y0],[z0+r,y0],[z0,y0+r],[z0,y1-r]] :
      [[z0,y1],[z1,y1],[z1,y0],[z0,y0]],width,bevel,ink,x);
  }

  // 轴线为 z 时是镜筒或枪口，为 x 时是侧面的能源轮，为 y 时是顶部的旋钮。
  disc(col: number, axis: Axis, start: number, end: number, radius: number,
    u = 0, v = 0, bevel = 0, ink = 1, count = 24) {
    const points: Point[] = Array.from({length:count},(_,i) => {
      const a = 2*Math.PI*(i+.5)/count;
      return [u + radius*Math.sin(a), v + radius*Math.cos(a)];
    });
    this.shell(col,points,axis,start,end,bevel,ink);
  }

  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normals,3));
    g.setAttribute('enamel', new T.Float32BufferAttribute(this.colors,3));
    g.setAttribute('finish', new T.Float32BufferAttribute(this.finishes,1));
    g.setIndex(this.indices);
    return g;
  }
}
