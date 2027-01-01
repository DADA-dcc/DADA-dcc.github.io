export const {sin,cos,atan2,hypot,abs,PI,exp}=Math, tau=PI*2
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)), mix=(a,b,f)=>a+(b-a)*f
export function smooth(a,b,x){let u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
export function rand(seed){return ()=> (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296}
export const places=[
 ['旧渔港',0,125],['松林电台',-87,6],['潮位尺',108,4],['白岬灯塔',0,-110],['东礁洞',153,4],
 ['北屿',0,-202],['观测站',67,-88],['野营地',-66,88],['南滩',-34,143],['淡水池',-23,4],['鸥鸣崖',-64,-91],['断桅湾',65,99],['听风林',-101,-21],['旧桥头',-8,-165]]
export const roads=[
 [[0,167],[0,124],[-32,97],[-66,88],[-73,47],[-87,6],[-80,-41],[-64,-91],[0,-101]],
 [[0,124],[35,107],[65,99],[78,51],[108,4],[96,-46],[67,-88],[0,-101]],
 [[-87,6],[-44,25],[0,17],[50,6],[108,4]],
 [[0,124],[12,77],[0,17],[5,-31],[-7,-72],[0,-101],[0,-110],[0,-150],[0,-202]],
 [[-87,6],[-101,-21],[-80,-41]],[[0,-165],[-8,-165]],[[153,4],[154,11]],[[0,124],[12,124]],[[0,148],[-34,143]],[[108,4],[153,4]]]
const lines=roads.flatMap(r=>r.slice(1).map(([x,z],i)=>{let [a,b]=r[i],u=x-a,v=z-b;return [a,b,u,v,1/(u*u+v*v)]}))
export function trail(x,z){
 let m=1e7
 for(let i=0;i<lines.length;i++){let l=lines[i],u=x-l[0],v=z-l[1],t=clamp((u*l[2]+v*l[3])*l[4]);u-=l[2]*t;v-=l[3]*t;m=Math.min(m,u*u+v*v)}
 return Math.sqrt(m)
}
export const homes=[[12,124,3],[-87,6,8],[67,-88,15]]
export const onDeck=(x,z)=>abs(x)<=2.25&&z>=147&&z<=199
export const gate=(x,z)=>x>118&&x<169&&abs(z-4)<12
export const water=t=>.92*cos(t*tau/260)
export const open=t=>water(t)<-.24
export const lowTime=t=>Math.floor(t/260)*260+130+(t%260>130?260:0)
export const bridge=(x,z)=>abs(x)<2.4&&z<-138&&z>-196
// Sample once for rendering, collision, wetness and chart contours.
export function terrain(x,z){
 const hill=(a,b,r,s)=>exp(-(((x-a)/r)**2+((z-b)/s)**2))
 let a=atan2(z/178,x/139)
 let edge=1+.062*cos(5*a+.4)+.04*sin(8*a)+.018*cos(15*a)-hypot(x/139,z/178)
 let h=2.9+20*hill(0,-108,73,59)+11*hill(-72,-89,36,36)+5*hill(-87,4,38,67)+8*hill(80,-68,35,55)
 h+=smooth(2,10,trail(x,z))*(1.15*sin(x*.14+z*.03)*cos(z*.11)+.35*sin(x*.42-z*.27))
 h=mix(-5,h,smooth(-.1,.21,edge))
 h=mix(h,3,smooth(40,14,hypot(x,z-125)))
 h=mix(h,23,smooth(28,11,hypot(x,z+110)))
 for(const [u,v,k] of homes) h=mix(h,k,smooth(24,9,hypot(x-u,z-v)))
 h=mix(h,1.94,smooth(17,5,hypot(x+23,z-4)))
 h=mix(h,2.3,smooth(19,8,hypot(x-108,z-4)))
 // Tidal sill with a high refuge at the end
 h=mix(h,mix(2.3,.08,smooth(111,120,x))+.04*sin(x*1.4)+1.65*smooth(139,148,x),smooth(106,113,x)*smooth(169,158,x)*smooth(12,3,abs(z-4)))
 h=Math.max(h,mix(-5,4,smooth(27,10,hypot(x,z+202))))
 h=mix(h,mix(23,4,smooth(122,153,-z)),smooth(9,3,abs(x))*smooth(118,128,-z)*smooth(161,153,-z))
 if(z>143) h=mix(h,mix(2.1,-4,smooth(149,173,z)),smooth(45,9,abs(x))*smooth(143,151,z))
 if(z< -157&&z> -173&&x<0)h=Math.max(h,mix(-5,4,smooth(5,2,abs(z+165))*smooth(-14,-9,x)))
 if(z>6&&z<19&&x>147&&x<161)h=Math.max(h,mix(-4,1.75,smooth(6,2,abs(x-154))*smooth(18,13,z)))
 if(x< -45&&z< -72)h=mix(h,22,smooth(24,6,hypot(x+64,z+91)))
 return h
}
export const N=481,H=240
export function grid(){let a=new Float32Array(N*N);for(let i=0;i<a.length;i++)a[i]=terrain(i%N-H,Math.floor(i/N)-H);return a}
export function sample(a,x,z){
 if(abs(x)>=H||abs(z)>=H)return -5
 let u=x+H,v=z+H,i=Math.floor(u)+N*Math.floor(v);u%=1;v%=1
 return u+v<=1?a[i]+u*(a[i+1]-a[i])+v*(a[i+N]-a[i]):a[i+N+1]+(1-u)*(a[i+N]-a[i+N+1])+(1-v)*(a[i+1]-a[i+N+1])
}
export function route(s){
 const f=s.flags
 return [
 [f.harbor?'旧渔港 · 纸带  3.7 m':!f.book?'旧渔港 · 进东边绿屋读航海簿':!f.fuse?'旧渔港 · 到西边红船取保险丝':'旧渔港 · 给港口仪表装保险丝',!f.book?'book':!f.fuse?'fuse':'harbor','harbor'],
 [f.pines?'松林 · 盐痕  4.1 m':!f.note?'松林 · 在木屋门外找黄雨衣':'松林 · 进屋校准收音机',f.note?'pines':'note','pines'],
 [f.shore?'东礁 · 回落  0.8 m':!f.ruler?'岩岸 · 检查潮位尺':!open(s.time)?'岩岸 · 在木凳等到低潮':'岩岸 · 向东穿过石阶，启动洞内副机',!f.ruler?'ruler':!open(s.time)?'wait':'shore','shore'],
 [f.complete?'灯火已亮 · 去北屿找最后的值班员':!f.power?'白岬 · 在塔门东侧恢复电源':!s.stair?'白岬 · 从南门登塔':'灯室 · 校准透镜',f.complete?'north':!f.power?'power':s.stair?'lens':'stair','complete']
 ]
}
export const count=s=>['harbor','pines','shore'].filter(k=>s.flags[k]).length
export const startState=()=>({version:2,x:0,z:162,yaw:0,pitch:-.04,flags:{},time:24,age:0,stair:0,visited:[],marks:[],log:[],track:0})
export function restore(o){
 let s=startState()
 if(!o)return s
 if(o.version===1&&Array.isArray(o.found)){
  for(let k of ['harbor','pines','shore'])if(o.found.includes(k))s.flags[k]=true
  if(count(s)==3&&o.complete)s.flags.complete=s.flags.power=true
  return s
 }
 if(o.version!==2||!o.flags||typeof o.flags!=='object'||![o.x,o.z,o.yaw,o.pitch,o.time,o.age,o.stair,o.track].every(Number.isFinite)||!['visited','marks','log'].every(k=>Array.isArray(o[k])))throw Error('存档格式异常')
 if(o.time<0||o.stair<0||o.stair>1||o.track<0||o.track>3||!o.marks.every(m=>Array.isArray(m)&&m.length===2&&m.every(Number.isFinite)))throw Error('存档越界')
 return {...s,...o}
}

const pages=[
 ['航海簿', '第七日。船灯短了两下，随后是整整一夜的白浪。'],
 ['刻度', '港里没有水手。新留下的脚印只有我的。'],
 ['漂流木', '年轮里嵌着一块玻璃，和塔上的颜色一样。'],
 ['松脂', '树皮上割了两道浅口，朝向无线电台。'],
 ['雨停', '有人把鞋并排晾在了树杈上。'],
 ['断弦', '营地的小提琴只剩琴盒，盒里有干火柴。'],
 ['风向', '东南风。把地图对折，两个红圈恰好重合。'],
 ['零时', '值班表上，最后一班被人用铅笔划去。'],
 ['礁石', '黑岩下面的贝壳仍在张合。'],
 ['裂隙', '涨潮时洞顶有一条倒流的河。'],
 ['铜铃', '灯塔的铃舌被布裹住，免得惊飞幼鸟。'],
 ['留白', '下一页留给第一个听见船笛的人。']]
const relics=[
 ['手记',pages],['相片',['第一根桩','海上葬礼','雨棚下','没有雪的冬天','台风眼','双人影','晒网日','起雾的北屿']],
 ['漂流瓶',['别等我，先把灯点上。','往北。我们在旧桥那头。','仓库有干粮，记得分给小孩。','这只瓶子第二次回到我手上了。','空船是我们故意留下的。','全员平安。等灯。']],
 ['贝壳',['日出扇贝','青螺','月光宝螺','小海笋','沙钱']],['电讯',['短波 01 · 十四人离港。','短波 02 · 有人带了备用电池。','短波 03 · 北屿等待接应。']]]
export const items=[
 ['book','翻开航海簿',12,122],['fuse','取出备用保险丝',-9,132],['harbor','修复记录器',0,125],
 ['note','检查黄色雨衣',-84,13],['pines','调谐电台',-87,4],['ruler','读取潮位尺',108,4],
 ['wait','坐下等到低潮',110,8],['shore','启动洞内副机',153,4],
 ['power','合上应急电闸',5,-105],['stair','进入螺旋梯',0,-104],['lens','校准透镜',0,-110],
 ['north','翻阅接驳名册',0,-202],['scope','使用观测镜',67,-90],
 ['camp','在篝火旁休息到清晨',-66,88],['plaque','拾起旧铜牌',150,7]
].map(([id,name,x,z])=>({id,name,x,z}))
const spots=[[-6,151],[21,121],[-37,96],[-72,48],[-92,14],[-61,86],[5,15],[58,-82],[97,-42],[146,3],[-9,-99],[6,-200],
 [5,135],[-21,104],[-83,1],[-77,-41],[70,-79],[-61,-91],[61,99],[-5,-146],
 [-3,178],[2,190],[-28,139],[103,11],[156,7],[6,-195],
 [-35,145],[-39,141],[-17,149],[94,45],[116,4],[-71,91],[63,-82],[4,-118]]
let seq=0
for(const [kind,group] of relics)group.forEach((v,i)=>{
 const [x,z]=spots[seq++]
 items.push({id:'find'+seq,name:kind+' '+(i+1),kind,x,z,text:Array.isArray(v)?v.join(' · '):v})
})
export const at=id=>items.find(i=>i.id===id)
export function task(s,id,value){
 let f=s.flags, done=count(s)===3
 if(f[id]&&!['wait','camp','scope','stair'].includes(id))return '已经收录进日志。'
 if(at(id).kind){f[id]=true;return at(id).text}
 if(id==='wait'){let low=lowTime(s.time);s.age+=low-s.time;s.time=low;return '低潮。沿白桩向东，尽头是副机。'}
 if(id==='camp'){let dt=((6-(17+s.age/180)%24+24)%24||24)*180;s.age+=dt;s.time+=dt;return '天亮了，营地只剩下一堆余烬。'}
 if(id==='harbor'&&!f.fuse)return '缺一枚保险丝。先看东边绿屋里的航海簿。'
 if(id==='fuse'&&!f.book)return '工具箱上了锁，钥匙夹在渔屋的航海簿里。'
 if(id==='pines'&&!f.note)return '频道贴纸不见了。看看屋外那件黄雨衣。'
 if(id==='pines'&&value!==873)return '只有杂音。雨衣内衬缝着 87.3 MHz。'
 if(id==='shore'&&!f.ruler)return '需要先在西边的刻度尺上校零。'
 if(id==='shore'&&!open(s.time))return '水压过高，等待低潮。'
 if(id==='power'&&!done)return '需要三处读数才能接通电源。'
 if(id==='stair'){if(!f.power)return '塔门右侧有应急电闸。';s.stair=.001;return '按住前进登塔，后退下楼。'}
 if(id==='lens'){if(!done||!f.power||s.stair<1)return '请先登塔。';if(value!==42)return '透镜尚未对齐。电闸标定方向为东北 042°。';f.complete=true}
 if(id==='north'&&!f.complete)return '桥灯尚未恢复。'
 f[id]=true
 return ({book:'钥匙压在纸页间。西边的红船有备件。',fuse:'保险丝完好。回港口仪表接通电源。',harbor:'纸带开始走动，最高水位 3.7 米。',note:'内衬里缝着一排数字。87.3 MHz。',pines:'「我们到了北屿……能看见塔吗？」盐痕高 4.1 米。',ruler:'当水位低于 −0.24 米，白桩间可以通行。旁边的木凳可以等待。',shore:'副机记录了 0.8 米的回落。快回西岸，涨潮时救生索会送你回来。',power:'电机已接通。透镜校准方位 042°。从塔南门上楼。',lens:'第一道光越过了海峡。',north:'名册最后写着「十五人到齐，包括最后上船的守塔员」。他们一直在等你的信号。',plaque:'黄铜铭牌背面刻着「北屿接驳，末班 19:40」。',scope:'转动望远镜，寻找北屿。'})[id]
}
