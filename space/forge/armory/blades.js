// Each station is [x, elevation, half breadth]. Elevations and UVs are measured in a 480-unit reference crop.
function blades(T,code,texture){
 const id=parseInt(code,10), profiles={
 1:[66,7,-22,104,-13,7,18,'0e2739 244962 8daaba a6e3ff',[104,-13,14,160,-9,12,340,8,11,436,21,10,458,24,8,480,26,0]],
 2:[183,8,-36,97,-32,8,21,'082148 182337 c38c39 e3be46',[96,-32,16,111,-28,25,147,-19,39,180,-17,52,221,-14,52,274,-9,44,334,-5,33,382,3,20,407,9,11,425,10,0]],
 3:[108,16,-9,125,1,8,24,'ae1521 241d21 e3a448 e72918',[125,1,18,216,8,17,352,21,16,441,30,15,480,33,0]],
 4:[178,469,76,379,34,10,32,'241728 ec4fa8 f5a9cd ff52c0',[380,35,12,330,15,15,240,-18,16,160,-43,15,69,-67,9,37,-76,6,0,-88,0]],
 5:[98,469,32,405,23,14,15,'609f91 81bb96 d6ad73 bbe6ac',[411,23,17,309,4,20,196,-16,23,145,-23,24,88,-28,18,41,-28,9,0,-25,0]],
 7:[84,13,-12,108,-4,6,10,'1b393c 3d6d6b 98e0de c4fcff',[108,-4,13,208,6,12,355,18,11,427,24,10,480,30,0]],
 9:[96,11,-11,103,-5,6,15,'0b5137 104c3d bf9343 4bfcc0',[103,-5,11,214,1,11,425,17,10,455,19,7,480,21,0]],
 12:[168,461,11,368,-4,8,28,'130e22 43235a 555381 9262ff',[368,-4,19,278,-12,24,176,-25,26,87,-31,20,38,-26,13,12,-15,0]],
 15:[56,10,-14,121,-9,10,22,'211f1c 413732 e2a352 ec9a4c',[121,-9,12,262,0,11,455,13,10,470,17,6,480,22,0]],
 16:[97,3,-13,65,-8,8,38,'131834 201b4d 344aca 972dff',[65,-8,18,193,2,23,318,16,22,448,27,16,480,30,7]],
 17:[229,47,-34,140,-33,8,34,'c41d24 481827 fcd876 72ffd5',[140,-33,11,195,-31,12,304,-25,10,366,-17,7,480,8,0]],
 18:[231,87,-61,184,-47,7,28,'151827 2c3545 bd995a 45cfff',[184,-47,15,228,-43,8,380,-25,6,451,-17,5,480,-14,0]],
 19:[124,33,11,156,23,9,23,'c1a767 112952 e2c586 78cfff',[156,23,12,265,32,11,421,45,9,448,50,6,470,56,0]],
 20:[78,103,-23,183,-17,7,16,'46322c 201c1b b28549 30d8ab',[183,-17,10,266,-19,12,318,-18,12,354,-14,11,400,-4,10,439,11,9,462,24,6,480,40,0]],
 21:[143,6,-16,98,-8,7,24,'16161b 736f78 bda471 fff3e1',[97,-8,16,191,-2,18,282,7,20,350,17,26,388,27,26,431,43,21,462,59,12,480,71,0]],
 22:[172,13,-4,95,-1,10,29,'622161 862666 e491bf fd50c3',[95,-1,38,139,3,57,183,6,39,229,8,33,376,16,29,408,18,20,438,20,0]],
 24:[113,458,32,305,2,11,25,'402514 724729 c9964b ec4318',[310,2,22,260,-1,26,211,-10,25,151,-25,30,83,-29,26,34,-32,18,0,-19,0]],
 25:[101,11,-28,123,-21,6,18,'4981a7 7dcbfb 5881a4 00deff',[123,-21,16,185,-14,12,337,1,12,401,14,15,445,24,13,466,37,7,480,49,0]],
 26:[78,9,-20,149,-12,9,26,'5b1385 6b319b edba59 f4ca7f',[149,-12,9,231,-6,9,341,5,9,424,18,8,462,27,6,480,39,0]],
 27:[72,84,-4,185,0,6,25,'81222a 271a1b e7b053 e12e21',[185,0,15,275,5,13,424,17,12,462,23,11,480,27,2]],
 29:[178,32,7,136,14,7,27,'281723 4a182a b70f4b 65f6ff',[136,3,15,225,12,17,300,20,11,480,56,0]],
 30:[79,-73,-12,26,-5,7,22,'55120e 271612 eea33d ff3322',[26,-5,13,125,2,13,303,14,13,448,25,13,480,39,0]],
 31:[78,9,-22,89,-14,6,18,'787246 766b45 beab78 52a9b4',[89,-14,17,186,-5,17,322,10,16,414,21,13,453,24,9,480,25,0]],
 32:[84,8,-31,104,-22,7,20,'131323 222437 565892 9e87ff',[104,-22,9,229,-10,10,319,1,10,395,13,9,450,24,10,466,31,7,480,42,0]],
 33:[79,5,0,100,0,9,30,'b81933 16131e e99733 ff3510',[100,0,10,202,3,10,315,10,9,417,21,9,459,28,8,480,37,2]],
 34:[59,6,-14,80,-12,7,17,'131525 181c29 455da2 5295ff',[80,-12,9,191,-9,10,281,-3,10,379,6,9,423,11,9,450,17,7,480,29,0]],
 35:[69,6,-18,110,-12,7,21,'763ea8 7340a9 e0a455 c280ff',[110,-12,8,228,-5,8,336,4,8,434,16,8,462,24,6,480,34,0]],
 36:[259,10,63,124,78,11,30,'ad732f 361659 c48448 ff79b5',[124,78,11,246,98,11,323,110,10,444,119,8,468,122,6,480,120,0]],
 37:[138,466,17,352,5,8,27,'0a152c 132d50 7496c4 46e4ff',[352,5,21,303,3,9,201,-5,9,153,-13,8,77,-16,7,20,-20,0]],
 38:[69,9,-4,76,1,6,15,'163932 234c45 d3b463 70e6ed',[76,1,11,182,8,11,363,23,11,422,28,11,480,28,0]],
 40:[67,6,-23,113,-13,8,19,'ab1218 191820 c99741 f6d18e',[113,-13,9,277,-1,8,368,6,8,410,13,8,449,23,7,480,33,0]],
 41:[92,7,-35,100,-31,5,14,'b9b6da 3a4077 ebc779 65cfff',[100,-31,8,201,-23,8,305,-11,8,383,2,7,451,16,7,477,31,0]],
 42:[77,6,-16,115,-14,7,24,'172039 1d2a39 7786be bda4ff',[115,-14,9,203,-12,9,317,-1,10,373,6,10,443,21,10,463,29,6,480,39,0]]};
 if(!profiles[id])return null;
 const [height,x0,y0,x,y,r,R,colors,raw]=profiles[id], [base,wrap,metal,accent]=colors.split(' ').map(c=>parseInt(c,16));
 const root=new T.Group(),V=T.Vector3,pi=Math.PI,TAU=2*pi,cos=Math.cos,sin=Math.sin,dir=x>x0?1:-1, L=Math.hypot(x-x0,y-y0),a=Math.atan2(y-y0,x-x0);
 root.name=code;const mat=(color,metalness=.65,roughness=.32,light=0)=>new T.MeshStandardMaterial({color,metalness,roughness,emissive:color,emissiveIntensity:light,side:T.DoubleSide});
 const trim=mat(metal,.76,.29,.09),grip=mat(base,.25,.48,.08),cord=mat(wrap,.24,.55,.06),gem=mat(accent,.28,.22,.48),shine=mat(accent,.12,.24,1.3),steel=mat(0xe3e9f7,.78,.25,.14),dark=mat(0x131526,.46,.35),gold=mat(0xefbb61,.74,.27,.1);
 function part(g,m,X=0,Y=0,Z=0,parent=root){const o=new T.Mesh(g,m);o.position.set(X,Y,Z);parent.add(o);return o}
 function oval(X,Y,Z,u,v,w,m,parent=root){const o=part(new T.SphereGeometry(1,28,16),m,X,Y,Z,parent);o.scale.set(u,v,w);return o}
 function wire(pts,t,m,p=root){return part(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(v=>new V(...v))),Math.max(16,pts.length*2),t,8,false),m,0,0,0,p)}
 function ring(X,Y,Z,r,t,m,parent=root){return part(new T.TorusGeometry(r,t,10,48),m,X,Y,Z,parent)}
 function spike(A,B,w,m){const v=new V(...A),u=new V(...B).sub(v),mid=v.clone().addScaledVector(u,.5);const o=part(new T.ConeGeometry(w,u.length(),8),m,...mid.toArray());o.quaternion.setFromUnitVectors(new V(0,1,0),u.normalize());return o}
 const h=new T.Group();root.add(h);h.position.set(x0,y0,0);h.rotation.z=a;
 function drum(at,len,rad,m,n=32){const o=part(new T.CylinderGeometry(rad,rad,len,n),m,at,0,0,h);o.rotation.z=-pi/2;return o}
 drum(L/2,L,r,grip);const weave=[2,3,4,12,17,19,20,21,30,32,33,36,40,41].includes(id);
 if(weave){for(let s of [-1,1]){let q=Math.max(4,Math.round(L/(r*2.9))),pts=[];for(let i=0;i<=q*32;i++){let b=s*i*TAU/32;pts.push([4+(L-9)*i/(q*32),r*cos(b),r*sin(b)])}wire(pts,r*.22,cord,h)}}
 else if(![5,42].includes(id))for(let i=4;i<L-5;i+=3.3)drum(i,.65,r*1.035,cord);
 for(let t of [0,5,L-6,L])drum(t,t==0?6:1.6,r*1.18,trim,16);
 if(id!==5){oval(0,0,0,r*1.2,r*1.28,r*1.28,trim,h);for(let sign of [-1,1])oval(0,0,sign*r*1.2,r*.55,r*.55,r*.22,gem,h)}
 if([1,2,3,7,9,17,18,19,20,21,22,24,25,27,29,30,37,38].includes(id)){
  oval(x,y,0,R*.83,R,R*.62,trim);for(let s of [-1,1]){const z=s*R*.59;oval(x,y,z,R*.63,R*.63,3,dark);ring(x,y,z,R*.57,1.6,trim);ring(x,y,z+s*2,R*.33,1,steel);oval(x,y,z+s*3,R*.31,R*.31,R*.18,gem);for(let j=0;j<12;j++)oval(x+R*.46*cos(j*pi/6),y+R*.46*sin(j*pi/6),z+s*2,1,1,1,trim)}
 }else if(id!==5){let sides=({12:8,16:8,32:6,34:8,36:4,42:48})[id]||40;drum(L,6,R,trim,sides);drum(L,3,R+.75,cord,sides);drum(L+7,10,r*1.25,trim,12);for(let j=0;j<8;j++){let t=j*pi/4;oval(L+3,R*.71*cos(t),R*.71*sin(t),1,1.25,1.25,gem,h)}}
 const sections=[];for(let i=0;i<raw.length;i+=3)sections.push(raw.slice(i,i+3));
 const surface=mat(0xffffff,.39,.34,[4,7,9,12,16,17,22,25,29,32,33,34,35,36,37,41,42].includes(id)?.64:.27);surface.map=texture;surface.emissiveMap=texture;
 const depth=({2:26,7:4,12:6,21:7,22:9,24:8,27:11,29:6,31:6})[id]||4.4;
 function loft(rows,material,thick,round=false){
  let pos=[],uv=[],idx=[],shape=round?Array.from({length:28},(_,i)=>[cos(i*TAU/28),sin(i*TAU/28)]):[[1,0],[.8,.66],[.18,.94],[0,1],[-.18,.94],[-.8,.66],[-1,0],[-.8,-.66],[-.18,-.94],[0,-1],[.18,-.94],[.8,-.66]],n=shape.length;
  rows=[...rows].sort((a,b)=>a[0]-b[0]);
  rows.forEach(([u,v,w],j)=>{shape.forEach(([f,g],i)=>{pos.push(u,v+w*f,thick*Math.min(1,w/(round?42:8))*g);uv.push(u/480,.5+(v+w*f*.94)/height);let t=j*n+i,k=j*n+(i+1)%n;if(j)idx.push(t-n,k-n,t,k-n,k,t);if(i>0&&i<n-1){if(j==0)idx.push(0,i+1,i);if(j==rows.length-1)idx.push(j*n,t,t+1)}})});
  const mesh=new T.BufferGeometry();mesh.setAttribute('position',new T.Float32BufferAttribute(pos,3));mesh.setAttribute('uv',new T.Float32BufferAttribute(uv,2));mesh.setIndex(idx);let geo=round?mesh:mesh.toNonIndexed();geo.computeVertexNormals();part(geo,material);
 }
 loft(sections,id===29?shine:surface,depth,[2,27].includes(id));
 const edge=[7,12,16,17,25,29,33,35,36,37,41,42].includes(id)?gem:steel;
 if(id!==2)for(let s of [-1,1])wire(sections.map(([u,v,w])=>[u,v+s*w,0]),id===27?1.2:.56,id===27?trim:edge);
 // Reliefs are built on both sides and remain visible edge-on.
 function horn(points,width,m){const p=points.map(([u,v,z=0])=>[x+u,y+v,z]);let end=p.pop();wire(p,width,m);spike(p.at(-1),end,width*1.4,m)}
 for(let s of [-1,1]){
  if(id===2){for(let i=0;i<5;i++)wire([[405,9,0],[439,10+s*(9+i*2),2],[470,10+s*(20+i*6),0]],.9,trim);oval(135,-12,s*18,14,14,6,gold);oval(135,-12,s*22,11,11,5,dark);oval(132,-8,s*27,3,3,1,steel);wire([[166,20,s*12],[179,-7,s*25],[176,-45,s*20],[160,-62,s*8]],1.8,trim);if(s===1)for(let i=0;i<7;i++)spike([183+i*10,29,0],[211+i*7,66-i*3,0],7,gold);horn([[90,-17,s*19],[117,-30,s*25],[155,-32,s*27],[169,-30,s*25]],5,trim)}
  if(id===3||id===9||id===19||id===30){horn([[4,s*9],[6,s*20],[1,s*29],[-16,s*(id===3?49:36)]],4.5,trim);horn([[0,s*10],[11,s*17],[21,s*16],[34,s*24]],3.2,trim);oval(x+4,y+s*24,0,3,5,5,gem)}
  if(id===4){wire([[x-22,y+2,s*6],[x-18,y+37,0],[x+2,y+20,-s*6]],2.7,trim);wire([[x+7,y+18,s*8],[x+37,y+11,0],[x+22,y-17,-s*6]],2.7,gem)}
  if(id===5){oval(x0,y0,0,9,14.5,14.5,grip);ring(x0-2,y0,s*13,5,.9,trim);oval(x0-2,y0,s*13,4,4,2,gem)}
  if(id===7)horn([[0,s*6],[0,s*16],[25,s*30],[53,s*41]],1.8,gem);
  if(id===12||id===42){for(let n=0;n<12;n++){const j=1+n%(sections.length-2),[u,v,w]=sections[j],X=u+10*sin(n*7),Y=v+s*(w+4+6*cos(n*2));spike([X,Y,s*4],[X+sin(n*9)*10,Y+s*4,6*s],1.8,gem)}}
  if(id===16||id===17||id===18||id===37){wire(sections.map(([u,v,w])=>[u,v,s*depth*Math.min(1,w/8)]),id===16?2.1:.78,shine)}
  if(id===17&&s===1){for(let j=0;j<8;j++){const t=j*pi/4;oval(x+cos(t)*11,y+sin(t)*34,0,6,6,8,mat([0xff5832,0xffbf13,0xffff68,0x29f285,0x36d5ff,0x234eff,0x9057f5,0xff52e4][j],.22,.24,.5))}}
  if(id===18||id===37){let f=id===37?-1:1;horn([[3*f,s*10],[10*f,s*23],[9*f,s*44],[-16*f,s*67]],7,trim);horn([[4*f,s*14],[17*f,s*11],[22*f,s*6],[52*f,0]],5,steel);horn([[-7*f,s*14],[-21*f,s*24],[-21*f,s*38],[-7*f,s*51]],5,dark);for(let z of [-1,1])wire([[x,y+s*15,z*10],[x+10*f,y+s*26,z*7],[x+9*f,y+s*43,z*7],[x-15*f,y+s*65,0]],1,gem)}
  if(id===20||id===38){horn([[0,s*3],[7*s,s*12],[13*s,s*18],[25*s,s*23]],4,trim)}
  if(id===21){const fur=mat(0xf5dfcc,.04,.9,.06);for(let j=0;j<16;j++){let t=j*TAU/16,X=x+8*cos(t*3),Y=y+34*sin(t),Z=24*cos(t);oval(X,Y,Z,15,12,11,fur);spike([X,Y,Z],[X-21+sin(t*7)*10,Y*1.48,Z*1.33],8,fur)}break}
  if(id===22){horn([[-2,s*15],[13,s*35],[9,s*58],[-30,s*85]],7,trim);spike([x,y+s*13,0],[x-36,y+s*53,0],9,gem);oval(154,3,s*10,32,15,6,shine);oval(154,3,s*16,10,8,3,steel);oval(154,3,s*19,4,6,1,dark);wire(Array.from({length:64},(_,i)=>[186+i*3.35,5+i*.17+8*sin(i*.66),s*9.6]),1.4,gem)}
  if(id===24){wire([[310,6,s*12],[345,30,s*10],[380,16,s*9],[407,38,s*9],[465,31,0]],7,trim);horn([[4,6,s*9],[-18,18,s*10],[-35,15,s*10],[-59,3,s*8]],7,trim);oval(277,16,s*17,4,4,3,gem);horn([[-20,16],[-10,22],[0,32],[17,52]],3,trim);for(let j=0;j<18;j++)oval(338+5*j,24+9*cos(j*.4),s*14,4,5,2,gold)}
  if(id===25){for(let j=0;j<4;j++)horn([[-6,1,s*5],[5,s*12,s*11],[19,s*(13+j*3),s*8],[47+j*7,s*(14+j*6),2]],2,trim);for(let k=0;k<5;k++)spike([390+6*k,13,s*4],[405+7*k,29-8*k,s*5],4,gem)}
  if(id===26||id===35){if(s===1)for(let i=0;i<3;i++){let t=i*TAU/3;oval(L,R*.72*cos(t),R*.72*sin(t),6,R*.46,R*.46,trim,h)}for(let j=1;j<=4;j++){let b=L*j/5;for(let i=0;i<5;i++)oval(b+3*cos(i*TAU/5),3*sin(i*TAU/5),s*r,2,2,1.3,trim,h)}}
  if(id===27){if(s===1)for(let j of [211,257,345,426,465]){let t=sections.find(i=>i[0]>=j),a=sections[sections.indexOf(t)-1]||t,b=a[1]+(t[1]-a[1])*(j-a[0])/(t[0]-a[0]||1);ring(j,b,0,12,1.6,trim).rotation.y=pi/2}horn([[-4,0],[-18,6*s],[-29,9*s],[-48,6*s]],3,trim)}
  if(id===29){let upper=[[78,17,3],[139,21,11],[205,31,8],[299,46,7],[311,55,0]],lower=[[51,-57,1],[80,-61,4],[115,-37,4],[176,-27,7],[253,-13,11],[279,-1,14],[287,19,0]];for(let rail of [upper,lower]){if(s===1)loft(rail,trim,7);wire(rail.map(([u,v])=>[u,v,s*6]),1,steel)}ring(x,y,s*18,21,2,shine);oval(x,y,s*18,18,18,3,mat(0x1e6092));for(let j=0;j<7;j++){let t=j*TAU/7;wire([[x,y,s*22],[x+12*cos(t),y+12*sin(t),s*22]],.8,shine)}}
  if(id===33){for(let j=0;j<3;j++)horn([[-2,6*s],[j*5-6,14*s],[j*8-9,(22+j*3)*s],[j*12-13,(33+j*4)*s]],4.2,trim)}
  if(id===40)horn([[2,s*15],[10,s*11],[16,s*6],[33,0]],3,trim);
 }
 // The blade of the fish is gilded on the flanks. Carry the rays into the narrow tail lobes.
 if(id===2){for(let s of [-1,1]){loft([[407,10,5],[431,10+11*s,10],[453,10+23*s,8],[477,10+39*s,0]],trim,3);wire([[402,8,0],[421,8,0],[448,7+s*19,0],[477,10+s*40,0]],.95,gold)} }
 if(id===9||id===1||id===31||id===15){for(let j=0;j<3;j++){let at=(j+1)*L/4;drum(at,1.1,r*1.12,trim);drum(at+2,.55,r*1.08,trim)}}
 if([3,17,19,20,27].includes(id)){let c=id===19?mat(0x4156ac,.42,.45):mat(0xa3131c,.19,.57);let len=id===19?174:87;for(let j of [-1,1]){let path=[[x0,y0,j*3],[x0-17,y0-9,j*4],[x0-33,y0-38,j*9],[x0-(id===19?-32:51),y0-51+6*j,j*11],[x0+(id===19?98:-69),y0-28+j*9,-j*9],[x0+(id===19?len:-len),y0-43,j*8]];wire(path,id===19?3.4:1.9,c);wire(path.map(([a,b,z])=>[a,b+2,z+1]),.45,trim)}}
 const kit={loft,spike,ring,part,oval,wire,drum,horn,h,mat,trim,grip,cord,gem,shine,steel,dark,gold,sections,depth,surface,id,x0,y0,x,y,r,R,L,a,dir,height,base,wrap,metal,accent};
 (id<23 ? early : late)(T,code,texture,root,kit);
 return root;
}
