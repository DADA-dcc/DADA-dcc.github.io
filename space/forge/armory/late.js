// Local coordinates of the 480-unit reference crops. Hidden faces are inferred.
function late(T,code,texture,group,kit){
  const id=parseInt(code,10);
  if(!/^2[45679]a$|^3[0-8]a$|^4[012]a$/i.test(code))return;
  const {part,oval,wire,ring,spike,drum,h,mat,trim,grip,cord,gem,shine,steel,dark,gold,
    sections,depth,surface,x0,y0,x,y,r,R,L,height}=kit;
  const sides=[-1,1], pi=Math.PI;
  const bronze=mat(0xa6652b,.78,.36,.09), frost=mat(0x86e9ff,.32,.19,.63);
  const ruby=mat(0xb40f1c,.42,.16,.49), ink=mat(0x151931,.61,.27,.09);
  // Replace the generic disc, wire edges and ornaments. The handle has its own rotated frame.
  for(const o of [...group.children])if(o!==h){group.remove(o);o.geometry.dispose()}
  function stripHandle(test){
    for(const o of [...h.children])if(test(o)){h.remove(o);o.geometry.dispose()}
  }
  function plate(points,z,d,m,parent=group){
    const outline=new T.Shape(points.map(([u,v])=>new T.Vector2(u,v)));
    const b=Math.min(.65,d*.18);
    return part(new T.ExtrudeGeometry(outline,{depth:d,bevelThickness:b,bevelSize:b,bevelSegments:2}),m,0,0,z-d/2,parent);
  }
  function relief(points,z,d,m){for(const s of sides)plate(points,z*s,d,m)}
  function lines(points,z,w,m){for(const s of sides)wire(points.map(([u,v])=>[u,v,s*z]),w,m)}
  function stud(u,v,z,size,m,border=trim){
    for(const s of sides){ring(u,v,s*z,size,.19*size,border);oval(u,v,s*z,size*.88,size*.88,size*.49,m)}
  }
  function collar(at,len,size,m,n=24){return drum(at,len,size,m,n)}
  // Split the UV-mapped core and ground bevels at the shoulder to retain a hard specular edge.
  const rows=sections.map(p=>p.slice()).sort((a,b)=>a[0]-b[0]);
  // Keep a hairline tip so both the bevels and the end cap have valid normals.
  for(const p of rows)if(p[2]===0)p[2]=.12;
  if(id===27)rows.splice(-1,1,[474,26,8],[480,27,.8]);
  if(id===37)rows[0]=[20,-20,.6];
  const half=id===27?9:depth;
  const scale=w=>half*Math.min(1,w/8);
  function point(u,f=0,face=1){
    const j=rows.findIndex(p=>p[0]>=u), b=rows[j<0?rows.length-1:j],a=rows[Math.max(0,j-1)];
    const q=(u-a[0])/(b[0]-a[0]||1),w=a[2]+(b[2]-a[2])*q;
    return [u,a[1]+(b[1]-a[1])*q+w*f,face*scale(w)*(1-.27*Math.abs(f))];
  }
  function trace(path,w,m){for(const s of sides)wire(path.map(([u,f])=>point(u,f,s)),w,m)}
  const edgeColors={24:0xffa444,25:0x95faff,26:0xe2def7,27:0xe8ae4a,29:0x4ecbff,30:0xffcdac,31:0xcabf8b,32:0xb2a2ed,33:0xff8221,34:0xaac7ff,35:0xed91ff,36:0xffc1df,37:0x79eeff,38:0xbcebee,40:0xd1ffed,41:0xc4ccff,42:0xcc8aff};
  const luminous=[24,25,29,33,35,37,41,42].includes(id);
  const edge=mat(edgeColors[id],luminous?.35:.82,.18,luminous?.73:.12);
  surface.metalness=id===27?.31:id===31?.67:.49;
  surface.roughness=id===24?.51:id===27?.27:.23;
  if([32,34,41,42].includes(id))surface.emissiveIntensity=.36;
  const core=id===29?mat(0xcfffff,.08,.14,1.12):surface;
  const shoulder=[24,31,38].includes(id)?.77:id===27?.91:.68;
  const profile=[[1,0],[shoulder,.8],[.13,1],[-shoulder,.83],[-1,0],[-shoulder,-.83],[.13,-1],[shoulder,-.8]];
  const pos=[],uv=[],idx=[];
  for(const [u,v,w] of rows){
    for(const [f,g] of profile){pos.push(u,v+w*f,scale(w)*g);uv.push(u/480,.5+(v+w*f*.94)/height)}
  }
  const geo=new T.BufferGeometry();
  for(const bevel of [false,true]){
    const start=idx.length;
    for(let i=0;i<8;i++)if([0,3,4,7].includes(i)===bevel){
      for(let j=0;j<rows.length-1;j++){
        const a=j*8+i,b=j*8+(i+1)%8;
        idx.push(a,b,a+8,b,b+8,a+8);
      }
    }
    if(bevel)for(let i=1,t=8*(rows.length-1);i<7;i++)idx.push(0,i+1,i,t,t+i,t+i+1);
    geo.addGroup(start,idx.length-start,bevel?1:0);
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx);
  const blade=geo.toNonIndexed();blade.computeVertexNormals();geo.dispose();
  part(blade,[core,edge]);

  if(id===24){
    // The dragon continues into the grip; the open jaw sits over the spine.
    stripHandle(()=>true);
    const body=[[295,11,0],[325,24,0],[359,29,0],[387,15,0],[404,14,0],[409,36,0],[432,37,0],[458,32,0]];
    const curve=new T.CatmullRomCurve3(body.map(p=>new T.Vector3(...p)));
    wire(body,9,bronze);
    for(let i=0;i<26;i++){
      const p=curve.getPointAt((i+1)/28),t=curve.getTangentAt((i+1)/28);
      ring(...p.toArray(),9,.97,trim).quaternion.setFromUnitVectors(new T.Vector3(0,0,1),t);
    }
    plate([[244,16],[257,27],[279,31],[300,40],[321,30],[315,15],[332,4],[328,-16],[306,-26],[313,-9],[299,5],[276,11],[251,8]],0,24,bronze);
    for(const s of sides){
      for(let i=0;i<3;i++)wire([[248,18-i*4,s*13],[269,23-i*5,s*15],[293,34-i*6,s*14],[314,41-i*7,s*8]],1.6,trim);
      spike([293,33,8*s],[318,55,11*s],4,trim);
      wire([[261,14,13*s],[240,2,11*s],[214,9,8*s],[186,0,8*s],[151,-8,8*s]],2.4,trim);
    }
    stud(274,26,15,5,ruby,gold);
    plate([[431,29],[447,46],[462,48],[479,36],[465,18],[449,12],[452,24]],0,16,trim);
    lines([[439,32],[454,37],[465,31],[452,19]],9,1.6,bronze);
    for(const [u,v,k] of [[21,-24,34],[44,-18,13],[114,0,20],[142,3,10],[83,-54,-13],[195,-36,-12]])
      plate([[u-8,v],[u-1,v+k*.4],[u-4,v+k],[u+4,v+k*.65],[u+5,v+k*.28],[u+13,v]],0,2,edge);
  }
  if(id===25){
    plate([[107,-23],[121,-4],[146,12],[170,16],[156,4],[187,7],[164,-6],[136,-10],[150,-21],[179,-22],[148,-36],[126,-35]],0,14,trim);
    for(let i=0;i<3;i++)lines([[121,-21],[138,-4-i*4],[158,1-i*4],[186,6-i*4],[204,1-i*3]],8,.97,i===1?frost:steel);
    stud(125,-21,10,7,gem);
    for(const t of [15,64,L-11])collar(t,6,8,trim,8);
    for(let i=0;i<5;i++){
      const u=389+i*7,v=12+i*2;
      relief([[u-7,v-7],[u+2,v+10],[u+14,v+15-i*2],[u+7,v-6]],4,2,i%2?frost:trim);
    }
    trace([[172,.55],[248,.33],[317,.58],[388,.46]],.87,frost);
  }
  if(id===26||id===35){
    // Recessed three-lobed tsuba, with faces normal to the handle axis.
    stripHandle(o=>o.geometry.type==='SphereGeometry'&&Math.abs(o.position.x-L)<1);
    for(let i=0;i<3;i++){
      const t=i*2*pi/3+(id===35?.43:0),v=R*.68*Math.cos(t),z=R*.68*Math.sin(t);
      oval(L,v,z,6,R*.59,R*.59,trim,h);
      for(const s of sides){
        ring(L+s*5,v,z,R*.34,1.1,bronze,h).rotation.y=pi/2;
        oval(L+s*6,v,z,1.4,3.2,3.2,id===35?bronze:grip,h);
      }
    }
    collar(L+12,id===26?17:9,r*1.16,gold,8);
    if(id===26){
      collar(L*.48,9,r*1.14,trim,12);
      const wave=[];for(let i=0;i<12;i++)wave.push([174+i*23,.13],[183+i*23,-.29],[194+i*23,-.12]);
      trace(wave,.68,mat(0x8c7eab,.62,.33,.25));
    }else{
      for(const at of [10,14,L-15,L-11])collar(at,1.7,r*1.14,trim);
      trace([[124,.65],[224,.62],[335,.63],[430,.68],[461,.51],[477,.08]],1,mat(0x7515bd,.23,.22,.76));
    }
  }
  if(id===27){
    plate([[135,-2],[162,7],[181,24],[202,25],[213,13],[213,-18],[197,-26],[175,-21],[158,-9]],0,19,bronze);
    for(const s of sides){
      plate([[137,2*s],[161,12*s],[186,23*s],[205,20*s],[215,12*s],[194,16*s],[168,9*s]],0,13,trim);
      lines([[145,3*s],[175,10*s],[193,18*s],[211,9*s]],11,1.35,gold);
      wire([[84,-4,s*2],[62,-7,s*3],[37,-17,s*5],[20,-20+12*s,s*4],[1,-22+14*s,s]],1.85,ruby);
    }
    stud(186,0,12,16,ink,gold);stud(186,0,18,10,bronze,trim);
    for(const u of [215,258,345,426,466]){
      const [,v]=point(u),b=ring(u,v,0,10,1.7,trim);b.rotation.y=pi/2;b.scale.y=u<260?1.46:1.25;
    }
    stud(220,2,10,4,ruby);stud(345,11,10,7,trim);stud(457,21,9,4,ruby);
    for(const s of sides)lines([[221,2],[232,2+s*6],[247,4+s*6],[257,5+s*9]],9,1,gold);
    const stars=Array.from({length:16},(_,i)=>[267+10*i,i%2?.34:-.31]);trace(stars,.42,trim);
    for(const p of stars)for(const s of sides)oval(...point(...p,s),1.25,1.25,1.25,gold);
    plate([[467,14],[477,19],[480,27],[474,33],[466,34]],0,15,trim);
  }
  if(id===29){
    const red=mat(0x9e103c,.58,.2,.19);
    plate([[38,8],[96,17],[126,29],[212,40],[223,36],[311,55],[304,42],[287,38],[278,41],[251,35],[245,29],[204,26],[194,29],[143,20],[87,11]],0,13,red);
    plate([[51,-57],[78,-62],[94,-58],[117,-31],[144,-26],[249,-12],[258,4],[286,9],[281,-11],[262,-23],[135,-36],[112,-42],[95,-63],[76,-68]],0,13,red);
    lines([[60,-62],[88,-62],[120,-36],[179,-27],[253,-18],[273,-10],[281,5]],7,.87,frost);
    lines([[93,16],[204,34],[222,30],[296,46]],7,.87,frost);
    for(const s of sides){
      oval(x,y,s*8,29,29,7,ink);oval(x,y,s*15,23,23,2,mat(0x12426d,.54,.19,.22));
      for(const radius of [21,25])ring(x,y,s*16,radius,1.23,frost);
      const strokes=[[-9,13,9,4],[8,14,-10,4],[-13,0,13,0],[0,5,0,-12,-4,-10],[-5,-3,-12,-10],[6,-3,13,-10]];
      for(const line of strokes){const p=[];for(let i=0;i<line.length;i+=2)p.push([x+s*line[i],y+line[i+1],s*18]);wire(p,1.23,shine)}
    }
    ring(31,7,0,9,2.4,red);trace([[150,-.12],[221,-.23],[300,0],[467,0]],1.1,frost);
  }
  if(id===30){
    for(let i=0;i<8;i++){
      const t=i*pi/4;
      const petal=[[9,-6],[19,-7],[i%2?25:30,0],[19,7],[9,6]].map(([u,v])=>[x+u*Math.cos(t)-v*Math.sin(t),y+u*Math.sin(t)+v*Math.cos(t)]);
      plate(petal,0,13,trim);stud(x+16*Math.cos(t),y+16*Math.sin(t),8,3,ruby,bronze);
    }
    oval(x,y,0,17,17,12,bronze);stud(x,y,12,9,ruby,gold);
    for(const s of sides)trace(Array.from({length:29},(_,i)=>[64+i*14,s*.4*Math.sin(i*pi/4)]),.68,gold);
    trace([[444,-.84],[460,-.44],[478,.05]],1.2,edge);
  }
  if(id===31){
    stripHandle(o=>o.position.x<7||o.position.x>L-7);
    collar(0,6,17,trim);collar(5,4,12,grip);
    for(let i=1;i<=7;i++)ring(-3.1,0,0,i*2,.55,bronze,h).rotation.y=pi/2;
    plate([[80,-30],[93,-34],[101,-31],[100,6],[86,8],[79,4],[83,-13]],0,18,trim);
    for(let i=0;i<4;i++)stud(90,-27+9*i,10,3.2,mat(0x14758a,.35,.19,.32),bronze);
    for(const s of sides)trace([[108,.68*s],[183,.68*s],[320,.68*s],[410,.68*s],[451,.67*s],[474,.15*s]],.83,trim);
    for(let i=0;i<15;i++)for(const s of sides)oval(...point(115+22*i,i%2?.3:-.3,s),1.8,1.5,.91,trim);
  }
  if([32,34,42].includes(id)){
    const violet=mat(id===32?0x583784:0x243657,.67,.24,.15);
    const n=id===32?6:id===34?8:32;
    for(const s of sides){collar(L+s*3.5,2,R*.94,steel,n);collar(L+s*5,2,R*.81,violet,n)}
    collar(L+8,6,r*1.46,ink,n);
    const end=id===32?169:id===34?151:189;
    relief([[x+11,y-7],[end-21,y-4],[end,y+9],[end-24,y+8],[x+11,y+8]],4.2,1,ink);
    for(let i=0;i<3;i++){
      const v=y-6+i*4;
      lines([[x+12,v],[x+20+i*3,v+2],[x+29+i*3,v+6],[end-18+i*4,v+7],[end+i*4,v+11]],5.1,.7,id===32?gem:frost);
    }
    if(id===32){
      stud(10,-31,7,4,gem,ink);
      trace([[161,.45],[226,.56],[317,.48],[394,.51],[449,.52],[477,.16]],.79,violet);
      for(const s of sides)plate([[313,5],[323,1],[330,8],[325,12]],s*6,1.4,gem);
    }else if(id===34){
      for(let i=0;i<4;i++)collar(9+17*i,2,7.4,ink,12);
      trace([[108,-.57],[193,-.63],[282,-.58],[377,-.62],[423,-.57],[449,-.45],[475,.06]],.67,steel);
      trace([[113,.28],[125,-.12],[142,.35],[165,.12]],.85,frost);
    }else{
      stud(9,-16,7,4,gem,ink);
      for(let i=0;i<10;i++){
        const u=192+i*25,s=i%2?1:-1;
        trace([[u,-.79*s],[u+6,-.16*s],[u+3,.15*s],[u+13,.85*s]],.48,violet);
        const [,v]=point(u,.76*s);
        plate([[u,v],[u+11,v+4*s],[u+4,v+10*s]],s*(5+i%3),2,i%3?gem:edge);
      }
    }
  }
  if(id===33){
    stripHandle(o=>o.position.x>L-5);
    const flame=[[91,-4],[88,20],[95,17],[99,36],[105,22],[117,38],[115,15],[110,7],[111,-9],[114,-31],[103,-24],[92,-39],[92,-16]];
    plate(flame,0,14,gold);
    relief(flame.map(([u,v])=>[101+(u-101)*.66,v*.77]),8,2,ruby);
    collar(L+13,13,11,trim,8);
    trace(Array.from({length:43},(_,i)=>[123+8*i,-.58+.13*Math.sin(i*2.7)]),1,edge);
  }
  if(id===36){
    stripHandle(o=>o.position.x>=L-5);
    grip.color.setHex(0x37156b);cord.color.setHex(0x6b37a5);
    // Open square lattice in the yz plane. Bars leave real gaps around the hub.
    for(const s of sides){
      for(const k of [17,28]){
        part(new T.BoxGeometry(11,3,2*k+3),trim,L,k*s,0,h);
        part(new T.BoxGeometry(11,2*k,3),trim,L,0,k*s,h);
      }
      for(const k of [-21,-8,8,21]){
        part(new T.BoxGeometry(8,10,2),bronze,L,s*22,k,h);
        part(new T.BoxGeometry(8,2,10),bronze,L,k,s*22,h);
      }
    }
    collar(L,15,16,bronze,16);collar(L+13,11,12,gold,8);
    for(let i=0;i<7;i++)for(const s of sides)oval(11+i*15,0,11*s,2,2,1.5,gold,h);
    trace([[144,-.35],[218,-.53],[260,.11],[318,-.11],[351,.57],[403,.02],[456,.46]],1,mat(0xf85dab,.36,.23,.48));
  }
  if(id===37){
    for(const s of sides){
      plate([[353,5],[341,5+s*32],[354,5+s*55],[340,5+s*50],[315,5+s*30],[296,5+s*27],[311,5+s*17],[277,5+s*6]],0,14,trim);
      lines([[300,5+24*s],[327,5+29*s],[348,5+48*s]],8,1.1,frost);
      wire([[344,5+9*s,0],[363,5+21*s,0],[371,5+39*s,0],[355,5+54*s,0]],7,ink);
      for(let j=0;j<5;j++)ring(370-j*j*.75,5+s*(34+4*j),0,7-j*.6,1,trim).rotation.x=pi/2;
      spike([355,5+s*54,0],[336,5+s*59,0],6,steel);
    }
    plate([[325,5],[349,-17],[368,-10],[375,5],[368,20],[349,27]],0,25,steel);
    for(const s of sides){
      relief([[336,5+s*4],[354,5+s*15],[350,5+s*5]],14,3,shine);
      lines([[286,5],[308,5+s*4],[333,5+s*12]],8,.87,frost);
    }
    stud(333,5,14,4,ink,trim);trace([[27,.1],[106,-.08],[200,0],[300,.02]],1.2,frost);
    for(const at of [12,49,86])collar(at,4,10,trim,12);
  }
  if(id===38){
    plate([[50,-22],[63,-3],[65,6],[78,11],[88,24],[91,12],[83,-2],[70,-6],[63,-15]],0,13,trim);
    stud(x,y,8,5,mat(0x13bb98,.39,.17,.38),gold);
    for(const s of sides)trace([[384,0],[403,.46*s],[416,.22*s],[429,.49*s],[448,.16*s],[470,0]],.68,trim);
    trace([[146,.04],[178,-.13],[193,.21],[206,-.28],[221,.35],[239,.11],[254,-.3]],.91,frost);
    for(let i=0;i<5;i++)spike([249+i*3,17,0],[252+i*2,-9-5*(i%3),i-2],2.32,i%2?frost:trim);
    lines([[233,17],[248,17],[254,13],[255,5],[257,-11]],4,.95,frost);
    for(const at of [8,32,59])collar(at,3,7.4,trim);
  }
  if(id===40){
    collar(L,5,19,trim);grip.color.setHex(0x32151b);cord.color.setHex(0x921824);
    plate([[114,4],[130,1],[140,-7],[158,-5],[151,-18],[135,-20],[124,-29],[114,-30]],0,15,bronze);
    for(let j=0;j<3;j++)lines([[116,2-j*6],[127,-6-j*6],[137,-6-j*6],[146,-10-j*4],[155,-8-j*4]],8,.97,gold);
    stud(137,-9,9,2.8,mat(0x2cd599,.36,.17,.59));
    trace([[158,.3],[190,-.12],[220,.26],[277,.12],[366,.21],[410,.27],[450,.5]],.63,trim);
  }
  if(id===41){
    collar(L,3,15,trim);collar(L/2,5,6.5,trim,8);
    const night=mat(0x242049,.42,.14,.26);
    stud(217,-21,5,4.9,night,gold);
    for(const s of sides)trace([[114,-.2*s],[134,.29*s],[153,-.27*s],[184,.14*s],[209,-.31*s]],.77,frost);
    trace([[227,.44],[308,.36],[384,.43],[450,.4],[473,.03]],.81,night);
    for(const s of sides)wire([[263,-9,3*s],[313,4,5*s],[353,11,6*s],[397,12,5*s],[449,21,3*s]],.61,mat(0x4b3485,.18,.31,.27));
  }
}
