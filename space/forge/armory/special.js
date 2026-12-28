// Classic script. Each call owns all of its geometry and materials.
function special(T, code) {
  'use strict';
  if (!['06a','08a','10a','11a','13a','14a','14b','23a','28a','39a'].includes(code)) return null;
  const root=new T.Group(), model=new T.Group(), pi=Math.PI, sides=[-1,1];
  root.name=code; root.add(model);
  const vec=(x,y,z=0)=>new T.Vector3(x,y,z);
  const metal=(color,metalness=.62,roughness=.31,emissive=0,emissiveIntensity=.6)=>new T.MeshStandardMaterial({color,metalness,roughness,emissive,emissiveIntensity,side:T.DoubleSide});
  const silver=metal(0xdce5f2), edge=metal(0xf7fbff,.42,.2), iron=metal(0x566276), dark=metal(0x222637,.44), gold=metal(0xffc45d,.68,.27), brass=metal(0xb4763b), red=metal(0xbe2032,.33), ruby=metal(0xf92031,.4,.18,0xe60023), cyan=metal(0x75eeff,.25,.18,0x10dfff,1.3), white=metal(0xf2f2f6,.21), black=metal(0x11141c,.21,.68);
  function place(p,m,x=0,y=0,z=0){p.add(m);m.position.set(x,y,z);return m}
  function part(p,name,x,y,z){const g=place(p,new T.Group(),x,y,z);g.name=name;return g}
  function mesh(p,m,geo,x,y,z){return place(p,new T.Mesh(geo,m),x,y,z)}
  function box(p,m,x,y,z,w,h,d,angle=0){const o=mesh(p,m,new T.BoxGeometry(w,h,d),x,y,z);o.rotation.z=angle;return o}
  function ball(p,m,x,y,z,a,b=a,c=a){const o=mesh(p,m,new T.SphereGeometry(1,24,14),x,y,z);o.scale.set(a,b,c);return o}
  function rod(p,m,a,b,r,t=r,n=20){const u=vec(...a),v=vec(...b),d=v.clone().sub(u);const o=mesh(p,m,new T.CylinderGeometry(t,r,d.length(),n),...u.lerp(v,.5).toArray());o.quaternion.setFromUnitVectors(vec(0,1),d.normalize());return o}
  const shaft=(p,m,a,b,r,t=r,n)=>rod(p,m,[a,0],[b,0],r,t,n);
  function hoop(p,m,x,y,z,r,t,axial=false){const o=mesh(p,m,new T.TorusGeometry(r,t,8,36),x,y,z);if(axial)o.rotation.y=pi/2;return o}
  function wire(p,m,r,points){return mesh(p,m,new T.TubeGeometry(new T.CatmullRomCurve3(points.map(a=>vec(...a))),Math.max(10,points.length*2),r,7,false))}
  function plate(p,m,xy,d,z=0,b=.012){const path=new T.Shape(xy.map(([x,y])=>new T.Vector2(x,y)));return mesh(p,m,new T.ExtrudeGeometry(path,{depth:d,bevelEnabled:b>0,bevelSize:b,bevelThickness:b,bevelSegments:2}),0,0,z-d/2)}
  function strip(p,m,rows){const v=[],ix=[];rows.forEach(([a,b],i)=>{v.push(...a,...b);const k=i*2;if(i)ix.push(k-2,k-1,k,k,k-1,k+1)});const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(v,3));geo.setIndex(ix);geo.computeVertexNormals();return mesh(p,m,geo)}
  const seq=(n,f)=>Array.from({length:n+1},(_,i)=>f(i/n,i));
  function around(p,n,fn){for(let i=0;i<n;i++){const g=part(p,'rib '+i);g.rotation.x=2*pi*i/n;fn(g,i)}}
  // Cross sections are x, centreline, half-width, half-thickness.
  function blade(p,m,bevel,rows){for(const s of sides)for(const z of sides){const line=(a,k)=>[a[0],a[1]+a[2]*s*k,a[3]*z*(k===1?0:k===0?1:.78)];strip(p,m,rows.map(a=>[line(a,0),line(a,.64)]));strip(p,bevel,rows.map(a=>[line(a,.64),line(a,1)]))}}
  function bind(p,a,b,r,m,n){wire(p,m,.022,seq(n*10,t=>[a+(b-a)*t,r*Math.cos(2*pi*t*n),r*Math.sin(2*pi*t*n)]))}
  function stone(p,x,y,r,m,rim=gold,z=.12){for(const s of sides){hoop(p,rim,x,y,z*s,r,.033);ball(p,m,x,y,z*s,r*.92,r*.92,r*.69)}}
  if(code==='06a'){
    const g=part(model,'却邪 · 银脊');shaft(g,iron,-5,2,.042,.084);shaft(g,silver,-4.92,1.4,.044,.068);shaft(g,dark,-5.65,-4.9,.002,.094,6);
    for(const x of [-5,-4.88,-4.6,1,1.17,1.34,1.51,1.8])hoop(g,silver,x,0,0,.086,.022,true);
    blade(g,iron,edge,[[1.8,0,.1,.1],[2.16,0,.38,.16],[2.6,0,.36,.15],[3.5,0,.24,.11],[5.4,0,.001,.001]]);
    const gunmetal=metal(0x242532,.77,.21),ember=metal(0xff544e,.25,.3,0xff1015,1.6);
    shaft(g,gunmetal,-4.9,1.86,.054,.09,12);
    for(const x of [-4.84,-4.55,1.11,1.48,1.72])shaft(g,gunmetal,x-.08,x,.115,.095,8);
    plate(g,gunmetal,[[1.6,0],[1.74,.27],[2.01,.34],[2.25,0],[2.01,-.34],[1.74,-.27]],.33);
    for(const s of sides){
      plate(g,gunmetal,[[1.87,0],[2.04,s*.46],[2.14,s*.32],[2.48,s*.39],[2.63,s*.56],[2.75,s*.37],[3.36,s*.23],[2.64,0]],.22);
      for(const z of sides){
        plate(g,silver,[[2.11,.26*s],[2.45,.35*s],[2.6,.49*s],[2.51,.28*s],[2.28,.21*s]],.017,z*.124,.004);
        strip(g,gunmetal,[[[2.05,0,.183*z],[2.38,.23*s,.16*z]],[[2.74,0,.165*z],[3.15,.23*s,.135*z]],[[5.35,0,.005*z],[5.34,.005*s,.005*z]]]);
        wire(g,ember,.014,[[2.56,.09*s,.18*z],[2.8,.18*s,.17*z],[2.91,.123*s,.154*z],[3.14,.17*s,.143*z],[3.59,.084*s,.119*z]]);
      }
    }
    stone(g,1.93,0,.18,ruby,iron,.185);
    for(const z of sides)for(let j=0;j<8;j++){
      const a=j*pi/4;box(g,silver,1.93+.22*Math.cos(a),.22*Math.sin(a),.178*z,.085,.045,.06,a);
    }
    for(let i=0;i<9;i++){
      const p=part(g,'赤电',-4.9+i*.8,0,0);p.rotation.x=i*2.42;
      strip(p,ember,[[0,.065],[.18,.22],[.15,.088],[.39,.19],[.32,.28]].map(([x,y])=>[[x,y,0],[x+.015,y+.012,.006]]));
    }
  }
  if(code==='08a'){
    const g=part(model,'听雨 · 合伞'),jade=metal(0x328b8a,.43),ivory=metal(0xd1e6da,.3);shaft(g,black,-4.2,-1.3,.18);bind(g,-4.1,-2.59,.182,jade,7);
    for(const x of [-4.24,-4.13,-2.64,-2.5,2.93,3.18])shaft(g,gold,x,x+.077,x>0?.35:.212);
    const silk=metal(0x87ccbf,.12,.55),enamel=metal(0x125c62,.47,.19),pearl=metal(0xe2fff6,.27,.17,0x7dc2aa,.36);
    ball(g,jade,-2.27,0,0,.32,.22,.22);shaft(g,enamel,-1.32,3.34,.44,.21,16);ball(g,jade,3.35,0,0,.39,.35,.35);
    for(const [x,r] of [[-1.36,.616],[-.48,.584],[.97,.496],[2.93,.326]]){
      shaft(g,enamel,x-.055,x+.055,r);for(const s of sides)hoop(g,gold,x+s*.052,0,0,r,.015,true);
    }
    around(g,16,(rib,i)=>{
      const pts=[[-1.36,.596,0],[-.47,.56,0],[.93,.483,0],[2.91,.315,0]];
      for(const s of sides){
        strip(rib,s>0?silk:i%2?ivory:jade,pts.map(([x,y])=>[[x,y,0],[x,y*.8,s*y*.8*Math.tan(pi/16)]]));
        wire(rib,gold,.014,pts.map(([x,y])=>[x,y+.015,s*.028]));
      }
      rod(rib,brass,[-1.56,.17],[-1.34,.59],.035,.05);
      blade(rib,silver,edge,[[-2.31,.64,.002,.002],[-2.05,.666,.055,.04],[-1.53,.625,.084,.062],[-1.32,.595,.051,.045]]);
      rod(rib,enamel,[-1.61,.699],[-1.45,.696],.025,.039,6);
      for(const [x,y] of pts)box(rib,x===-.47?pearl:gold,x,y+.034,0,.088,.055,.09);
      if(i%2===0){
        wire(rib,gold,.024,[[3.24,.35],[3.54,.31],[3.79,.18],[4.24,.116]]);
        wire(rib,brass,.017,[[-2.6,.19],[-2.28,.247],[-2.01,.15]]);
        ball(rib,pearl,3.46,.34,0,.058,.033,.044);
      }
    });
    blade(g,iron,silver,[[3.52,0,.13,.14],[3.78,0,.195,.13],[5.46,0,.001,.001]]);
    for(const z of sides){rod(g,gold,[3.63,0,.145*z],[5.44,0,0],.037,.002);ball(g,pearl,3.91,0,.14*z,.16,.054,.038)}
    hoop(g,gold,-4.33,0,0,.108,.025);hoop(g,ivory,-4.76,-.79,0,.165,.063);hoop(g,gold,-4.76,-.79,0,.227,.014);
    wire(g,gold,.018,[[-4.35,-.08],[-4.54,-.49],[-4.69,-.59]]);
    for(let i=0;i<8;i++)ball(g,gold,-4.76+.167*Math.cos(i*pi/4),-.79+.167*Math.sin(i*pi/4),.056,.017);
    for(const s of sides){
      const ribbon=new T.CatmullRomCurve3([vec(-4.35,-.06),vec(-4.47,-.44,.04),vec(-4.59+s*.52,-.74,s*.12),vec(-4.75+s*.57,-1.36),vec(-4.58+s*.6,-1.65)]);
      const rows=seq(36,t=>sides.map(k=>{const p=ribbon.getPoint(t),w=k*.09*Math.sin(pi*t)**.5;return [p.x+w*Math.cos(t*6),p.y+.36*w,p.z+w*Math.sin(t*6)]}));
      strip(g,s>0?silk:jade,rows);for(const j of [0,1])wire(g,ivory,.008,rows.map(row=>row[j]));
    }
    ball(g,brass,-4.92,-1.01,0,.095);for(let i=0;i<8;i++)wire(g,jade,.023,[[-4.94,-1.02],[-5.14+i*.02,-1.31,i*.017],[-4.85+i*.025,-1.85,i*.02]])
  }
  if(code==='10a'){
    const g=part(model,'千机伞 · 展开'),cloth=metal(0xe1e2e9,.12,.65);g.rotation.set(.14,-.68,1.49,'ZYX');
    shaft(g,iron,-4.3,1.67,.095);shaft(g,dark,-4.5,-3.18,.145);bind(g,-4.45,-3.25,.14,silver,10);
    for(const x of [-4.5,-3.2,-1.55,1.4,1.68,1.87])shaft(g,silver,x,x+.12,.205);
    shaft(g,red,1.69,2,.204);shaft(g,silver,2,2.74,.235,.001,10);
    const lacquer=metal(0xaa1027,.22,.38),lining=metal(0xc6bfae,.12,.66);
    shaft(g,dark,1.27,1.61,.38,.42,10);shaft(g,iron,1.61,1.81,.42,.203,10);
    for(const x of [1.84,1.96,2.07])hoop(g,silver,x,0,0,.21,.026,true);
    shaft(g,iron,-1.69,-1.36,.245,.29,10);
    around(g,10,r=>{
      const a=pi/10;
      function at(t,u,lift=0){return [1.58-1.76*t*t-.45*t+lift+.063*t*(1-u*u),3.48*t*Math.cos(a),3.48*t*u*Math.sin(a)]}
      function patch(m,beg,end,lo,hi,h){strip(r,m,seq(24,t=>{const k=beg+t*(end-beg);return [at(k,lo(t),h),at(k,hi(t),h)]}))}
      for(let j=-4;j<4;j++){
        const lo=()=>j/4,hi=()=>(j+1)/4;
        patch(cloth,.076,.95,lo,hi,0);patch(lacquer,.95,1,lo,hi,0);
        patch(lining,.076,.95,lo,hi,-.022);
      }
      wire(r,gold,.009,seq(12,t=>at(.941,2*t-1,.01)));
      wire(r,red,.019,seq(12,t=>at(1,2*t-1)));
      for(const s of sides){patch(red,.12,.91,t=>s*(.52+.15*t),t=>s*(.52+.15*t+.14*Math.sin(pi*t)),.017);patch(gold,.38,.89,t=>s*.48,t=>s*(.48-.09*Math.sin(t*pi)),.017)}
      for(const [m,start,finish,w,h] of [[red,.18,.9,.39,.019],[white,.38,.85,.275,.034],[red,.53,.81,.147,.049]]){const width=t=>w*Math.min(t/.71,(1-t)/.29);patch(m,start,finish,t=>-width(t),width,h)}
      const rib=part(r,'钢骨');rib.rotation.x=a;wire(rib,iron,.055,seq(14,t=>[1.62-1.76*t*t-.45*t,3.48*t,0]));wire(rib,gold,.019,seq(14,t=>[1.68-1.76*t*t-.45*t,3.48*t,0]));
      rod(rib,silver,[-1.5,.21],[.82,1.85],.043);rod(rib,dark,[-.58,.88],[1.18,1.2],.027);
      for(const [x,y,d] of [[.82,1.85,.087],[1.54,.41,.138],[-1.5,.258,.063]]){
        rod(rib,iron,[x,y,-d],[x,y,d],d,d,10);
        rod(rib,gold,[x,y,-d-.012],[x,y,d+.012],d*.59,d*.59,8);
      }
      const spike=part(rib,'菱纹骨刃',-.43,3.325,0);spike.rotation.z=2.41;spike.rotation.x=0;
      const face=part(spike,'镜面刃');face.rotation.x=pi/2;
      blade(face,iron,edge,[[-.38,0,.038,.046],[0,0,.138,.082],[.28,0,.112,.073],[.94,0,.001,.001]]);
      for(const z of sides){
        plate(face,gold,[[-.23,0],[.066,.109],[.34,0],[.066,-.109]],.012,.081*z,.003);
        plate(face,red,[[-.16,0],[.066,.079],[.26,0],[.066,-.079]],.009,.093*z,.002);
        wire(face,gold,.016,[[-.34,.048*z,0],[.09,.167*z,0],[.52,.121*z,0],[.67,.09*z,0]]);
      }
    });
    g.rotation.x=.21;
  }
  if(code==='11a')for(const s of sides){
    const g=part(model,s>0?'擂天 · 日':'擂天 · 月',-1.75*s,1.25*s,0);g.rotation.z=s>0?pi-.14:.14;
    const base=metal(s>0?0x4b251f:0x142644,.56,.4),inlay=s>0?ruby:cyan;
    const relief=metal(s>0?0xd09a61:0xa9b1c3,.71,.32),bronze=metal(s>0?0x915637:0x485375,.63,.39);
    shaft(g,dark,-2.4,1,.11);bind(g,-2.35,-.92,.109,brass,10);ball(g,base,0,0,0,1.05,1.15,1.15);
    around(g,8,(r,i)=>{
      // Raised flutes tuck under both collars. The ornament follows the recessed sphere.
      const arc=(t,z,h=0)=>[1.05*Math.cos(t*pi),.39+.914*Math.sin(t*pi)+h,z*(.42+.58*Math.sin(t*pi))];
      for(const k of sides){
        strip(r,relief,seq(28,t=>[arc(t,0),arc(t,k*.114,-.022)]));
        strip(r,bronze,seq(28,t=>[arc(t,k*.114,-.022),arc(t,k*.16,-.19)]));
        wire(r,brass,.02,seq(20,t=>arc(t,k*.141,-.09)));
        wire(r,gold,.012,seq(20,t=>arc(t,k*.113,-.02)));
        rod(r,bronze,[k*.94,.43],[k*1.25,.17],.088,.04,8);
      }
      const p=part(r,'瓣间嵌饰');p.rotation.x=pi/8;
      const on=(x,z,h=0)=>[x,Math.sqrt(1.15**2*(1-(x/1.05)**2)-z*z)+h,z];
      for(const k of sides){
        wire(p,relief,.02,seq(28,t=>on(1.8*t-.9,k*(.18-.119*Math.cos(t*4*pi))*(1-.43*Math.abs(2*t-1)),.013)));
        wire(p,brass,.013,seq(18,t=>on(k*(.36+.246*t),.119*Math.sin(t*2*pi),.015)));
      }
      if(i%2===0){
        for(const x of [-.3,0,.3])ball(p,inlay,...on(x,0),x===0?.099:.041);
        wire(p,relief,.029,[[.25,1.14,0],[0,1.16,.14],[-.25,1.14,0],[0,1.16,-.14],[.25,1.14,0]]);
      }else for(const k of sides)wire(p,relief,.018,seq(28,t=>on(.6*t-.3,k*.152*Math.sin(t*pi*2),.02)));
    });
    for(const q of sides){shaft(g,bronze,q*.93,q*1.27,.58,.18,16);hoop(g,relief,q*.98,0,0,.532,.036,true);hoop(g,gold,q*1.24,0,0,.22,.032,true)}
    shaft(g,brass,1.23,1.47,.21,.08,8);ball(g,inlay,1.46,0,0,.082);shaft(g,gold,-2.48,-2.32,.158);
    for(let i=0;i<21;i++){const link=hoop(g,brass,-2.55-i*.154,-s*.28*Math.sin(i*.16),0,.066,.016);link.scale.x=1.67;link.rotation.x=i%2?1.35:.23}
  }
  if(code==='13a')for(const magic of [true,false]){
    const g=part(model,magic?'魔剑':'镇妖剑',0,magic?.84:-.84,0), grip=metal(magic?0x141945:0x325331,.15), steel=metal(magic?0x242073:0x536274),rim=magic?metal(0x9baeff,.44,.25,0x162bce):silver;
    if(!magic)g.rotation.z=pi;
    shaft(g,grip,-5,-2.84,.13);bind(g,-4.95,-2.94,.133,magic?dark:grip,16);shaft(g,iron,-5.14,-4.94,.19,.158,8);
    blade(g,steel,rim,[[-2.93,0,magic?.49:.31,.114],[-1.67,0,.304,.101],[4.67,0,.289,.093],[4.68,0,magic?.363:.289,.09],[5.13,0,.001,.001]]);
    const trim=magic?metal(0x7969ba,.68,.22):metal(0xdbc898,.63,.26),core=magic?metal(0x24349b,.25,.24,0x1c30aa,.52):metal(0x1d232c,.52,.39);
    shaft(g,core,-5.21,-5.04,.121,.19,8);
    for(const x of [-5.06,-4.97,-3.26,-3.17])hoop(g,trim,x,0,0,.157,.018,true);
    for(const z of sides){
      strip(g,core,[[-2.76,.21,.115],[-1.67,.175,.105],[4.645,.17,.099],[5.08,.001,.016]].map(([x,w,h])=>[[x,-w,h*z],[x,w,h*z]]));
      for(const k of sides)wire(g,trim,.01,[[-2.95,0,.198*z],[-3.08,.48*k,.19*z],[-3.11,.76*k,.18*z],[-2.97,.75*k,.182*z],[-2.74,.29*k,.18*z]]);
    }
    if(magic){
      for(const s of sides){
        plate(g,dark,[[-3.09,0],[-3.17,.55*s],[-3.24,.72*s],[-3.16,.89*s],[-2.94,.88*s],[-2.64,.72*s],[-2.87,.62*s],[-2.89,.42*s],[-2.72,.22*s],[-2.45,0]],.32);
        for(const z of sides)wire(g,steel,.037,[[-3.01,.82*s,.151*z],[-3.05,.51*s,.164*z],[-2.87,.29*s,.189*z],[-2.48,.09*s,.145*z]]);
      }
      ball(g,steel,-2.83,0,0,.42,.29,.225);stone(g,-2.83,0,.16,cyan,rim,.214);
      const glyphs=['01254','03678','14752','30125','03258','01347','63015','1478','20574','36741'];
      for(let i=0;i<21;i++)for(const z of sides)wire(g,cyan,.022,[...glyphs[i%10]].map(c=>[-2.17+i*.324+(c%3)*.093,(Math.floor(c/3)-1)*.121,z*.104]));
    }else{
      plate(g,iron,[[-3.17,-.82],[-2.96,-.81],[-2.64,0],[-2.96,.81],[-3.17,.82]],.33);stone(g,-2.97,0,.088,cyan,gold,.19);
      for(const z of sides)for(const s of sides){
        plate(g,trim,[[-3.145,.71*s],[-2.986,.738*s],[-2.727,.052*s],[-2.937,.174*s]],.025,.184*z,.004);
        rod(g,brass,[-2.68,s*.169,z*.117],[4.64,s*.169,z*.101],.007);
      }
      for(const z of sides)for(const s of sides)for(let i=0;i<14;i++){const x=-2.61+i*.499;wire(g,gold,.008,[[x,s*.057,z*.104],[x+.31,s*.057,z*.104],[x+.31,s*.136,z*.095],[x+.435,s*.136,z*.095]])}
    }
  }
  if(code==='39a')for(let i=0;i<3;i++){
    const g=part(model,['和道一文字','三代鬼彻','阎魔'][i],0,[.19,-.07,-.15][i],[.54,0,-.54][i]);g.rotation.z=[.032,.32,-.286][i];
    const h=[white,red,metal(0x792abd,.33)][i],shade=metal([0x415d71,0x273045,0x392358][i]),shine=metal(0xf4faff,.33,.23,[0x578bd9,0xcd452b,0x9a4fff][i]);
    const satin=metal([0xd5f4ff,0xeacace,0xe9d3ff][i],.41,.26,[0x5eaee6,0xf34c23,0x9926ee][i],.36);
    shaft(g,i===2?h:black,-5,-2.37,.147);shaft(g,gold,-5.08,-4.92,.172);shaft(g,gold,-2.52,-2.06,.19,.143,8);
    for(const x of [-5.04,-4.925,-2.55,-2.46,-2.23])hoop(g,brass,x,0,0,.174,.014,true);
    if(i!==2){
      for(const k of sides)strip(g,h,seq(320,t=>{
        const a=t*18*pi*k,r=.156+.006*k*Math.sin(2*a*k);
        return sides.map(s=>[-4.91+2.36*t+.077*s,r*Math.cos(a),r*Math.sin(a)]);
      }));
      if(i===1){shaft(g,gold,-3.85,-3.64,.177);hoop(g,brass,-3.745,0,0,.18,.013,true)}
    }else{
      around(g,16,r=>rod(r,shade,[-4.92,.146],[-2.5,.146],.006));
      for(const z of sides)for(const x of [-4.59,-3.94,-3.29,-2.69]){
        plate(g,gold,seq(29,t=>{const a=t*2*pi*29/30,r=.102-.029*Math.cos(a*5);return [x+r*Math.cos(a),r*Math.sin(a)]}),.054,.142*z,.005);
        ball(g,brass,x,0,.177*z,.033);
      }
    }
    const guard=part(g,['圆镡','十字镡','三叶镡'][i],-2.33,0,0);guard.rotation.y=pi/2;
    if(i===0){
      shaft(g,gold,-2.39,-2.27,.46,.46,40);
      for(const z of sides)for(const r of [.31,.422])hoop(guard,brass,0,0,z*.061,r,.017);
    }else if(i===1){
      plate(guard,gold,Array.from({length:4},(_,k)=>[[.11,.24],[.159,.462],[-.159,.462],[-.11,.24]].map(([x,y])=>[x*Math.cos(k*pi/2)-y*Math.sin(k*pi/2),x*Math.sin(k*pi/2)+y*Math.cos(k*pi/2)])).flat(),.108);
      for(const z of sides)hoop(guard,brass,0,0,.061*z,.195,.022);
    }else{
      plate(guard,gold,seq(59,t=>{const a=t*pi*59/30,r=.399+.124*Math.cos(a*3);return [r*Math.cos(a),r*Math.sin(a)]}),.123);
      around(g,3,r=>{for(const z of sides)hoop(r,brass,-2.33+z*.07,0,-.311,.128,.019,true)});
    }
    // Separate back, polished bevel and kissaki. The temper line varies across all three blades.
    for(const z of sides){
      const rows=seq(196,t=>{
        const x=-2.18+7.34*t,y=[.39,.52,.29][i]*t*t+.12*t**16,w=.173*(1-.16*t),tip=Math.max(0,(t-.91)/.09);
        const wave=2*pi*t*(i===1?11:7),hamon=i===0?-.12:i===1?-.06+.23*Math.tanh(5*Math.sin(wave)):.27*Math.sin(wave+.88*Math.sin(wave));
        const point=(u,d)=>[x,y+w*(u+(1-u)*tip**2),z*d*(1-.995*tip)];
        return [point(1,.041),point(.81,.072),point(hamon,.058),point(-.86,.017),point(-1,0)];
      });
      [silver,shade,satin,shine].forEach((m,k)=>{
        const band=rows.map(row=>[row[k],row[k+1]]);
        strip(g,m,band.slice(0,180));strip(g,k===1?silver:shine,band.slice(179));
      });
      if(z===1)strip(g,iron,rows.map(([[x,y,h]])=>[[x,y,h],[x,y,-h]]));
    }
  }
  // Stroke lettering keeps the classic-script model independent of canvas and fonts.
  function serial(g,x,y,z,digit){
    const paths=['210345678','012 147','6301258 345','63012543 48','210345678','036 258 345','012 147 678','6301254','27','012587630',digit===1?'147':'012543678'];
    const vertices=[];
    for(const s of sides)paths.forEach((glyph,i)=>{
      for(const path of glyph.split(' '))for(let k=1;k<path.length;k++){
        const a=+path[k-1],b=+path[k],dx=b%3-a%3,dy=Math.floor(a/3)-Math.floor(b/3),l=Math.hypot(dx,dy);
        for(const v of [a,b])vertices.push(sides.map(q=>[x+s*((i-5)*.103+(v%3-1)*.026-q*dy*.009/l),y+(1-Math.floor(v/3))*.043+q*dx*.009/l,z*s]));
      }
    });
    const geo=new T.BufferGeometry(),index=[];
    for(let k=0;k<vertices.length*2;k+=4)index.push(k,k+1,k+2,k+2,k+1,k+3);
    geo.setAttribute('position',new T.Float32BufferAttribute(vertices.flat(2),3));geo.setIndex(index);geo.computeVertexNormals();mesh(g,black,geo);
  }
  if(code==='14a'){
    const g=part(model,'贯星 · 星舰'),alloy=metal(0xb3c5eb,.52),fire=metal(0xffb347,.36,.21,0xff5d0c,1.5);
    const titanium=metal(0xcbd3df,.66,.23);
    shaft(g,titanium,-4.8,-1.61,.368, .368,48);serial(g,-3.18,0,.372,1);
    for(const x of [-4.72,-4.55,-2.05,-1.93])hoop(g,iron,x,0,0,.365,.009,true);
    around(g,14,r=>rod(r,gold,[-5.53,.751],[-4.97,.357],.013));
    for(const z of sides){
      for(const s of sides){
        plate(g,dark,[[-1.56,.28*s],[-1.13,.556*s],[-.73,.52*s],[-.13,.7*s],[.64,.665*s],[1.62,.34*s],[.49,.54*s],[-.18,.54*s],[-.82,.342*s]],.085,.22*z);
        plate(g,red,[[-.86,.426*s],[-.28,.606*s],[.16,.62*s],[-.32,.546*s]],.021,.276*z,.004);
      }
      for(let j=0;j<16;j++){const a=j*pi/8;box(g,gold,-.862+.269*Math.cos(a),.269*Math.sin(a),.536*z,.071,.016,.026,a)}
    }
    for(const x of [-4.95,-4.84,-1.79,-1.39])shaft(g,gold,x,x+.085,.45,.45,12);
    around(g,8,r=>{rod(r,gold,[-4.95,.44],[-4.56,.368],.042);rod(r,gold,[-1.86,.41],[-1.14,.463],.041)});
    shaft(g,red,-5.52,-4.93,.75,.341,14);shaft(g,fire,-5.58,-5,.475,.306,14);shaft(g,dark,-1.53,.23,.371,.294);
    blade(g,alloy,edge,[[-.68,0,.281,.22],[.5,0,.463,.187],[2.72,0,.316,.101],[5.51,0,.001,.001]]);
    for(const s of sides){plate(g,iron,[[-4.8,s*.29],[-4.98,s*.65],[-4.61,s*.65],[-3.87,s*.357]],.119);
      for(const z of sides){wire(g,alloy,.067,[[-1.17,0,z*.38],[-.58,s*.541,z*.22],[.49,s*.516,z*.19],[1.79,0,z*.166]]);wire(g,gold,.027,[[-1.52,s*.29,z*.31],[-.64,s*.61,z*.209],[.53,s*.534,z*.22]])}}
    for(const z of sides){rod(g,gold,[-2.18,0,z*.392],[-.82,0,z*.404],.001,.128);rod(g,gold,[-.89,0,z*.405],[5.5,0,0],.145,.003);rod(g,fire,[-.88,0,z*.531],[5.5,0,0],.048,.004);hoop(g,gold,-.862,0,z*.421,.302,.036)}stone(g,-.862,0,.21,ruby,gold,.523)
  }
  if(['14b','23a','28a'].includes(code)){
    const nova=code==='14b', classic=code==='23a',g=part(model,classic?'第二件神兵':nova?'碎星':'合金脉冲'),copper=metal(0xe05625,.48),walnut=metal(0x81371f,.15,.43),sand=metal(0xdcb783,.39);
    function panel(m,pts,z){for(const s of sides)plate(g,m,pts,.026,s*z,.005)}
    function bolt(x,y,m=iron,z=.331){rod(g,m,[x,y,-z],[x,y,z],.057,.057,8);rod(g,dark,[x,y,-z-.012],[x,y,z+.012],.026,.026,6)}
    function grip(x,y,w,h,ang,m){const p=part(g,'握把',x,y,0);p.rotation.z=ang;box(p,m,0,-h/2,0,w,h,.42);box(p,iron,0,-h,0,w+.077,.121,.48);for(let i=0;i<8;i++)box(p,black,0,-h*(.21+i*.09),0,w*.91,.038,.446);return p}
    const x=classic?-1.36:nova?-1.76:-2.86;
    grip(x,-.35,.56,1.31,-.327,classic?walnut:dark);wire(g,dark,.064,[[x,-.67],[x+.62,-.76],[x+.88,-.71],[x+1.1,-.349]]);wire(g,classic?brass:copper,.04,[[x+.51,-.29],[x+.4,-.5],[x+.5,-.666]]);
    if(classic){
      const blued=metal(0x363947,.72,.23),grain=metal(0xbb7041,.12,.38);
      panel(blued,[[-1.97,.316],[-1.68,.426],[.97,.426],[1.47,.26],[1.6,-.277],[-1.97,-.277]],.31);
      for(const s of sides){
        for(const y of [.28,-.25])box(g,gold,-.22,y,.335*s,3.4,.016,.016);
        for(const y of [.054,.522])for(let j=0;j<3;j++)wire(g,grain,.009,seq(16,t=>[1.72+t*1.56,y+.056*(j-1)+.013*Math.sin(9*t+j),s*(.293-.05*t)]));
      }
      for(const x of [1.69,3.27])for(const y of [.024,.519])rod(g,blued,[x,y],[x+.076,y],x<2?.303:.252);
      for(const x of [3.53,4.68,5.02])rod(g,blued,[x,.24],[x+.111,.24],.155);
      hoop(g,blued,4.69,.841,0,.132,.037,true);
      for(let j=0;j<4;j++)box(g,walnut,1.91+j*.351,.26,0,.082,.21,.492,-.21);
      plate(g,walnut,[[-5.1,.36],[-3.38,.36],[-2.81,.15],[-1.91,.24],[-1.91,-.21],[-2.74,-.27],[-4.96,-1.07]],.51,0,.064);
      box(g,dark,-5.13,-.334,0,.141,1.506,.66,-.106);box(g,gold,-5.021,-.325,0,.027,1.466,.663,-.106);
      box(g,dark,-.19,.054,0,3.68,.909,.6);rod(g,iron,[-2,.489],[1.63,.489],.275);box(g,iron,1.378,.478,0,.71,.71,.621);box(g,black,1.46,.89,0,.39,.14,.18);
      rod(g,iron,[1.66,.24],[5.12,.24],.122);box(g,iron,4.78,.482,0,.145,.666,.182,.277);
      for(const y of [.024,.519])rod(g,walnut,[1.66,y],[3.36,y],.291,.234,10);
      for(let j=0;j<4;j++)box(g,black,1.9+j*.328,.273,0,.19,.122,.397);
      for(let j=0;j<4;j++)rod(g,iron,[3.21+j*.098,.25],[3.3+j*.098,.25],.166-j*.013);
      const curve=t=>[.442+t*t*.47,-.331-t*1.87];
      plate(g,dark,[...seq(20,t=>[curve(t)[0]-.41,curve(t)[1]]),...seq(20,t=>[curve(1-t)[0]+.41,curve(1-t)[1]])],.442);
      for(const s of sides){for(let k=-3;k<=3;k++)wire(g,k%3?iron:brass,.021,seq(15,t=>[curve(t)[0]+k*.106,curve(t)[1],s*.236]));
        for(const y of [-.32,.357])box(g,gold,-.19,y,s*.309,3.623,.022,.02);
        for(const [cx,cy,z] of [[-3.99,-.19,.329],[-1.163,.026,.322],[1.082,.026,.322]]){
          hoop(g,gold,cx,cy,z*s,.14,.015);for(const q of sides)wire(g,gold,.016,seq(22,t=>[cx+q*(.323+.15*(1-t)*Math.cos(t*9)),cy+.129*(1-t)*Math.sin(t*9),z*s]));
          for(let j=0;j<4;j++)box(g,gold,cx,cy,z*s,.212,.018,.025,j*pi/4)
        }
        for(let j=0;j<5;j++)wire(g,brass,.009,[[-4.942,.137-j*.197,s*.321],[-4.41,.258-j*.223,s*.321],[-3.81,.252-j*.174,s*.321],[-3.32,.208-j*.135,s*.321]]);
      }
      for(const u of [-1.86,-.41,.543,1.473])bolt(u,.218,silver);rod(g,iron,[.74,.414,.12],[.89,.416,.771],.06,.093);ball(g,silver,.89,.416,.778,.115)
    }else{
      const main=nova?white:sand, accent=nova?cyan:copper;
      if(nova){
        plate(g,dark,[[-5.21,.36],[-2.52,.347],[-2.52,-.206],[-4.92,-.927],[-5.21,-.941]],.422);
        panel(white,[[-5.16,.312],[-2.68,.312],[-2.97,.046],[-4.736,.046],[-5.043,-.55]],.241);
        for(const s of sides)wire(g,cyan,.019,[[-4.739,-.596,s*.248],[-4.131,-.484,s*.248],[-3.542,-.222,s*.248]]);
        box(g,copper,-5.042,-.696,0,.108,.214,.511);box(g,iron,-2.376,.55,0,1.14,.414,.266,-.27);
      }else{
        plate(g,dark,[[-4.754,.611],[-3.06,.51],[-3.21,-.364],[-3.942,-1.051],[-4.859,-.439]],.523);grip(-3.74,-.349,.57,1.162,-.384,iron);
        wire(g,black,.086,[[-3.854,-.996],[-3.423,-1.496],[-3.141,-1.592],[-2.979,-1.426]])
      }
      const left=nova?-2.986:-4.742,right=nova?1.552:.54;
      plate(g,dark,[[left,.521],[right,.52],[right+.335,-.23],[right-.027,-.49],[left,-.47]],.601);
      panel(main,[[left,.532],[right,.532],[right,.115],[right-.431,.014],[-.635,.014],[-1,-.163],[left,-.163]],.325);
      for(let j=0;j<5;j++)box(g,j===0?copper:iron,right-.169-j*.093,-.199,0,.043,.161,.657,-.413);
      for(const u of [left+.136,left+.899,right-.196])bolt(u,.237,iron,.365);
      const mag=grip(nova?-.46:-1.101,-.41,.766,1.15,nova?.293:-.384,iron);box(mag,main,.286,-.561,0,.109,1.041,.471);
      for(let j=0;j<7;j++)box(mag,nova?cyan:gold,.178,-.346-j*.091,0,.059,.057,.483);
      const scope=part(g,'瞄镜',nova?-.425:-2.43,.931,0);box(scope,dark,0,-.267,0,nova?1.844:1.124,.209,.336);
      if(nova){
        const shell=metal(0xdce3f5,.59,.24);
        panel(shell,[[-2.96,.47],[-2.61,.6],[1.36,.6],[1.54,.48],[1.54,.084],[.33,.055],[-.33,-.004],[-1.55,.037],[-2.96,.012]],.35);
        serial(g,-.628,.307,.374,2);
        for(const u of [-.56,.56]){
          shaft(scope,silver,u-.085,u+.085,.214);
          box(scope,iron,u,-.21,0,.27,.213,.45);
        }
        shaft(scope,dark,-1.39,-1.21,.254,.254,20);
        for(const s of sides){
          box(g,dark,-4.13,.183,.272*s,1.06,.142,.039);
          for(let j=0;j<4;j++)box(g,iron,-3.44+j*.122,.17,.27*s,.057,.179,.04,-.37);
          for(let j=0;j<18;j++){
            const a=pi*j/9;box(g,j%3?cyan:copper,.463+.222*Math.cos(a),-.15+.222*Math.sin(a),s*.389,.068,.044,.046,a);
          }
          for(let j=0;j<3;j++)box(mag,cyan,-.187+.139*j,-.63,.241*s,.063,.762,.019);
          for(let j=0;j<5;j++)box(g,cyan,.93+.101*j,-.2,.338*s,.033,.128,.027,-.34);
        }
        plate(g,iron,[[-3.17,.343],[-3.09,.845],[-2.81,.87],[-2.17,.53]],.315);
        shaft(scope,iron,-1.424,1.431,.186);for(const s of sides){shaft(scope,dark,.81*s,1.154*s,.184,.293);shaft(scope,iron,1.15*s,1.485*s,.293);shaft(scope,cyan,1.489*s,1.498*s,.22);for(const u of [.61,1.151,1.372,1.464])hoop(scope,silver,u*s,0,0,u<1?.194:.291,.021,true)}
        stone(scope,0,0,.109,cyan,iron,.211);stone(g,.463,-.15,.211,cyan,silver,.342);
        panel(white,[[-1.449,.096],[-.511,.096],[-.21,-.164],[-.441,-.372],[-1.046,-.372]],.361);
        box(g,copper,-1.052,-.162,0,.151,.475,.769,.671);shaft(g,dark,1.441,5.39,.181);shaft(g,cyan,1.529,5.36,.192);
        around(g,6,r=>{rod(r,iron,[1.48,.242],[5.407,.242],.046);for(let j=0;j<3;j++){const u=3.104+j*.822;box(r,iron,u,.448,0,.404,.202,.309);box(r,j===1?copper:white,u,.552,0,.365,.046,.312);box(r,cyan,u,.5,0,.119,.136,.329)}});
        for(const u of [1.774,2.409,2.936,3.155,3.949,4.813,5.276]){hoop(g,iron,u,0,0,.257,.074,true);hoop(g,cyan,u,0,0,.336,.018,true)}
      }else{
        const ceramic=metal(0xbba078,.39,.46),cool=metal(0xb5f5ff,.24,.2,0x71e6ff,.89);
        panel(black,[[-1.16,.495],[-.23,.495],[-.23,.061],[-1.16,.061]],.351);
        panel(ceramic,[[-.14,.51],[1.07,.51],[1.01,.07],[-.14,.07]],.367);
        panel(black,[[-.052,.443],[.953,.443],[.874,.128],[-.052,.128]],.39);
        for(const s of sides){
          box(g,copper,.447,.274,.411*s,.755,.179,.027);
          for(let j=0;j<2;j++)box(g,black,.477+j*.191,.278,.431*s,.116,.064,.021);
          for(let j=0;j<11;j++)box(g,iron,-1.055+j*.073,.253,.384*s,.034,.236,.041,-.177);
          for(let j=0;j<8;j++){
            const x=1.283+j*.433;
            box(g,brass,x,.252,.322*s,.244,.32,.023);
            box(g,black,x,.248,.341*s,.257,.119,.021);
            box(g,cool,x,.248,.36*s,.155,.031,.02);
          }
          box(g,iron,-2.04,-.475,.337*s,1.27,.066,.046);
          for(let j=0;j<5;j++)box(g,black,-4.31+j*.124,.298,.356*s,.052,.169,.04,-.41);
        }
        for(const x of [-4.51,-3.53,-1.29,-.176,1.06,4.77])bolt(x,.462,dark,.394);
        box(g,dark,0,.573,0,9.51,.124,.556);
        shaft(scope,iron,-.591,.597,.22,.246,8);shaft(scope,sand,-.515,.425,.26,.262,8);stone(scope,-.19,0,.125,dark,brass,.243);box(scope,copper,.174,.277,0,.139,.186,.162,.425);
        box(g,iron,2.848,.035,0,4.87,1.091,.564);box(g,dark,2.883,-.242,0,4.899,.588,.664);box(g,black,2.844,.282,0,4.832,.426,.592);
        for(let j=0;j<10;j++){const u=1.05+j*.433;box(g,iron,u,.272,0,.166,.536,.697);box(g,gold,u-.211,.216,0,.208,.045,.622);box(g,black,u-.064,-.217,0,.071,.254,.681,-.441)}
        for(let j=0;j<33;j++)box(g,dark,.479+j*.144,.609,0,.081,.083,.404);
        box(g,sand,5.102,.154,0,.373,.744,.721,.205);bolt(5.098,.271,dark,.399);shaft(g,dark,5.22,5.67,.32,.301,10);
        panel(copper,[[-4,-.16],[-3.594,.521],[-3.486,.521],[-3.824,-.143],[-3.034,-.143],[-2.714,.224],[-1.392,.224],[-1.433,.142],[-2.677,.142],[-3,-.26],[-4,-.26]],.347)
      }
    }
  }
  const bounds=new T.Box3().setFromObject(model);model.position.sub(bounds.getCenter(vec(0,0)));root.updateMatrixWorld(true);return root;
}
