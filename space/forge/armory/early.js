// All coordinates are in the unscaled 480-unit crop used by blades().
function early(T,code,texture,group,kit){
  if(!/^(0[1234579]|12|1[5-9]|2[012])a$/.test(code))return;
  const {loft,spike,ring,part,oval,wire,drum,h,mat,trim,grip,cord,gem,shine,steel,dark,gold,sections,surface,id,x,y,L}=kit;
  const {sin,cos,PI}=Math;
  const faces=[-1,1];
  // Loft appends directly to the parent. Offset the new relief only.
  function relief(rows,m,d,z=0){
    loft(rows,m,d);
    const mesh=group.children.at(-1);
    mesh.position.z=z;
    return mesh;
  }
  function line(points,z,r,m){return wire(points.map(([u,v])=>[u,v,z]),r,m)}
  function border(fraction,z,r,m){
    for(const s of faces)wire(sections.map(([u,v,w])=>[u,v+w*fraction,s*z*Math.min(1,w/8)]),r,m);
  }
  switch(id){
    case 1:{
      const ice=mat(0x99d9ff,.22,.19,.36);
      surface.roughness=.19;
      for(const s of faces){
        line([[82,-15],[102,2],[119,-8],[133,-10],[119,-17],[104,-29],[82,-15]],s*6,1.6,trim);
        relief([[89,-15,0],[104,-13,12],[124,-11,0]],ice,3,s*10);
        line([[180,-5],[235,1],[257,-1],[280,5],[335,10],[350,7],[395,16]],s*4.45,.45,ice);
      }
      ring(7,-22,0,9,2,ice);
      border(.79,3,.85,trim);
      break;
    }
    case 2:{
      const flax=mat(0x9a632a,.09,.81,.14),fin=mat(0xc47724,.54,.41,.18);
      relief([[238,31,0],[261,38,11],[305,34,7],[371,24,0]],fin,3);
      relief([[293,-37,0],[328,-47,14],[365,-28,0]],fin,3);
      relief([[190,-57,1],[216,-75,11],[244,-81,0]],fin,3);
      for(const s of faces){
        oval(133,-12,s*25,11,11,3,mat(0xffeabd,.24,.27,.14));
        oval(132,-11,s*28,6.8,6.8,2,dark);
        oval(130,-8,s*30,1.7,1.7,.6,steel);
        relief([[181,-28,1],[211,-42,10],[240,-44,6],[263,-38,0]],fin,3,s*23);
        for(let i=0;i<5;i++)line([[182,-29],[213,-34-4*i],[259-6*i,-38-3*i]],s*26,.65,gold);
        for(let j=0;j<7;j++)line([[242+j*14,28-j],[257+j*14,43-j*2],[268+j*14,48-j*3]],s*2,.9,trim);
      }
      for(let j=0;j<4;j++){
        const loop=ring(400+3*j,9,0,11,1.95,flax);
        loop.rotation.y=PI/2;loop.scale.y=1.52;
      }
      wire([[406,20,0],[405,30,1],[401,51,0],[399,90,0]],1.9,flax);
      for(const s of faces)wire([[403,-3,s*6],[402,-13,s*3],[406,-37,s*2]],.95,flax);
      const wood=mat(0xb87e42,.06,.72,.14);
      const plaque=part(new T.BoxGeometry(50,29,4),wood,408,-46,0);
      plaque.name='tag';plaque.rotation.z=.207;
      // Sample the lettering and crossed-out price from the original tail crop.
      const panel=new T.PlaneGeometry(48,27);
      const uv=panel.attributes.uv;
      for(let i=0;i<4;i++){
        const p=panel.attributes.position,u=p.getX(i),v=p.getY(i);
        uv.setXY(i,(408+u*cos(.207)-v*sin(.207))/480,.5+(-46+u*sin(.207)+v*cos(.207))/183);
      }
      part(panel,surface,0,0,2.05,plaque);
      for(const s of faces)ring(0,9,s*2.2,2.4,.7,trim,plaque);
      break;
    }
    case 3:{
      const enamel=mat(0xb51120,.43,.23,.2);
      for(const s of faces){
        relief([[130,1,6],[220,8,7],[445,30,6],[470,33,0]],enamel,1.2,s*4.1);
        for(let i=0;i<22;i++){
          const u=153+i*14,v=3+i*1.25;
          ring(u,v,s*5.5,5.2,1.1,gold).rotation.z=PI/4;
          relief([[u-4,v,0],[u,v,4.5],[u+4,v,0]],trim,1.3,s*5.7);
        }
        relief([[96,43*s,0],[118,29*s,8],[133,21*s,1]],enamel,5);
        border(s*.47,3.8,.95,gold);
      }
      ring(15,-9,0,14,3,trim);
      break;
    }
    case 4:{
      const pearl=mat(0xffedfa,.15,.32,.36),rose=mat(0xff54b5,.47,.21,.41);
      for(const s of faces){
        line([[346,23],[357,68],[381,33],[411,41],[401,10],[383,7]],s*6,2.8,rose);
        for(const [u,v] of [[227,-23],[267,-10],[314,5],[352,18]]){
          oval(u,v,s*4.7,10,7,1.8,pearl).rotation.z=.33;
          for(const j of faces){
            spike([u+j*6,v+4+j*2,s*5],[u+j*7-2,v+11+j*2,s*5],3.2,pearl);
            oval(u+j*4,v+j*1.4,s*6.45,1.2,1.6,.5,dark);
          }
          oval(u,v-2,s*6.45,1.2,.85,.5,rose);
        }
        line([[134,-55],[164,-47],[213,-36]],s*4.2,1.3,shine);
      }
      border(-.81,3,1.1,rose);
      break;
    }
    case 5:{
      const jade=mat(0x79b69c,.09,.23,.22),honey=mat(0xf6ce8e,.18,.38,.22);
      surface.metalness=.12;surface.roughness=.26;
      relief([[355,13,15],[398,20,17],[453,29,17],[471,32,14],[478,33,6]],jade,15);
      for(const s of faces){
        wire([[352,-1,s*2],[374,11,s*13],[411,24,s*15],[450,36,s*14],[468,43,s*10]],1.4,honey);
        line([[49,-25],[99,-35],[135,-24],[169,-26],[202,-17],[264,-6],[306,1],[350,8]],s*4,.9,honey);
      }
      border(-.78,3.2,1.7,honey);
      break;
    }
    case 7:{
      const mist=mat(0xbefcff,.11,.28,.68);
      surface.transparent=true;surface.opacity=.46;surface.depthWrite=false;
      for(const s of faces){
        wire([[55,-9,0],[97,-6,s*9],[119,-5,s*10],[212,6,s*4],[355,18,s*4],[460,29,s*2]],.68,mist);
        wire([[101,-4,0],[106,-4+s*15,0],[126,-3+s*30,0],[164,s*40,0]],1.3,mist);
        border(s*.94,1.3,.94,mist);
      }
      ring(13,-12,0,11,1.8,mist);
      for(let j=0;j<44;j++){
        const u=126+7.4*j;
        oval(u,-2+.09*(u-126)+(j%2?1:-1)*(12+2*sin(j*13)),3*cos(j),1.4,.9,.95,mist);
      }
      break;
    }
    case 9:{
      const bamboo=mat(0x87eaa3,.23,.22,.45),bronze=mat(0x9a732e,.81,.31,.16);
      for(const s of faces){
        relief([[79,-5+s*47,0],[96,-5+s*27,8],[115,-5+s*20,6],[128,-5+s*13,0]],bronze,6);
        line([[110,-5],[185,0],[290,7],[430,17]],s*4.7,1.3,bamboo);
        for(let i=0;i<9;i++){
          const u=157+i*35,v=-2+i*2.5;
          wire([[u-1,v-8,s*3],[u,v,s*5],[u-1,v+8,s*3]],.8,gold);
        }
        line([[145,-2],[172,12],[186,10],[201,16],[217,12],[241,14],[269,19],[302,20],[323,26],[339,22],[357,25]],s*6,.53,bamboo);
      }
      break;
    }
    case 12:{
      const lilac=mat(0xcda4ff,.15,.32,1.05),obsidian=mat(0x251e3b,.61,.2,.1);
      for(const s of faces){
        for(let i=0;i<8;i++){
          const u=63+i*35,v=-33+i*3;
          wire([[u-12,v+19,s*2],[u-5,v+12,s*5],[u-7,v+5,s*6],[u+5,v-3,s*6],[u+4,v-11,s*5],[u+18,v-18,s*3]],.95,lilac);
          line([[u-7,v+5],[u+3,v+7],[u+10,v+4],[u+21,v+5]],s*6.1,.52,gem);
          if(i%2===0)relief([[u-7,v+18*s,0],[u,v+25*s,6],[u+17,v+39*s,0]],obsidian,4,s*4);
        }
        relief([[335,-9,0],[353,-6,17],[368,-4,14]],trim,6,s*6);
        ring(355,-6,s*12,8,1.35,gem);
        oval(355,-6,s*12,4,5,2,lilac);
      }
      break;
    }
    case 15:{
      const leather=mat(0x171a20,.13,.68,.09),inlay=mat(0x54311b,.68,.34,.12);
      const cy=u=>-72+(u-43)*.069;
      const sheath=relief([[43,cy(43),15],[71,cy(71),15],[199,cy(199),13],[399,cy(399),11],[428,cy(428),10]],leather,9);
      sheath.name='scabbard';
      for(const [u,w,b] of [[56,13,16],[121,5,15],[204,5,14],[418,11,12]]){
        relief([[u-w,cy(u-w),b],[u+w,cy(u+w),b]],inlay,10);
        for(const s of faces){
          const end=u+s*w;
          relief([[end-1,cy(end)-.07,b+1],[end+1,cy(end)+.07,b+1]],gold,11);
          for(const j of faces){
            line([[u,cy(u)],[u+j*w*.4,cy(u)+6],[u+j*w*.72,cy(u)+5],[u+j*w*.56,cy(u)+3]],s*10,.82,gold);
            line([[u,cy(u)-3],[u+j*w*.6,cy(u)-7],[u+j*w*.7,cy(u)-4],[u+j*w*.47,cy(u)-4]],s*10,.8,gold);
          }
          if(u===56){
            line([[46,-60],[50,-71],[56,-78],[62,-71],[66,-60]],s*11,1,gold);
            for(const j of faces)oval(56+j*3,-70,s*11,2.5,1,.8,gold).rotation.z=j*.3;
          }
        }
      }
      for(const s of faces){
        line([[43,-83],[43,-72],[43,-61]],s*5,.85,trim);
        line([[126,1],[262,9],[451,21],[470,22]],s*2.8,.83,gold);
      }
      drum(12,19,11.4,inlay);drum(L-11,15,11.5,inlay);
      for(const u of [3,21,L-19,L-3])drum(u,1.8,12,gold);
      const fire=mat(0xff9356,.15,.48,.83);
      wire([[121,4,0],[120,13,0]],1.6,gold);
      oval(120,17,0,5,6,4,fire);
      break;
    }
    case 16:{
      const cobalt=mat(0x285bfe,.46,.24,.62),core=mat(0xed65ff,.15,.26,1.1);
      for(const s of faces){
        for(let i=0;i<30;i++){
          const u=141+11*i,v=-3+.09*(u-141)+s*(21+3*sin(i*7)),b=2+2*cos(i*13)**2;
          part(new T.BoxGeometry(8,b*2,4),i%3?cobalt:gem,u,v,4*sin(i*9)).rotation.z=.09;
        }
        line([[3,-13],[64,-8],[193,2],[318,16],[448,27],[479,30]],s*6,1.3,core);
        relief([[50,-8+s*27,0],[62,-8+s*34,7],[79,-8+s*29,3],[85,-8+s*21,0]],cobalt,9);
      }
      break;
    }
    case 17:{
      const spectrum=[0xff4545,0xff9c35,0xffec67,0x63ff8f,0x46eaff,0x7c9aff,0xed72ff].map(c=>mat(c,.18,.26,.78));
      for(let i=0;i<7;i++){
        const u=145+i*45,v=-33+i*2+i*i*.48;
        for(const s of faces){
          line([[u,v],[u+22,v+s*2+2],[u+46,v+2+i]],s*4.8,1.55,spectrum[i]);
          const arc=[];
          for(let k=0;k<=18;k++){
            const t=(i+k/18)*2*PI/7;
            arc.push([233+96*cos(t),-9+94*sin(t),s*9+13*sin(2*t)]);
          }
          wire(arc,s===1?.88:.42,spectrum[i]);
        }
      }
      for(const s of faces){
        spike([454,3,0],[454+s*4,3+s*14,0],1.65,shine);
        spike([454,3,0],[454+s*23,3+s*4,0],1.45,spectrum[6]);
      }
      break;
    }
    case 18:{
      const midnight=mat(0x12263b,.77,.19,.12),arc=mat(0xc0ecff,.15,.2,1.15);
      for(const s of faces){
        relief([[148,-47+s*64,0],[174,-47+s*49,11],[198,-47+s*27,17],[218,-47+s*15,7],[237,-47,0]],midnight,10);
        for(const j of faces)wire([[152,-47+s*62,j*3],[186,-47+s*37,j*10],[193,-47+s*14,j*13],[226,-47,j*5]],1.4,steel);
        wire([[184,-47,16*s],[175,-10,8*s],[162,2,8*s],[163,13,5*s],[139,39,4*s],[132,65,2*s]],.92,arc);
        line([[219,-42],[254,-36],[273,-18],[294,-35],[323,-23],[335,-35],[360,-27],[393,-41],[409,-24],[433,-19]],s*5,.76,arc);
      }
      ring(84,-61,0,11,2.5,gold);
      break;
    }
    case 19:{
      const satin=mat(0x445ed0,.32,.38,.21),rim=mat(0x9feaff,.3,.22,.72);
      relief([[4,-17,1],[19,-36,10],[76,-42,8],[117,-17,5],[149,-22,4],[195,-31,0]],satin,3);
      for(const s of faces){
        ring(156,23,s*16,20,1.6,gold);
        for(let i=0;i<8;i++){
          const t=i*PI/4;
          spike([156+12*cos(t),23+12*sin(t),s*17],[156+29*cos(t),23+29*sin(t),s*15],3.2,i%2?trim:steel);
        }
        line([[174,25],[222,26],[259,34],[288,32],[341,40],[411,43],[466,55]],s*4.7,.95,rim);
        spike([469,56,0],[469,56+s*9,0],1.3,gold);
      }
      break;
    }
    case 20:{
      const copper=mat(0xda8848,.78,.3,.17),foam=mat(0xe8f9ee,.58,.32,.24);
      relief([[0,-33,0],[25,-13,4],[46,-12,3],[80,-22,3],[103,-23,0]],mat(0xa1121d,.11,.64,.16),2);
      for(const s of faces){
        relief([[157,-17-s*20,0],[174,-17-s*13,6],[189,-17+s*7,6],[207,-17+s*19,0]],trim,5);
        const wave=[];
        for(let i=0;i<sections.length-1;i++){
          const [u,v,w]=sections[i],[U,V,W]=sections[i+1];
          for(let j=0;j<9;j++){
            const f=j/9,b=w+(W-w)*f;
            wave.push([u+(U-u)*f,v+(V-v)*f-b*(.48+.12*sin(i*9+j*2)),s*3.95*Math.min(1,b/8)]);
          }
        }
        wire(wave,.94,foam);
      }
      border(.87,2.5,1.3,copper);
      break;
    }
    case 21:{
      const silk=mat(0xf7e8da,.03,.92,.08),shadow=mat(0xcebbb4,.04,.88,.1);
      for(const s of faces){
        for(let i=0;i<7;i++){
          const u=85+i*5,v=-8+s*(24+6*sin(i*4));
          oval(u,v,8*cos(i),10,19,10,i%3?silk:shadow).rotation.z=s*.37;
          spike([u,v,8*cos(i)],[u-9,-8+s*(45+13*sin(i*8)),11*cos(i)],7,silk);
        }
        line([[118,-7],[190,-2],[282,7],[350,17],[388,27],[431,43],[461,59],[480,71]],s*7,.84,steel);
      }
      surface.metalness=.84;surface.roughness=.22;
      border(-.68,5.3,2.35,steel);
      break;
    }
    case 22:{
      const violet=mat(0x66388e,.53,.25,.26),aqua=mat(0x8cffff,.24,.16,.8);
      for(const s of faces){
        relief([[106,5+s*47,0],[139,5+s*59,11],[156,5+s*53,14],[183,5+s*35,6],[220,7+s*30,0]],violet,7);
        relief([[53,s*55,0],[78,s*37,7],[94,s*18,3]],aqua,5);
        for(const j of faces)line([[101,4+s*47],[135,4+s*67],[158,5+s*63],[187,5+s*40],[232,7+s*32]],j*6,1.35,trim);
        ring(154,3,s*19,14,1.6,aqua).scale.x=1.85;
        oval(154,3,s*20,19,9,2.3,aqua);
        oval(154,3,s*22,6,7,1.6,violet);
        oval(154,3,s*24,1.8,6,1,dark);
        border(s*.91,4.3,1.35,gem);
      }
      break;
    }
  }
}
