import { Armor, paint } from './weaponPaint';
import type { WeaponId } from './weapons';

const { pearl, ice, steel, navy, dark, orange, gold, blue, cyan, white } = paint;
type Parts = Record<string,Armor>;

// 同系列的橙色陶瓷护圈、蓝色灯带和双层发光芯。
function emitter(a: Armor, r: number) {
  a.disc(dark, 'z', 0, r*1.64, r*.82, 0, 0, 4);
  a.disc(blue, 'z', 2, r*.40, r*.90, 0, 0, 2, .6);
  a.disc(cyan, 'z', 4, r*.33, r*.92, 0, 0, 2, 0);
  a.disc(orange, 'z', r*.39, r*1.17, r, 0, 0, 5);
  a.disc(gold, 'z', r*.56, r*.68, r*1.012, 0, 0, 0, 0);
  a.disc(blue, 'z', -.4, 1, r*.61, 0, 0, 0, .5);
  a.disc(dark, 'z', -1, 0, r*.48, 0, 0, 0, .4);
  a.disc(cyan, 'z', -1.5, -.6, r*.27, 0, 0, 0, 0);
}

function reactor(a: Armor, z: number, y: number, width: number, r: number) {
  for (const sign of [-1,1]) {
    const wheel = (color: number, offset: number, radius: number, bevel: number, ink: number) => {
      const x = sign*(width/2+offset);
      a.disc(color,'x',x-5,x+5,radius,z,y,bevel,ink);
    };
    wheel(dark,0,r,3,.85);
    wheel(orange,4,r*.87,3,.6);
    wheel(navy,7,r*.64,2,.5);
    wheel(blue,8,r*.50,0,0);
    wheel(cyan,9,r*.37,0,0);
    wheel(white,10,r*.19,0,0);
  }
}

function vents(a: Armor, front: number, rear: number, y: number, width: number, count: number) {
  const pitch = (rear - front - 14) / count;
  a.block(dark,front,rear,y-14,y+14,width,7,2,.7);
  for (let i=0; i<count; i++) {
    const z = front+6+i*pitch;
    a.panel(i === count-1 ? blue : cyan,
      [[z+6,y+9],[z+pitch,y+9],[z+pitch-5,y-9],[z+1,y-9]],width+2,0,0);
  }
}

// 枪托后端在第一人称画面中占比很大，补上内嵌的 V 字形能源指示灯。
function indicator(a: Armor, z: number, y: number, size: number) {
  a.block(dark,z-6,z+2,y-size*.57,y+size*.57,size*2.27,3,2,.55);
  for (const side of [-1,1]) {
    const w = size*side;
    const points: [number,number][] = [
      [0,y+size*.06],[w,y+size*.37],[w,y+size*.024],[0,y-size*.33],
    ];
    a.badge(cyan,z+3,side < 0 ? points.reverse() : points);
  }
  a.badge(white,z+3.5,[[0,y+size*.06],[size*.34,y+size*.16],[0,y-size*.32],[-size*.34,y+size*.16]]);
}

function studs(a: Armor, z: number, y: number, width: number) {
  a.disc(navy,'x',-width/2,width/2,7,z,y,0,.4,8);
  a.disc(ice,'x',-width/2-1,width/2+1,4,z,y,0,0,6);
}

function battery(a: Armor, front: number, back: number, bottom: number, top: number, lean: number) {
  a.panel(navy,[[front,top],[back,top],[back+lean,bottom],[front+lean,bottom]],64,5);
  a.block(orange,front+lean-6,back+lean+6,bottom-6,bottom+15,73,5,3);
  a.panel(steel,[[front+12,top-5],[front+29,top-5],[front+lean+29,bottom+22],[front+lean+12,bottom+22]],66,0,.4);
  a.block(cyan,front+lean+12,back+lean-12,bottom+1,bottom+7,75,2,0,0);
}

function grip(a: Armor, z: number, y: number, lean: number, depth: number) {
  const b = y-depth;
  a.panel(dark,[[z,y],[z+99,y],[z+lean+97,b],[z+lean,b]],76,9);
  a.panel(navy,[[z+12,y-20],[z+85,y-20],[z+lean+84,b+15],[z+lean+14,b+15]],83,4,.7);
  for (let i=0; i<4; i++) {
    const t = .35 + i*.12;
    a.block(steel,z+20+lean*t,z+75+lean*t,y-t*depth,y-t*depth+6,85,2,0,.36);
  }
  a.block(orange,z+lean-6,z+lean+102,b-4,b+16,86,6,4);
}

function guard(a: Armor, z: number, y: number, length: number) {
  a.panel(navy,[[z,y+13],[z+15,y+13],[z+34,y-48],[z+18,y-48]],43,3,.75);
  a.block(navy,z+17,z+length,y-56,y-41,43,6,3,.78);
  a.block(steel,z+32,z+length-14,y-56,y-50,45,2,0,.36);
}

function trigger(z: number, y: number) {
  const part = new Armor();
  part.panel(orange,[[z,y+13],[z+17,y+13],[z+12,y-17],[z-6,y-34],[z-12,y-31]],24,3,.65);
  return part;
}

function sight(a: Armor, z: number, y: number) {
  a.block(navy,z-28,z+60,y,y+26,101,8,5);
  a.panel(pearl,[[z-8,y+19],[z+21,y+71],[z+59,y+71],[z+72,y+19]],93,6);
  a.block(dark,z+50,z+74,y+13,y+66,79,9,6);
  a.block(blue,z+68,z+76,y+22,y+57,61,6,1,.5);
  a.block(cyan,z+73,z+77,y+26,y+55,53,5,0,0);
  a.block(white,z+75,z+78,y+46,y+51,36,2,0,0,-3);
  a.block(cyan,z+14,z+50,y+3,y+12,104,3,0,0);
}

// 步枪以两段圆润的白色护甲包裹环形能源舱，侧面露出电量格和复进滑块。
function rifle(): Parts {
  const a = new Armor(), cell = new Armor(), bolt = new Armor();
  emitter(a,49);
  a.block(navy,57,712,-51,40,103,24,12);
  a.block(pearl,65,343,-51,55,119,24,16);
  a.block(orange,89,117,-54,58,126,5,7,.72);
  vents(a,141,310,9,122,7);
  a.block(navy,133,335,-66,-34,102,12,6);
  for (let i=0; i<5; i++) a.block(steel,150+35*i,171+35*i,-71,-47,106,5,3,.58);
  a.block(dark,276,579,41,63,75,8,4);
  a.block(cyan,293,400,53,59,78,2,0,0);
  a.panel(pearl,[[321,38],[362,61],[582,61],[650,11],[620,-59],[531,-98],[349,-98],[321,-71]],135,13);
  a.block(orange,353,416,-8,22,137,8,3,.5);
  a.block(gold,360,406,10,18,138,3,0,0);
  studs(a,365,-67,138);
  studs(a,515,-74,138);
  reactor(a,481,-13,136,57);
  bolt.block(steel,544,583,-6,8,164,4,3,.65);
  bolt.block(orange,546,582,-14,11,176,7,4,.7);
  sight(a,434,62);
  a.block(navy,569,736,-41,54,104,16,10);
  for (let i=0; i<3; i++) a.block(steel,605+i*26,619+i*26,51,57,64,2,1,.44);
  a.panel(pearl,[[593,44],[787,44],[871,18],[881,-116],[763,-116],[637,-46],[593,-46]],118,14);
  a.block(orange,670,707,-50,48,124,7,6,.9);
  a.block(navy,838,898,-134,32,130,15,10);
  a.block(orange,855,886,-133,36,135,9,5,.78);
  a.block(orange,722,765,24,47,110,6,4,.58);
  a.block(gold,735,741,42,48,96,1,0,0);
  indicator(a,898,-7,40);
  vents(a,727,830,-15,120,4);
  guard(a,464,-88,105);
  a.panel(orange,[[514,-86],[533,-86],[528,-114],[510,-120]],26,3,.68);
  grip(a,539,-62,45,188);
  battery(cell,362,467,-285,-76,-39);
  return { Body: a, Magazine: cell, Bolt: bolt };
}

// 狙击枪的双层大镜筒、俯仰旋钮和深蓝色后镜片在持枪视角中也能看见。
function sniper(): Parts {
  const a = new Armor(), bolt = new Armor(), cell = new Armor();
  emitter(a,40);
  a.disc(navy,'z',46,482,25,0,0,4);
  a.disc(pearl,'z',65,176,36,0,0,6);
  a.disc(cyan,'z',180,233,27,0,0,3,.45);
  for (const z of [208,276,319,360]) a.disc(orange,'z',z,z+16,30,0,0,3,.72);
  a.block(dark,360,858,-63,37,80,14,8);
  a.panel(pearl,[[379,12],[422,35],[735,35],[788,2],[745,-64],[476,-64],[379,-26]],99,12);
  vents(a,435,577,-8,102,5);
  a.block(orange,599,646,-67,41,103,8,7);
  a.block(navy,631,783,-17,13,105,5,2,.65);
  bolt.disc(steel,'x',-87,77,11,727,2,2,.8);
  bolt.disc(orange,'x',-108,-74,20,727,2,4);
  bolt.disc(cyan,'x',-110,-106,12,727,2,1,.45);
  a.panel(pearl,[[755,26],[981,26],[1008,1],[1008,-97],[940,-97],[811,-53],[755,-53]],101,12);
  a.block(navy,947,1018,-122,27,118,9,7);
  a.block(orange,967,997,-121,32,122,8,5,.73);
  a.block(orange,804,933,10,43,94,8,5);
  a.block(gold,819,917,39,45,35,2,0,0);
  indicator(a,1018,-12,37);
  studs(a,937,-39,105);
  a.block(blue,810,910,-21,-3,104,6,0,.5);
  a.block(cyan,812,891,-17,-7,107,3,0,0);
  grip(a,758,-40,62,132);
  guard(a,683,-56,107);
  battery(cell,604,679,-157,-48,-10);
  for (const z of [536,706]) {
    a.block(navy,z,z+37,30,96,72,8,6);
    a.disc(navy,'z',z,z+37,56,0,100,6,.85);
  }
  a.disc(pearl,'z',467,788,44,0,100,8);
  a.disc(dark,'z',384,498,64,0,100,8);
  a.disc(pearl,'z',407,514,68,0,100,9);
  a.disc(orange,'z',391,425,70,0,100,6);
  a.disc(cyan,'z',382,388,52,0,100,1);
  a.disc(blue,'z',380,384,44,0,100,2,.6);
  a.disc(navy,'y',131,162,35,630,0,5);
  a.disc(orange,'y',153,176,40,630,0,4);
  a.disc(cyan,'y',173,178,25,630,0,1,.52);
  a.disc(navy,'x',-61,61,30,630,100,6,.72);
  a.disc(orange,'x',-67,67,24,630,100,3,.8);
  a.disc(cyan,'x',-68,68,14,630,100,1,.55);
  a.disc(pearl,'z',743,824,63,0,100,7);
  a.disc(orange,'z',783,811,66,0,100,5,.8);
  a.disc(dark,'z',818,848,63,0,100,5);
  a.disc(cyan,'z',846,850,51,0,100,1,.5);
  a.disc(navy,'z',849,852,46,0,100,0,0);
  a.disc(blue,'z',851,853,39,0,100,0,0);
  a.disc(cyan,'z',852,854,28,-4,93,0,0);
  a.disc(white,'z',854,855,9,15,116,0,0);
  a.disc(white,'z',854,855,4,26,103,0,0);
  return { Control: a, Handle: bolt, Magazine: cell, Trigger:trigger(729,-56) };
}

function revolver(): Parts {
  const a = new Armor(), drum = new Armor(), hammer = new Armor();
  emitter(a,56);
  a.block(navy,54,240,-56,36,91,16,9);
  a.panel(pearl,[[75,48],[223,48],[248,14],[248,-77],[143,-77],[75,-30]],111,13);
  a.block(orange,91,122,-40,51,116,6,4,.78);
  vents(a,134,226,-6,114,4);
  a.block(dark,162,411,28,56,75,10,5);
  a.block(cyan,193,324,38,48,79,3,0,0);
  a.block(orange,81,131,46,76,41,7,4,.8);
  a.panel(pearl,[[372,48],[430,48],[475,2],[463,-106],[382,-106],[355,-75]],99,10);
  a.block(navy,229,416,-112,-85,86,8,5);
  a.block(orange,258,336,-113,-91,89,6,2,.7);
  // 弹巢中心与原装填轨迹重合，八枚蓝色电芯随同一根骨骼转动。
  drum.disc(navy,'z',240,367,64,0,-31,7);
  for (let i=0; i<8; i++) {
    const theta = (i+.5)*Math.PI/4;
    const u = Math.cos(theta), v = Math.sin(theta);
    drum.disc(orange,'z',253,351,21,47*u,-31+47*v,5,.75,12);
    drum.disc(cyan,'z',266,337,9,61*u,-31+61*v,3,.42,12);
    drum.disc(cyan,'z',364,369,9,28*u,-31+28*v,0,.38,12);
  }
  for (const z of [241,347]) drum.disc(pearl,'z',z,z+18,69,0,-31,4,.85);
  hammer.panel(navy,[[361,18],[429,67],[448,67],[420,-21],[371,-33]],47,5);
  hammer.block(orange,408,456,42,66,65,7,4,.78);
  a.block(navy,392,425,24,54,106,7,3,.76);
  for (const x of [-38,38]) a.block(cyan,419,428,34,48,18,3,0,0,x);
  grip(a,376,-77,62,185);
  a.panel(pearl,[[393,-83],[474,-83],[533,-220],[458,-220]],88,7);
  a.block(navy,452,478,-76,-3,91,9,7,.78);
  a.block(orange,458,481,-73,-16,80,7,5,.63);
  a.disc(dark,'z',479,483,23,0,-44,2,.5,8);
  a.disc(blue,'z',482,484,17,0,-44,0,0,8);
  a.disc(cyan,'z',483,485,12,0,-44,0,0,8);
  a.panel(navy,[[462,-109],[491,-109],[541,-230],[513,-230]],91,5);
  a.panel(orange,[[471,-126],[500,-126],[509,-150],[480,-150]],93,3,.55);
  studs(a,457,-192,92);
  reactor(a,420,-63,102,30);
  guard(a,250,-110,163);
  return { Control:a, Drum:drum, Hammer:hammer, Trigger:trigger(333,-110) };
}

function pistol(): Parts {
  const a = new Armor(), slide = new Armor(), cell = new Armor();
  emitter(a,41);
  a.disc(navy,'z',43,268,26,0,0,3);
  a.panel(dark,[[87,-9],[398,-9],[448,-49],[412,-93],[136,-93],[87,-59]],80,8);
  grip(a,291,-63,63,198);
  a.block(orange,165,280,-94,-68,84,7,4,.72);
  a.panel(pearl,[[311,-67],[383,-67],[442,-221],[361,-221]],86,7);
  reactor(a,375,-143,87,31);
  battery(cell,315,419,-280,-92,52);
  slide.block(navy,53,436,-47,37,91,12,8);
  slide.panel(pearl,[[59,20],[96,46],[376,46],[422,14],[382,-53],[105,-53],[59,-17]],106,11);
  slide.block(orange,97,131,-54,49,113,6,4,.8);
  vents(slide,153,270,0,108,5);
  slide.block(navy,154,310,34,50,50,5,2,.65);
  slide.block(cyan,168,290,47,52,28,2,0,0);
  slide.block(orange,339,429,-42,41,110,14,9);
  studs(slide,391,-17,113);
  slide.block(gold,351,364,-32,25,112,4,1,.52);
  for (const z of [290,309,328]) {
    slide.panel(navy,[[z+12,18],[z+23,18],[z+9,-22],[z-2,-22]],109,0,.34);
  }
  slide.block(dark,414,449,-45,43,97,10,7);
  slide.block(blue,445,451,-31,28,69,3,1,.5);
  slide.block(cyan,449,453,-21,21,51,1,0,0);
  slide.block(white,451,454,9,15,32,1,0,0);
  a.panel(navy,[[367,-84],[408,-84],[463,-236],[424,-236]],85,5,.88);
  for(const y of [-128,-149,-170]) {
    const z = 426 - (y+128)*.37;
    a.block(orange,z-30,z+4,y,y+10,88,4,2,.44);
  }
  for(const x of [-36,36]) {
    slide.block(navy,368,419,33,65,29,6,3,.7,x);
    slide.block(cyan,412,421,47,60,17,3,0,0,x);
  }
  slide.block(orange,105,137,40,61,25,5,2,.6);
  guard(a,174,-90,150);
  return { Control:a, Slide:slide, Magazine:cell, Trigger:trigger(268,-90) };
}

// P90 的两处镂空和整排上置电芯与其他长枪形成不同的轮廓。
function p90(): Parts {
  const a = new Armor(), cell = new Armor();
  emitter(a,46);
  a.block(dark,59,633,-53,19,107,15,9);
  a.panel(pearl,[[65,13],[264,13],[301,-39],[256,-62],[184,-62],[121,-140],[68,-98]],124,11);
  a.block(orange,88,124,-92,19,127,7,5,.72);
  vents(a,149,252,-16,127,4);
  a.panel(navy,[[110,-108],[487,-108],[514,-155],[156,-155]],96,7);
  a.panel(pearl,[[231,-42],[319,-42],[369,-137],[294,-137]],107,8);
  a.panel(pearl,[[399,11],[625,11],[644,-118],[602,-164],[477,-164],[411,-83]],129,14);
  a.block(navy,590,649,-167,38,138,19,10);
  a.block(orange,551,604,-164,16,135,10,7);
  a.block(pearl,606,642,-146,34,140,9,6,.81);
  a.block(orange,625,653,-156,31,117,10,6,.88);
  a.block(navy,641,658,-147,20,98,7,4,.62);
  for(const y of [-13,-34,-55]) a.block(y === -55 ? blue : cyan,654,660,y,y+9,63,2,0,0);
  studs(a,533,-105,132);
  a.block(dark,533,607,10,25,91,5,3,.74);
  a.block(orange,546,591,23,29,54,2,0,0);
  reactor(a,486,-65,131,48);
  a.block(orange,269,326,-140,-104,108,6,3,.73);
  a.block(navy,67,159,-3,100,114,22,12);
  a.block(pearl,74,234,68,110,112,14,9);
  a.block(orange,118,147,69,115,115,7,5,.78);
  a.block(dark,205,241,72,110,87,8,4);
  a.block(cyan,235,244,80,102,68,4,0,.4);
  // 每节晶格露出上表面。弹匣整体随原上抛、抽出和复位动作移动。
  cell.block(navy,164,514,13,60,112,11,6);
  cell.block(blue,180,486,29,67,89,8,5,.6);
  for (let i=0; i<9; i++) {
    const z = 188+i*33;
    cell.block(cyan,z,z+24,34,69,103,5,4,.34);
    cell.block(white,z+3,z+10,66,70,72,1,0,0);
  }
  cell.block(orange,478,527,12,75,117,9,6);
  cell.block(gold,488,496,68,77,106,2,0,0);
  cell.block(dark,516,535,20,65,96,7,3,.75);
  cell.block(cyan,533,537,31,53,64,2,0,0);
  return { Control:a, Magazine:cell, Trigger:trigger(223,-54) };
}

export const weaponDesigns: Record<WeaponId, () => Parts> = { rifle, sniper, revolver, pistol, p90 };
