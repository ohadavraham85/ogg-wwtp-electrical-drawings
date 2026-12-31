/* OhadCad — 3D frames & fabrication, stage 1 (loaded by cad.html on demand, after vendor/three).
   A drawing of this kind keeps its model in state.f3 = {v:1, items:[...], nodes:{}} and is saved, versioned and
   undone like any other drawing (commit / restore in cad.html; F3.sync rebuilds the scene from state).
   Items:
     mem  — a profile member from a to b ([x,y,z] mm, Y up): prof (PROF key), roll (deg), anc ('c' centre / 'b' bottom /
            't' top / 'l' / 'r'); where two members meet end to end they are mitred (nodes[key].j 'm', default) or cut
            square ('s').
     ext  — a push / pull solid: a closed sketch (rect / circ / poly, plane coords u,v mm) on a plane {o,u,v,n},
            extruded d mm along n (negative = the other way); holes [] are sketches pushed through it.
     drill — a hole pushed into a member: p (centre on the face), n (into the part), r, d (depth) — drawn as a dark bore.
     ln   — an outline line a → b without a profile (item 184): drawn thin, not in the cut list / PDF; picking a profile for
            selected outlines turns them into members, a closed planar loop of them can carry a plate.
     dim  — a dimension between two points a, b.
   Geometry is THREE.ExtrudeGeometry with steps 1, so a mitre is exact: the end-cap vertices are moved onto the cut plane. */
(function(){
'use strict';
const T=()=>window.THREE;
const F3={shown:false,built:''};window.F3=F3;
const STEEL=7850;
/* ---------- profiles (mm): [label, kind, dims] ---------- */
const PROF={};
const P=(k,n,kind,d)=>{PROF[k]={n,kind,d};};
[[21.3,2],[26.9,2],[33.7,2.6],[42.4,2.6],[48.3,2.9],[60.3,2.9],[76.1,3.2],[88.9,3.2],[114.3,3.6]].forEach(([D,t])=>P(`chs${D}x${t}`,`צינור עגול Ø${D}×${t}`,'chs',{D,t}));
[[20,2],[25,2],[30,2],[40,2],[40,3],[50,3],[60,3],[80,4],[100,4]].forEach(([B,t])=>P(`shs${B}x${t}`,`פרופיל מרובע ${B}×${B}×${t}`,'rhs',{B,H:B,t}));
[[40,20,2],[50,25,2],[60,40,2],[60,40,3],[80,40,3],[100,50,3],[100,50,4],[120,60,4]].forEach(([H,B,t])=>P(`rhs${H}x${B}x${t}`,`פרופיל מלבני ${H}×${B}×${t}`,'rhs',{B,H,t}));
[[30,3],[40,4],[50,5],[60,6],[80,8]].forEach(([a,t])=>P(`l${a}x${t}`,`זווית ${a}×${a}×${t}`,'l',{a,b:a,t}));
[[80,45,6,8],[100,50,6,8.5],[120,55,7,9],[140,60,7,10]].forEach(([h,b,tw,tf])=>P(`upn${h}`,`UPN ${h}`,'u',{h,b,tw,tf}));
[[100,55,4.1,5.7,7],[120,64,4.4,6.3,7],[140,73,4.7,6.9,7],[160,82,5,7.4,9],[200,100,5.6,8.5,12]].forEach(([h,b,tw,tf,r])=>P(`ipe${h}`,`IPE ${h}`,'i',{h,b,tw,tf,r}));
[[96,100,5,8,100,12],[114,120,5,8,120,12],[133,140,5.5,8.5,140,12],[152,160,6,9,160,15]].forEach(([h,b,tw,tf,nm,r])=>P(`hea${nm}`,`HEA ${nm}`,'i',{h,b,tw,tf,r}));
[[20,3],[30,5],[40,5],[50,5],[60,8],[80,10],[100,10]].forEach(([b,t])=>P(`fl${b}x${t}`,`פלח ${b}×${t}`,'flat',{b,t}));
F3.PROF=PROF;
// a profile's section: outer ring + holes, centred on its box; w / h its box
// round a ring's corners: rad[i] = the radius at vertex i (0 = sharp), arcs of n steps
function fillet(ring,rad,n){const out=[];const L=ring.length;for(let i=0;i<L;i++){const P=ring[i],r=rad[i]||0;if(r<=0){out.push(P);continue;}const A=ring[(i+L-1)%L],B=ring[(i+1)%L];
 const ua=[A[0]-P[0],A[1]-P[1]],ub=[B[0]-P[0],B[1]-P[1]],la=Math.hypot(...ua),lb=Math.hypot(...ub);if(la<1e-6||lb<1e-6){out.push(P);continue;}const u=[ua[0]/la,ua[1]/la],v=[ub[0]/lb,ub[1]/lb],th=Math.acos(Math.max(-1,Math.min(1,u[0]*v[0]+u[1]*v[1])));
 if(th<1e-3||th>Math.PI-1e-3){out.push(P);continue;}let rr=r,t=rr/Math.tan(th/2);const tm=Math.min(la,lb)*.49;if(t>tm){t=tm;rr=t*Math.tan(th/2);}const bi=[u[0]+v[0],u[1]+v[1]],bl=Math.hypot(...bi),c=[P[0]+bi[0]/bl*rr/Math.sin(th/2),P[1]+bi[1]/bl*rr/Math.sin(th/2)];
 const T1=[P[0]+u[0]*t,P[1]+u[1]*t],T2=[P[0]+v[0]*t,P[1]+v[1]*t];let a1=Math.atan2(T1[1]-c[1],T1[0]-c[0]),a2=Math.atan2(T2[1]-c[1],T2[0]-c[0]),da=a2-a1;while(da>Math.PI)da-=2*Math.PI;while(da<-Math.PI)da+=2*Math.PI;
 for(let j=0;j<=n;j++){const a=a1+da*j/n;out.push([c[0]+rr*Math.cos(a),c[1]+rr*Math.sin(a)]);}}return out;}
function secOf(k){const S=secOf0(k),p=PROF[k]||PROF['shs40x2'],d=p.d;S.kp=S.o;if(p.kind==='rhs'){const ro=d.t<=6?2*d.t:d.t<=10?2.5*d.t:3*d.t;S.o=fillet(S.o,[ro,ro,ro,ro],6);S.h=S.h.map(h=>fillet(h,[ro-d.t,ro-d.t,ro-d.t,ro-d.t],4));}
 else if(p.kind==='l'){const r1=d.t+2;S.o=fillet(S.o,[0,0,r1/2,r1,r1/2,0],4);}else if(p.kind==='u'){S.o=fillet(S.o,[0,0,d.tf/2,d.tf,d.tf,d.tf/2,0,0],4);}
 else if(p.kind==='i'){const rr=d.r||d.tf;S.o=fillet(S.o,[0,0,0,rr,rr,0,0,0,0,rr,rr,0],4);}return S;}
function secOf0(k){const p=PROF[k]||PROF['shs40x2'],d=p.d,circ=(r,n=40)=>Array.from({length:n},(_,i)=>[r*Math.cos(i/n*Math.PI*2),r*Math.sin(i/n*Math.PI*2)]),rect=(w,h)=>[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];
 if(p.kind==='chs')return {o:circ(d.D/2),h:[circ(d.D/2-d.t).reverse()],w:d.D,ht:d.D};
 if(p.kind==='rhs')return {o:rect(d.B,d.H),h:[rect(d.B-2*d.t,d.H-2*d.t).reverse()],w:d.B,ht:d.H};
 if(p.kind==='flat')return {o:rect(d.b,d.t),h:[],w:d.b,ht:d.t};
 if(p.kind==='l'){const a=d.a,b=d.b,t=d.t;return {o:[[-b/2,-a/2],[b/2,-a/2],[b/2,-a/2+t],[-b/2+t,-a/2+t],[-b/2+t,a/2],[-b/2,a/2]],h:[],w:b,ht:a};}
 if(p.kind==='u'){const{h,b,tw,tf}=d;return {o:[[-b/2,-h/2],[b/2,-h/2],[b/2,-h/2+tf],[-b/2+tw,-h/2+tf],[-b/2+tw,h/2-tf],[b/2,h/2-tf],[b/2,h/2],[-b/2,h/2]],h:[],w:b,ht:h};}
 const{h,b,tw,tf}=d;return {o:[[-b/2,-h/2],[b/2,-h/2],[b/2,-h/2+tf],[tw/2,-h/2+tf],[tw/2,h/2-tf],[b/2,h/2-tf],[b/2,h/2],[-b/2,h/2],[-b/2,h/2-tf],[-tw/2,h/2-tf],[-tw/2,-h/2+tf],[-b/2,-h/2+tf]],h:[],w:b,ht:h};}
const ringA=r=>{let a=0;for(let i=0;i<r.length;i++){const[p,q]=[r[i],r[(i+1)%r.length]];a+=p[0]*q[1]-q[0]*p[1];}return Math.abs(a)/2;};
function secArea(k){const s=secOf(k);return ringA(s.o)-s.h.reduce((t,h)=>t+ringA(h),0);}   // mm²
F3.kgm=k=>secArea(k)*1e-6*STEEL;                                                             // kg / m
/* ---------- small vector helpers on [x,y,z] ---------- */
const V={sub:(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],add:(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],mul:(a,s)=>[a[0]*s,a[1]*s,a[2]*s],dot:(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],
 cross:(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],len:a=>Math.hypot(a[0],a[1],a[2])};V.norm=a=>{const l=V.len(a)||1;return V.mul(a,1/l);};
const r1=v=>Math.round(v*10)/10,key=p=>p.map(v=>Math.round(v)).join(',');
/* a member's local frame: ez along it, ey = "up" of the section (world up for level members), ex = ey × ez, turned by roll */
function memFrame(m){const ez=V.norm(V.sub(m.b,m.a)),ref=Math.abs(ez[1])>.99?[0,0,1]:[0,1,0];let ey=V.norm(V.sub(ref,V.mul(ez,V.dot(ref,ez))));let ex=V.cross(ey,ez);
 const r=(+m.roll||0)*Math.PI/180;if(r){const c=Math.cos(r),s=Math.sin(r),nx=V.add(V.mul(ex,c),V.mul(ey,s)),ny=V.add(V.mul(ey,c),V.mul(ex,-s));ex=nx;ey=ny;}return {ex,ey,ez};}
function ancOff(m){const s=secOf(m.prof);return {c:[0,0],b:[0,s.ht/2],t:[0,-s.ht/2],l:[s.w/2,0],r:[-s.w/2,0]}[m.anc||'c']||[0,0];}
/* where a member's end meets exactly one other member's end, a mitre (bisector plane) unless the node says square */
function endCut(m,end){const f3=state.f3,P0=end?m.b:m.a,k=key(P0);if(((f3.nodes||{})[k]||{}).j==='s')return null;
 const others=f3.items.filter(o=>o!==m&&o.k==='mem'&&(key(o.a)===k||key(o.b)===k));if(others.length!==1)return null;const o=others[0];
 const u=V.norm(end?V.sub(m.a,m.b):V.sub(m.b,m.a)),w=V.norm(key(o.a)===k?V.sub(o.b,o.a):V.sub(o.a,o.b));const d=V.sub(u,w);if(V.len(d)<1e-3)return null;
 return V.norm(d);}   // world normal of the cut plane through the end point
function memGeom(m){const TH=T(),s=secOf(m.prof),off=ancOff(m),L=V.len(V.sub(m.b,m.a));if(L<1)return null;
 const sh=new TH.Shape(s.o.map(([x,y])=>new TH.Vector2(x+off[0],y+off[1])));s.h.forEach(h=>sh.holes.push(new TH.Path(h.map(([x,y])=>new TH.Vector2(x+off[0],y+off[1])))));
 const g=new TH.ExtrudeGeometry(sh,{depth:L,bevelEnabled:false,steps:1,curveSegments:24}),F=memFrame(m),pos=g.attributes.position;
 const loc=n=>n?[V.dot(n,F.ex),V.dot(n,F.ey),V.dot(n,F.ez)]:null,c0=loc(endCut(m,0)),c1=loc(endCut(m,1));
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
  if(z<L/2&&c0&&Math.abs(c0[2])>.2)pos.setZ(i,-(c0[0]*x+c0[1]*y)/c0[2]);
  else if(z>=L/2&&c1&&Math.abs(c1[2])>.2)pos.setZ(i,L-(c1[0]*x+c1[1]*y)/c1[2]);}
 pos.needsUpdate=true;g.computeVertexNormals();
 const M=new TH.Matrix4().makeBasis(new TH.Vector3(...F.ex),new TH.Vector3(...F.ey),new TH.Vector3(...F.ez));M.setPosition(new TH.Vector3(...m.a));g.applyMatrix4(M);return g;}
// a sketch as a THREE.Shape in its plane's coords
function shapeOf(sk,TH){if(sk.t==='rect')return [[sk.x,sk.y],[sk.x+sk.w,sk.y],[sk.x+sk.w,sk.y+sk.h],[sk.x,sk.y+sk.h]];
 if(sk.t==='circ')return Array.from({length:48},(_,i)=>[sk.x+sk.r*Math.cos(i/48*Math.PI*2),sk.y+sk.r*Math.sin(i/48*Math.PI*2)]);return sk.pts;}
function ringArea(r){let a=0;for(let i=0;i<r.length;i++){const p=r[i],q=r[(i+1)%r.length];a+=p[0]*q[1]-q[0]*p[1];}return a/2;}
function extGeom(e){const TH=T(),o=shapeOf(e.s);let ring=o.slice();if(ringArea(ring)<0)ring.reverse();
 const sh=new TH.Shape(ring.map(([x,y])=>new TH.Vector2(x,y)));(e.holes||[]).forEach(h=>{let r=shapeOf(h);if(ringArea(r)>0)r=r.slice().reverse();sh.holes.push(new TH.Path(r.map(([x,y])=>new TH.Vector2(x,y))));});
 const d=+e.d||1,g=new TH.ExtrudeGeometry(sh,{depth:Math.abs(d),bevelEnabled:false,steps:1,curveSegments:32}),pl=e.pl;
 const M=new TH.Matrix4().makeBasis(new TH.Vector3(...pl.u),new TH.Vector3(...pl.v),new TH.Vector3(...pl.n));M.setPosition(new TH.Vector3(...(d<0?V.add(pl.o,V.mul(pl.n,d)):pl.o)));g.applyMatrix4(M);g.computeVertexNormals();return g;}
const toPl=(pl,P)=>{const d=V.sub(P,pl.o);return [V.dot(d,pl.u),V.dot(d,pl.v),V.dot(d,pl.n)];},fromPl=(pl,u,v,w=0)=>V.add(V.add(V.add(pl.o,V.mul(pl.u,u)),V.mul(pl.v,v)),V.mul(pl.n,w));
/* ---------- the screen ---------- */
let R,scene,cam,ocam,root,grid,helpers,canvas,ui,ray,TOOL='sel',SEL=null,MS=new Set(),DRAFT=null,WP=null,GRID=50,ORTHO=true,camS={tx:0,ty:300,tz:0,dist:4500,th:-Math.PI/4,ph:Math.PI/5};
const PLANES={floor:{o:[0,0,0],u:[1,0,0],v:[0,0,-1],n:[0,1,0],nm:'רצפה'},front:{o:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1],nm:'חזית'},side:{o:[0,0,0],u:[0,0,-1],v:[0,1,0],n:[1,0,0],nm:'צד'}};
let PROFK='shs40x2';try{PROFK=localStorage.getItem('ohadcad.f3prof')||PROFK;}catch(e){}
let RTAB='draw';try{RTAB=localStorage.getItem('ohadcad.f3tab')||RTAB;}catch(e){}
const isPhone=()=>document.body.classList.contains('dev-phone');
const selItems=()=>state.f3.items.filter(i=>MS.has(i.id));
function setSel(ids){MS=new Set(ids);SEL=ids.length?ids[ids.length-1]:null;F3.built='';rebuild();side();preview();}
/* line icons (24 × 24, stroke) for the ribbon / the phone's tool rail */
const SVGI={mv:'<path d="M12 3v18M3 12h18"/><path d="M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>',tape:'<rect x="3" y="8" width="18" height="8" rx="1"/><path d="M7 8v3M11 8v4M15 8v3M19 8v4"/>',er:'<path d="M4 16l8-8 7 7-5 5H8z"/><path d="M10 20h10"/>',axl:'<path d="M5 4v15h15"/><path d="M5 15h4v4"/>',hole:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',weld:'<path d="M3 19h18"/><path d="M6 19l6-8 6 8"/><path d="M8 16q2-2 4 0t4 0"/>',as:'<path d="M4 20l6-6"/><path d="M14 4l6 6-8 8-6-6z"/><path d="M13 9l2 2"/>',ln:'<path d="M5 19L19 5"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/>',box:'<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',
 mem:'<path d="M3 15l12-8h6v4L9 19H3z"/><path d="M15 7v4h6M9 15v4M3 15h6l12-8"/>',rect:'<rect x="4" y="6" width="16" height="12" rx="1"/>',circ:'<circle cx="12" cy="12" r="8"/>',
 poly:'<path d="M4 18l3-11 7 3 6-5v13z"/>',pp:'<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4"/>',dim:'<path d="M3 12h18M6 9l-3 3 3 3M18 9l3 3-3 3M3 6v12M21 6v12"/>',
 sel:'<path d="M6 3l12 7-5.5 1.5L10 17z"/><path d="M12.5 11.5L17 19"/>',all:'<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M8 12l3 3 5-6"/>',
 undo:'<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>',redo:'<path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/>',
 del:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',props:'<path d="M4 6h16M4 12h10M4 18h7"/><circle cx="18" cy="16" r="3"/>',
 iso:'<path d="M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8"/>',front:'<rect x="5" y="5" width="14" height="14"/>',side:'<path d="M5 5h14v14H5zM12 5v14"/>',
 top:'<rect x="5" y="5" width="14" height="14"/><path d="M5 5l14 14M19 5L5 19"/>',fit:'<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
 cut:'<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
 pdf:'<path d="M6 3h9l4 4v14H6zM14 3v5h5"/><path d="M9 13h6M9 17h4"/>',help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.5V14M12 17h.01"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',home:'<path d="M3 11l9-8 9 8M5 9v12h14V9"/>'};
const svgI=k=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${SVGI[k]||''}</svg>`;
// [attr, key, label, ribbon tab, tip]; the phone shows them all in its bottom rail, ordered by use
const BTN=[['t','ln','קו מתאר','draw','קו מתאר: קווים בלי פרופיל — אחר כך בוחרים להם סוג ברזל'],['t','box','תיבה','draw','תיבה: רוחב × עומק × גובה → 12 קווי מתאר'],
 ['t','mem','פרופיל','draw','פרופיל ישירות (בסוג שבחרת)'],['t','rect','מלבן','draw','מלבן על משטח העבודה'],['t','circ','עיגול','draw','עיגול על משטח העבודה'],['t','poly','קו שבור','draw','צורה חופשית על משטח העבודה'],
 ['t','hole','קדח','draw','קדח במידות: לחץ על פאה של פרופיל או פח, ואז קוטר, מיקום וכמות'],['t','weld','ריתוך','draw','ריתוך: לחץ על פרופיל ליד המפגש שלו עם חלק אחר'],['t','as','סמן לברזל','draw','סמן ליצירת ברזל: בוחרים סוג אלמנט ברשימה, ואז כל לחיצה על קו מתאר הופכת אותו לברזל (גרירה = הרבה בבת אחת)'],['t','pp','משוך / דחוף','draw','צורה סגורה של קווי מתאר → פח / חלק מוצק בעומק שמקלידים; על פאה של לוח — עובי חדש'],['t','dim','מידה','draw','מידה בין שתי נקודות'],['t','mv','הזז / העתק','edit','הזזה (M): נקודת בסיס ואז יעד; Ctrl = העתקה, ואחריה x5 / ‎/5'],['t','tape','סרט מדידה','draw','סרט מדידה (T): מקו — קו עזר מקביל במרחק; מנקודה — נקודת עזר'],['t','er','מחק','edit','מחק (E): לחיצה על קו / פאה / חלק'],
 ['t','sel','בחירה','edit','בחירה (Shift = הוספה, גרירה = מלבן בחירה)'],['a','all','בחר הכל','edit','בחר הכל (Ctrl+A)'],['a','del','מחק','edit','מחק את הנבחר (Delete)'],['a','props','מאפיינים','edit','מאפייני הנבחר'],
 ['a','axl','90°','view','90° (F8): דולק = קווים רק בכיוונים ישרים; כבוי = בכל כיוון'],['v','iso','איזומטרי','view','מבט איזומטרי'],['v','front','חזית','view','מבט חזית'],['v','side','צד','view','מבט צד'],['v','top','מבט על','view','מבט מלמעלה'],['v','fit','התאם','view','התאם למסך'],
 ['a','cut','רשימת חיתוך','out','רשימת חיתוך ומשקל'],['a','pdf','PDF','out','PDF: ארבעה מבטים ורשימת חיתוך'],['a','help','עזרה','out','איך עובדים']];
if(typeof ACI!=='undefined')Object.assign(ACI,{f3tape:SVGI.tape,f3er:SVGI.er,f3axl:SVGI.axl,f3hole:SVGI.hole,f3weld:SVGI.weld,f3as:SVGI.as,f3mem:SVGI.mem,f3box:SVGI.box,f3ln:SVGI.ln,f3poly:SVGI.poly,f3pp:SVGI.pp,f3all:SVGI.all,f3iso:SVGI.iso,f3front:SVGI.front,f3side:SVGI.side,f3top:SVGI.top,f3cut:SVGI.cut,f3pdf:SVGI.pdf});
const RTABS=[['draw','שרטוט'],['edit','עריכה'],['view','תצוגה'],['out','פלט']];
function css(){if(document.getElementById('f3css'))return;const st=document.createElement('style');st.id='f3css';st.textContent=`
#f3{position:fixed;inset:0;z-index:18;background:#eef1f4;display:flex;flex-direction:column;direction:rtl;font-family:Heebo,Arial,sans-serif}
body.homeon #f3{display:none}
body.acad.f3on #ribbon{z-index:19}body.acad #f3{top:var(--rbH)}body.acad #f3 .f3top,body.acad #f3 .f3rbw{display:none}
#ribbon #f3opt{display:grid!important;grid-template-columns:200px 120px!important;gap:6px 6px;align-items:center;padding:4px;max-width:none;border:0;flex-wrap:nowrap}#ribbon #f3opt>*{width:100%!important;max-width:none!important}#ribbon #f3opt label input{flex:1}#ribbon #f3opt select,#ribbon #f3opt input{font:12px Heebo,Arial,sans-serif;height:24px;padding:0 4px;border:1px solid var(--line);border-radius:5px;background:var(--card);color:var(--txt);max-width:190px}#ribbon #f3opt label{font-size:12px;color:var(--txt2);display:flex;gap:4px;align-items:center}body.f3on #drawer{z-index:30}
#f3 button{flex:none;font:600 13px Heebo,Arial,sans-serif;padding:6px 10px;border-radius:7px;border:1px solid #3a414b;background:#262c33;color:#e8eaed;cursor:pointer;white-space:nowrap}
#f3 button.on{background:#f59e0b;color:#111;border-color:#f59e0b}#f3 button.pri{background:#f59e0b;color:#111;border-color:#f59e0b}
#f3 select,#f3 input{font:600 13px Heebo,Arial,sans-serif;padding:5px 8px;border-radius:7px;border:1px solid #3a414b;background:#11151a;color:#fff;flex:none}
#f3 .f3top{display:flex;align-items:center;gap:4px;padding:0 8px;height:36px;background:#14181d;color:#fff;flex:none;border-bottom:1px solid #2a3038}
#f3 .f3top .ib{display:flex;align-items:center;justify-content:center;width:32px;height:28px;padding:0;border:0;background:transparent}
#f3 .f3top .ib svg{width:20px;height:20px}#f3 .f3top .ib:hover{background:#262c33}
#f3 .f3tabs{display:flex;gap:2px;align-self:stretch}#f3 .f3tabs button{border:0;border-radius:0;background:transparent;color:#aeb4bc;padding:0 14px;border-bottom:2px solid transparent}
#f3 .f3tabs button.on{color:#fff;border-bottom-color:#f59e0b;background:transparent}
#f3 .sp{flex:1}#f3 .nm{font-weight:800;font-size:14px;margin-inline:6px;white-space:nowrap;max-width:30vw;overflow:hidden;text-overflow:ellipsis}
#f3 .f3sv{font-size:12px;color:#aeb4bc;display:flex;align-items:center;gap:4px;max-width:180px;overflow:hidden;white-space:nowrap}#f3 .f3sv svg{width:16px;height:16px}
body.shnav:not(.dev-phone) #f3 .shx{display:none}
#f3 .f3rbw{display:flex;align-items:stretch;background:#1f242a;border-bottom:1px solid #2d333b;flex:none;min-height:62px}
#f3 .f3rb{display:flex;gap:2px;padding:4px 6px;overflow-x:auto;scrollbar-width:none}#f3 .f3rb::-webkit-scrollbar{display:none}
#f3 .f3rb .grp{display:none;gap:2px}#f3[data-tab=draw] .grp[data-g=draw],#f3[data-tab=edit] .grp[data-g=edit],#f3[data-tab=view] .grp[data-g=view],#f3[data-tab=out] .grp[data-g=out]{display:flex}
#f3 .rbb{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-width:58px;padding:4px 6px;border:1px solid transparent;background:transparent;color:#dfe3e8;font-size:11.5px;font-weight:600}
#f3 .rbb svg{width:22px;height:22px}#f3 .rbb:hover{background:#2a3038}#f3 .rbb.on{background:rgba(245,158,11,.18);border-color:#f59e0b;color:#fff}
#f3 .f3opt{display:flex;gap:6px;align-items:center;padding:4px 10px;border-inline-start:1px solid #2d333b;flex-wrap:wrap;align-content:center;max-width:460px}#f3 .f3opt select{width:auto!important;max-width:230px;min-width:0}#f3 .f3opt input{width:70px!important}
#f3 .f3opt label{font-size:12px;color:#aab;display:flex;align-items:center;gap:4px}
#f3 .f3cv{flex:1;position:relative;min-height:0;touch-action:none}
#f3 canvas{display:block;width:100%;height:100%;cursor:crosshair}
#f3 .band{position:absolute;border:1px solid #2563eb;background:rgba(37,99,235,.08);pointer-events:none;display:none}#f3 .band.cr{border:1px dashed #16a34a;background:rgba(22,163,74,.08)}
#f3 .f3bar{display:flex;gap:8px;align-items:center;padding:4px 10px;background:#14181d;color:#dfe3e8;flex:none;min-height:34px;border-top:1px solid #2a3038}
#f3 .f3msg{font-size:13px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#f3 [data-c=len]{width:170px}
#f3 .f3side{position:absolute;top:0;bottom:0;right:0;width:290px;overflow:auto;background:#fff;color:#111;border-left:1px solid #d0d5db;box-shadow:-6px 0 18px rgba(0,0,0,.12);padding:10px 12px;font-size:13px;display:none;box-sizing:border-box}
#f3 .f3side.show{display:block}
#f3 .f3side h4{margin:0 0 8px;font-size:14px}#f3 .f3side label{display:block;margin:8px 0 3px;color:#555;font-size:12px}
#f3 .f3side input,#f3 .f3side select{width:100%;box-sizing:border-box;background:#f6f7f9;color:#111;border-color:#cfd5dc}
#f3 .f3side .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;align-items:center}#f3 .f3side .row input{width:auto}
#f3 .f3side button{background:#f1f3f5;color:#111;border-color:#cfd5dc;padding:6px 9px}#f3 .f3side button.pri{background:#f59e0b;border-color:#f59e0b}
#f3 .f3views{position:absolute;top:10px;left:10px;display:none;flex-direction:column;gap:5px}#f3 .f3views button{background:rgba(27,31,36,.85)}
/* phone: one top row, the drawing options in a slim row, the tools in a rail at the bottom (ordered by use), properties in a bottom sheet */
body.dev-phone #f3 .f3top{height:48px;padding:0 4px}body.dev-phone #f3 .f3tabs{display:none}body.dev-phone #f3 .f3top .ib{width:40px;height:40px}
body.dev-phone #f3 .f3rbw{display:contents}body.dev-phone #f3 .f3opt{order:1;flex-wrap:nowrap;overflow-x:auto;background:#1b1f24;border:0;scrollbar-width:none}
body.dev-phone #f3 .f3cv{order:5}body.dev-phone #f3 .f3bar{order:7;flex-wrap:wrap}body.dev-phone #f3 .f3bar:not(.act) .f3x{display:none}
body.dev-phone #f3 .f3rb{order:9;padding:4px 4px calc(4px + env(safe-area-inset-bottom));background:#1b1f24;border-top:1px solid #2d333b}
body.dev-phone #f3 .f3rb .grp{display:contents!important}body.dev-phone #f3 .rbb{min-width:62px}body.dev-phone #f3 .rbb.nph{display:none}
body.dev-phone #f3 .f3views{display:flex}body.dev-phone #f3 .nm{max-width:38vw}
body.dev-phone #f3 .f3side{top:auto;left:0;width:auto;max-height:58%;border-radius:14px 14px 0 0;border:1px solid #d0d5db;box-shadow:0 -8px 24px rgba(0,0,0,.2)}
#f3 .f3ctx{position:absolute;z-index:5;display:none;min-width:200px;background:#1f242a;border:1px solid #3a414b;border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.35);padding:4px}
#f3 .f3ctx button{display:flex;width:100%;justify-content:space-between;gap:16px;border:0;background:transparent;padding:7px 10px;text-align:right}#f3 .f3ctx button:hover:not([disabled]){background:#2f3640}#f3 .f3ctx button[disabled]{opacity:.4}#f3 .f3ctx button.dng{color:#f87171}#f3 .f3ctx kbd{font:11px Arial;color:#9aa1aa;direction:ltr}#f3 .f3ctx hr{border:0;border-top:1px solid #333a43;margin:3px 0}
#f3 .f3vc{top:12px;right:14px}#f3 .f3side.show~.f3vc{right:304px}body.dev-phone #f3 .f3vc{right:auto;left:10px}body.dev-phone #f3.hasvc .f3views{display:none}
body:not(.dev-phone) #f3 .f3bar:not(.act) .f3x:not([data-c=len]){display:none}
`;document.head.appendChild(st);}
function build(){css();const el=document.createElement('div');el.id='f3';el.dataset.tab=RTAB;
 const grp=g=>`<div class="grp" data-g="${g}">${BTN.filter(b=>b[3]===g).map(([at,k,n,,tip])=>`<button class="rbb" data-${at}="${k}" title="${tip}">${svgI(k)}<span>${n}</span></button>`).join('')}</div>`;
 el.innerHTML=`<div class="f3top"><button class="ib shx" data-a="home" title="מסך הבית">${svgI('home')}</button><button class="ib" data-a="menu" title="תפריט השרטוט">${svgI('menu')}</button>
  <div class="f3tabs">${RTABS.map(([k,n])=>`<button data-rt="${k}">${n}</button>`).join('')}</div><span class="sp"></span>
  <span class="nm shx"></span><span class="f3sv shx"></span><button class="ib" data-a="undo" title="בטל (Ctrl+Z)">${svgI('undo')}</button><button class="ib" data-a="redo" title="בצע שוב (Ctrl+Y)">${svgI('redo')}</button></div>
  <div class="f3rbw"><div class="f3rb">${RTABS.map(([k])=>grp(k)).join('')}</div>
  <div class="f3opt"><select data-c="prof" title="סוג האלמנט: פרופיל או פח">${Object.keys(PROF).map(k=>`<option value="${k}">${PROF[k].n}</option>`).join('')}<optgroup label="פח (על פאה סגורה)">${[2,3,4,5,6,8,10,12].map(t=>`<option value="pl${t}">פח ${t} מ״מ</option>`).join('')}</optgroup></select>
  <select data-c="wp" title="משטח עבודה"><option value="floor">משטח: רצפה</option><option value="front">משטח: חזית</option><option value="side">משטח: צד</option><option value="face">משטח: פאה שאלחץ עליה</option></select>
  <label>גובה <input data-c="elev" type="number" value="0" step="10" style="width:70px"></label>
  <select data-c="grid" title="הצמדה לרשת"><option value="10">רשת 10</option><option value="50" selected>רשת 50</option><option value="100">רשת 100</option><option value="0">בלי רשת</option></select></div></div>
  <div class="f3cv"><div class="f3views">${['iso','front','side','top','fit'].map(k=>`<button data-v="${k}" title="${BTN.find(b=>b[1]===k)[4]}">${BTN.find(b=>b[1]===k)[2]}</button>`).join('')}</div><div class="band"></div><div class="f3side"></div></div>
  <div class="f3bar"><span class="f3msg"></span><input class="f3x" data-c="len" type="text" inputmode="decimal" autocomplete="off" placeholder="אורך / מידה מ״מ"><button class="f3x pri" data-a="ok">✓</button><button class="f3x" data-a="flip">⇅ כיוון</button><button class="f3x" data-a="esc">✕</button></div>`;
 document.body.appendChild(el);ui=el;const cv=el.querySelector('.f3cv');
 const TH=T();R=new TH.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setClearColor(0xeef1f4);canvas=R.domElement;cv.insertBefore(canvas,cv.firstChild);F3.canvas=canvas;
 scene=new TH.Scene();cam=new TH.PerspectiveCamera(40,1,10,200000);ocam=new TH.OrthographicCamera(-1,1,1,-1,-100000,100000);
 scene.add(new TH.HemisphereLight(0xffffff,0x8899aa,1.1));const dl=new TH.DirectionalLight(0xffffff,1.3);dl.position.set(3,5,4);scene.add(dl);const dl2=new TH.DirectionalLight(0xffffff,.5);dl2.position.set(-4,2,-3);scene.add(dl2);
 root=new TH.Group();scene.add(root);helpers=new TH.Group();scene.add(helpers);ray=new TH.Raycaster();
 el.querySelector('[data-c=prof]').value=PROFK;ELK=PROFK;
 el.addEventListener('click',onUi);el.addEventListener('change',onUiChange);el.querySelector('.f3opt').addEventListener('change',e=>{if(!ui.contains(e.currentTarget))onUiChange(e);});
 const LI=el.querySelector('[data-c=len]');
 LI.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();typedOk();}if(e.key==='Escape'){cancel();LI.blur();}});
 LI.addEventListener('input',()=>{const v=parseFloat(LI.value);if(DRAFT&&DRAFT.k==='pp'&&isFinite(v)&&v>0){DRAFT.d=v;preview();}if(DRAFT&&DRAFT.k==='boxh'&&isFinite(v)&&v>0){DRAFT.h=v;preview();}});
 // the drawing's save state, as the drawing tool shows it
 const ss=document.getElementById('saveSt');if(ss){const cp=()=>{const t=el.querySelector('.f3sv');t.innerHTML=ss.innerHTML;t.title=ss.title||'';};cp();new MutationObserver(cp).observe(ss,{childList:true,subtree:true,characterData:true,attributes:true});}
 if(window.ViewCube){VC=ViewCube(cv,{cam:()=>curCam(),get:()=>({th:camS.th,ph:camS.ph}),set:(th,ph)=>{camS.th=th;camS.ph=ph;draw();},orbit:(dx,dy)=>{camS.th-=dx*.012;camS.ph=Math.max(-1.55,Math.min(1.55,camS.ph+dy*.012));draw();},phMax:1.5707,home:()=>view('iso')});VC.el.classList.add('f3vc');el.classList.add('hasvc');}
 bindPointer();addEventListener('resize',resize);addEventListener('keydown',onKey);setTool('sel');tabSet(RTAB);}
function tabSet(k){RTAB=k;ui.dataset.tab=k;ui.querySelectorAll('[data-rt]').forEach(b=>b.classList.toggle('on',b.dataset.rt===k));try{localStorage.setItem('ohadcad.f3tab',k);}catch(e){}}
/* phone: the rail's buttons by how often they are used (taps counted on this device) */
let USE={};try{USE=JSON.parse(localStorage.getItem('ohadcad.f3use')||'{}');}catch(e){}let USET=0;
const bKey=b=>b.dataset.t||b.dataset.a||b.dataset.v;
function useOrder(){const bs=[...ui.querySelectorAll('.f3rb .rbb')];if(!isPhone()){bs.forEach(b=>b.style.order='');return;}
 bs.map((b,i)=>({b,i,n:USE[bKey(b)]||0})).sort((x,y)=>y.n-x.n||x.i-y.i).forEach((x,r)=>x.b.style.order=r);}
function useTap(b){if(!isPhone())return;const k=bKey(b);USE[k]=(USE[k]||0)+1;try{localStorage.setItem('ohadcad.f3use',JSON.stringify(USE));}catch(e){}clearTimeout(USET);USET=setTimeout(useOrder,3000);}
function resize(){if(!F3.shown||!canvas)return;const cv=ui.querySelector('.f3cv'),w=cv.clientWidth,h=cv.clientHeight;R.setSize(w,h,false);cam.aspect=w/Math.max(1,h);cam.updateProjectionMatrix();draw();}
function curCam(){return ORTHO?ocam:cam;}
function placeCam(){const TH=T(),c=camS,ph=Math.max(-1.55,Math.min(1.55,c.ph));c.ph=ph;const dir=new TH.Vector3(Math.cos(ph)*Math.sin(c.th),Math.sin(ph),Math.cos(ph)*Math.cos(c.th));
 const tgt=new TH.Vector3(c.tx,c.ty,c.tz),eye=tgt.clone().add(dir.multiplyScalar(c.dist));[cam,ocam].forEach(k=>{k.position.copy(eye);k.up.set(0,1,0);if(Math.abs(ph)>1.54)k.up.set(-Math.sin(c.th),0,-Math.cos(c.th));k.lookAt(tgt);});
 const w=canvas?canvas.clientWidth:1,h=canvas?canvas.clientHeight:1,hh=c.dist*Math.tan(20*Math.PI/180);ocam.left=-hh*w/Math.max(1,h);ocam.right=hh*w/Math.max(1,h);ocam.top=hh;ocam.bottom=-hh;ocam.near=-c.dist*20;ocam.far=c.dist*20;ocam.updateProjectionMatrix();cam.near=c.dist/200;cam.far=c.dist*50;cam.updateProjectionMatrix();}
const LBLH=()=>camS.dist/34;   // a dimension label's height in the world, about 18 px on screen
let VC=null;
function draw(){if(!R)return;placeCam();const s=LBLH();helpers.children.forEach(o=>{if(o.userData.la)o.scale.set(o.userData.la*s,s,1);});R.render(scene,curCam());if(VC)VC.update();}
F3.draw=draw;
/* ---------- scene from state ---------- */
const MAT={};function mats(){const TH=T();if(MAT.mem)return MAT;MAT.mem=new TH.MeshStandardMaterial({color:0x9aa3ad,metalness:.35,roughness:.55});MAT.ext=new TH.MeshStandardMaterial({color:0x7f96ad,metalness:.3,roughness:.6});
 MAT.sel=new TH.MeshStandardMaterial({color:0xf59e0b,metalness:.2,roughness:.5});MAT.drill=new TH.MeshBasicMaterial({color:0x1f2937});MAT.edge=new TH.LineBasicMaterial({color:0x1f2937});MAT.dim=new TH.LineBasicMaterial({color:0x2563eb});
 MAT.pick=new TH.MeshBasicMaterial({visible:false});MAT.weld=new TH.MeshStandardMaterial({color:0x8a5a2b,metalness:.2,roughness:.8});MAT.face=new TH.MeshBasicMaterial({color:0x38bdf8,transparent:true,opacity:.28,side:TH.DoubleSide,depthTest:false});MAT.ln=new TH.LineBasicMaterial({color:0x1e293b});MAT.lnSel=new TH.LineBasicMaterial({color:0xf59e0b,depthTest:false});MAT.node=new TH.MeshBasicMaterial({color:0x0d9488});
 MAT.draft=new TH.MeshBasicMaterial({color:0xf59e0b,transparent:true,opacity:.35,side:TH.DoubleSide,depthTest:false});MAT.dline=new TH.LineBasicMaterial({color:0xf59e0b,depthTest:false});return MAT;}
function textSprite(t,px){const TH=T(),c=document.createElement('canvas'),g=c.getContext('2d');g.font='700 44px Arial';const w=Math.ceil(g.measureText(t).width)+24;c.width=w;c.height=60;g.font='700 44px Arial';g.fillStyle='#fff';g.fillRect(0,0,w,60);g.strokeStyle='#2563eb';g.lineWidth=3;g.strokeRect(1.5,1.5,w-3,57);g.fillStyle='#1e3a8a';g.textBaseline='middle';g.fillText(t,12,31);
 const sp=new TH.Sprite(new TH.SpriteMaterial({map:new TH.CanvasTexture(c),depthTest:false,sizeAttenuation:true}));sp.scale.set(w/60*px,px,1);sp.renderOrder=5;return sp;}
// a rolled ring: the profile's section swept round the circle (section x = outward, y = along the plane's normal)
function ringGeom(it){const TH=T(),s=secOf(it.prof),N=96,pos=[],idx=[],pl=it.pl;let base=0;
 [s.o,...s.h].forEach(poly=>{const m=poly.length;for(let i=0;i<=N;i++){const a=i/N*Math.PI*2,c=Math.cos(a),sn=Math.sin(a),ro=V.add(V.mul(pl.u,c),V.mul(pl.v,sn)),C=fromPl(pl,it.x+it.r*c,it.y+it.r*sn,0);
   poly.forEach(([x,y])=>{const P=V.add(V.add(C,V.mul(ro,x)),V.mul(pl.n,y));pos.push(P[0],P[1],P[2]);});}
  for(let i=0;i<N;i++)for(let j=0;j<m;j++){const a=base+i*m+j,b=base+i*m+(j+1)%m,c2=a+m,d=b+m;idx.push(a,b,d,a,d,c2);}base+=(N+1)*m;});
 const g=new TH.BufferGeometry();g.setAttribute('position',new TH.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;}
const CIRC_T=k=>k==='lc'||k==='ring';
function circPts(it){return [[0,0],[1,0],[0,1],[-1,0],[0,-1]].map(([c,s],i)=>fromPl(it.pl,it.x+(i?it.r*c:0),it.y+(i?it.r*s:0),0));}
let CSGL=0;function csgReady(){if((window.ThreeBvhCsg||window.ThreBvhCsg))return true;if(!CSGL){CSGL=1;const ld=src=>new Promise((res,rej)=>{const sc=document.createElement('script');sc.src=src;sc.onload=res;sc.onerror=rej;document.head.appendChild(sc);});
  ld('vendor/csg/three-mesh-bvh.umd.js').then(()=>ld('vendor/csg/three-bvh-csg.umd.js')).then(()=>{if(F3.shown)rebuild();}).catch(()=>{CSGL=2;});}return false;}
// a member's own geometry with its drills cut through (a real hole; until the library is loaded a dark bore is drawn instead)
function cutMem(m,g){const ds=state.f3.items.filter(i=>(i.k==='drill'||i.k==='cutx')&&i.on===m.id);if(!ds.length||!g||!csgReady())return g;const TH=T(),C=(window.ThreeBvhCsg||window.ThreBvhCsg);
 try{const ev=new C.Evaluator();ev.attributes=['position','normal'];ev.useGroups=false;['uv','uv1','uv2'].forEach(a=>g.deleteAttribute&&g.deleteAttribute(a));let A=new C.Brush(g.index?g.toNonIndexed():g);A.updateMatrixWorld();
  ds.forEach(d=>{if(d.k==='cutx'){const x=extGeom({s:d.s,pl:d.pl,d:-(d.d+1),holes:[]});x.translate(...V.mul(d.pl.n,1));['uv'].forEach(a=>x.deleteAttribute(a));const B=new C.Brush(x.index?x.toNonIndexed():x);B.updateMatrixWorld();A=ev.evaluate(A,B,C.SUBTRACTION);return;}const c=new TH.CylinderGeometry(d.r,d.r,d.d+2,32);c.deleteAttribute('uv');c.applyQuaternion(new TH.Quaternion().setFromUnitVectors(new TH.Vector3(0,1,0),new TH.Vector3(...d.n)));c.translate(...V.add(d.p,V.mul(d.n,d.d/2-1)));const B=new C.Brush(c.toNonIndexed());B.updateMatrixWorld();A=ev.evaluate(A,B,C.SUBTRACTION);});
  return A.geometry;}catch(e){return g;}}
function secSpan(m,n){const s=secOf(m.prof),off=ancOff(m),F=memFrame(m),d=s.o.map(([x,y])=>V.dot(V.add(V.mul(F.ex,x+off[0]),V.mul(F.ey,y+off[1])),n));return [Math.min(...d),Math.max(...d)];}
// a member's outline edges plus the rims of its holes (the cut mesh's own edges show its triangulation)
function cutEdges(m,g0){const TH=T(),pos=[],eg=new TH.EdgesGeometry(g0,25),a=eg.attributes.position;for(let i=0;i<a.count;i++)pos.push(a.getX(i),a.getY(i),a.getZ(i));eg.dispose();
 state.f3.items.filter(i=>i.k==='drill'&&i.on===m.id).forEach(d=>{const n=d.n,ref=Math.abs(n[1])>.9?[1,0,0]:[0,1,0],u=V.norm(V.cross(ref,n)),v=V.cross(n,u),[lo,hi]=secSpan(m,n),c0=V.dot(V.sub(d.p,m.a),n),far=hi-c0;
  const rims=[0];if(d.d>=far-1)rims.push(far);rims.forEach(z=>{for(let i=0;i<32;i++){const P=j=>V.add(V.add(d.p,V.mul(n,z)),V.add(V.mul(u,d.r*Math.cos(j/32*Math.PI*2)),V.mul(v,d.r*Math.sin(j/32*Math.PI*2))));pos.push(...P(i),...P(i+1));}});});
 state.f3.items.filter(i=>i.k==='cutx'&&i.on===m.id).forEach(d=>{const r=shapeOf(d.s).map(([u,v])=>fromPl(d.pl,u,v,0));r.forEach((P,i)=>pos.push(...P,...r[(i+1)%r.length]));});
 const g=new TH.BufferGeometry();g.setAttribute('position',new TH.Float32BufferAttribute(pos,3));return g;}
// a weld: a bead round (part of) the member's end outline where it meets the other part
function weldPts(w){const m=state.f3.items.find(i=>i.id===w.on);if(!m||m.k!=='mem')return null;const s=secOf(m.prof),off=ancOff(m),F=memFrame(m),L=V.len(V.sub(m.b,m.a)),c=endCut(m,w.end),cl=c?[V.dot(c,F.ex),V.dot(c,F.ey),V.dot(c,F.ez)]:null,
  P0=w.end?m.b:m.a;let ring=s.o.map(([x,y])=>[x+off[0],y+off[1]]);const k=(+w.sz||3)*.35;
 const ctr=ring.reduce((a,p)=>[a[0]+p[0]/ring.length,a[1]+p[1]/ring.length],[0,0]);ring=ring.map(([x,y])=>{const dx=x-ctr[0],dy=y-ctr[1],l=Math.hypot(dx,dy)||1;return [x+dx/l*k,y+dy/l*k];});
 if(w.ty!=='all'){const n=ring.length,q=w.ty==='2'?.5:.25;ring=ring.slice(0,Math.max(2,Math.round(n*q))+1);}
 let sh=0;if(!cl){const ez=F.ez;state.f3.items.forEach(o=>{if(o===m||o.k!=='mem')return;const d=V.sub(o.b,o.a),L2=V.dot(d,d)||1,t=Math.max(0,Math.min(1,V.dot(V.sub(P0,o.a),d)/L2)),Q=V.add(o.a,V.mul(d,t)),[lo,hi]=secSpan(o,ez),c=V.dot(V.sub(P0,o.a),ez);
   if(V.len(V.sub(P0,Q))>Math.max(secOf(o.prof).w,secOf(o.prof).ht))return;const ext=w.end?c-lo:hi-c;if(ext>0&&ext<Math.max(secOf(o.prof).w,secOf(o.prof).ht)*1.01)sh=Math.max(sh,ext);});}
 return ring.map(([x,y])=>{let z=0;if(cl&&Math.abs(cl[2])>.2)z=-(cl[0]*x+cl[1]*y)/cl[2];const zz=w.end?L+z-sh:z+sh;return V.add(m.a,V.add(V.add(V.mul(F.ex,x),V.mul(F.ey,y)),V.mul(F.ez,zz)));});}
function weldLen(w){const p=weldPts(w);if(!p)return 0;let L=0;for(let i=1;i<p.length;i++)L+=V.len(V.sub(p[i],p[i-1]));if(w.ty==='all')L+=V.len(V.sub(p[0],p[p.length-1]));return Math.round(L);}
function rebuild(){if(!root)return;const TH=T(),M=mats();while(root.children.length){const c=root.children.pop();c.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.isSprite&&o.material){if(o.material.map)o.material.map.dispose();o.material.dispose();}});}
 const f3=state.f3;let size=0;f3.items.forEach(it=>{let g=null,on=MS.has(it.id),mat=on?M.sel:(it.k==='ext'?M.ext:M.mem);
  let g0=null;if(it.k==='mem'){g0=memGeom(it);g=cutMem(it,g0);if(g===g0)g0=null;}else if(it.k==='ext')g=extGeom(it);
  else if(it.k==='weld'){const p=weldPts(it);if(!p||p.length<2)return;const crv=new TH.CatmullRomCurve3(p.map(q=>new TH.Vector3(...q)),it.ty==='all','catmullrom',.1);g=new TH.TubeGeometry(crv,Math.max(24,p.length*3),Math.max(1.2,(+it.sz||3)*.55),8,it.ty==='all');mat=on?M.sel:M.weld;}
  else if(it.k==='fc'){const fg=fcGeom(it);if(!fg)return;if(!M.fc){M.fc=new TH.MeshStandardMaterial({color:0xe9edf2,metalness:0,roughness:.9,side:TH.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});M.fcS=new TH.MeshStandardMaterial({color:0xfcd34d,side:TH.DoubleSide,transparent:true,opacity:.75,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});M.fcM=new TH.MeshBasicMaterial({color:0xcbd5e1,side:TH.DoubleSide,transparent:true,opacity:.18,depthWrite:false});}
   const ms=memSegs(),P=fcPts(it),allM=!it.lc&&P.every((Q,i)=>ms.has(segK(Q,P[(i+1)%P.length])));const fm=new TH.Mesh(fg,on?M.fcS:allM?M.fcM:M.fc);fm.userData.id=it.id;fm.userData.ol=1;root.add(fm);fg.computeBoundingSphere();size=Math.max(size,fg.boundingSphere.radius+fg.boundingSphere.center.length());return;}
  else if(it.k==='sf'){const sg=sfGeom(it);if(!sg)return;if(!M.fc)return;const sm=new TH.Mesh(sg,M.fc);sm.userData.ol=1;root.add(sm);return;}
  else if(it.k==='gl'||it.k==='gp'){if(!M.gd){M.gd=new TH.LineDashedMaterial({color:0x64748b,dashSize:30,gapSize:20});M.gdS=new TH.LineDashedMaterial({color:0xf59e0b,dashSize:30,gapSize:20,depthTest:false});}
   const pts=it.k==='gl'?[V.add(it.p,V.mul(it.d,-20000)),V.add(it.p,V.mul(it.d,20000))]:[V.add(it.p,[-25,0,0]),V.add(it.p,[25,0,0]),it.p,V.add(it.p,[0,-25,0]),V.add(it.p,[0,25,0]),it.p,V.add(it.p,[0,0,-25]),V.add(it.p,[0,0,25])];
   const gl=new TH.Line(new TH.BufferGeometry().setFromPoints(pts.map(q=>new TH.Vector3(...q))),on?M.gdS:M.gd);gl.computeLineDistances();gl.userData.id=it.id;gl.userData.ol=1;root.add(gl);return;}
  else if(it.k==='ln'){const ln=new TH.Line(new TH.BufferGeometry().setFromPoints([new TH.Vector3(...it.a),new TH.Vector3(...it.b)]),on?M.lnSel:M.ln);ln.userData.id=it.id;ln.userData.ol=1;if(on)ln.renderOrder=6;root.add(ln);
   size=Math.max(size,V.len(it.a),V.len(it.b));return;}
  else if(it.k==='lc'){const pts=Array.from({length:73},(_,i)=>{const a=i/72*Math.PI*2;return new TH.Vector3(...fromPl(it.pl,it.x+it.r*Math.cos(a),it.y+it.r*Math.sin(a),0));});
   const ln=new TH.Line(new TH.BufferGeometry().setFromPoints(pts),on?M.lnSel:M.ln);ln.userData.id=it.id;ln.userData.ol=1;if(on)ln.renderOrder=6;root.add(ln);size=Math.max(size,V.len(it.pl.o)+it.r);return;}
  else if(it.k==='ring')g=ringGeom(it);
  else if(it.k==='cutx'){if(!on)return;g=extGeom({s:it.s,pl:it.pl,d:-it.d,holes:[]});mat=M.sel;}
  else if(it.k==='drill'&&(window.ThreeBvhCsg||window.ThreBvhCsg)&&state.f3.items.some(m=>m.id===it.on&&m.k==='mem')){const hm=state.f3.items.find(m=>m.id===it.on),sp=secSpan(hm,it.n),dd=Math.max(1,Math.min(it.d,sp[1]-V.dot(V.sub(it.p,hm.a),it.n)));const c=new TH.CylinderGeometry(it.r+(on?.6:0),it.r+(on?.6:0),dd,32),q=new TH.Quaternion().setFromUnitVectors(new TH.Vector3(0,1,0),new TH.Vector3(...it.n));c.applyQuaternion(q);c.translate(...V.add(it.p,V.mul(it.n,dd/2)));g=c;mat=on?M.sel:M.pick;}
  else if(it.k==='drill'){const c=new TH.CylinderGeometry(it.r,it.r,it.d,32),q=new TH.Quaternion().setFromUnitVectors(new TH.Vector3(0,1,0),new TH.Vector3(...it.n));c.applyQuaternion(q);c.translate(...V.add(it.p,V.mul(it.n,it.d/2-.4)));g=c;mat=on?M.sel:M.drill;}
  else if(it.k==='dim'){const a=new TH.Vector3(...it.a),b=new TH.Vector3(...it.b),L=a.distanceTo(b);const ln=new TH.Line(new TH.BufferGeometry().setFromPoints([a,b]),M.dim);ln.userData.id=it.id;root.add(ln);
   const sp=textSprite(String(Math.round(L)),Math.max(40,L*.06));sp.position.copy(a.clone().add(b).multiplyScalar(.5));sp.userData.id=it.id;root.add(sp);return;}
  if(!g)return;const mesh=new TH.Mesh(g,mat);mesh.userData.id=it.id;root.add(mesh);if(it.k!=='drill'&&it.k!=='weld'){const e=new TH.LineSegments(g0?cutEdges(it,g0):new TH.EdgesGeometry(g,25),M.edge);if(g0)g0.dispose();e.userData.id=it.id;e.raycast=()=>{};root.add(e);}
  g.computeBoundingSphere();size=Math.max(size,g.boundingSphere.radius+g.boundingSphere.center.length());});
 if(grid)scene.remove(grid);const span=Math.max(3000,Math.ceil(size*2.5/1000)*1000);grid=new TH.GridHelper(span,span/100,0xb8c0ca,0xd7dce2);grid.material.depthWrite=false;grid.renderOrder=-1;const bb=bbox();grid.position.y=Math.min(0,bb?bb.min.y:0)-1;scene.add(grid);{const ax=new TH.Group();ax.userData.ol=1;[[1,0,0],[0,1,0],[0,0,1]].forEach((d,i)=>{const c=AXCOL[i];const a=new TH.Line(new TH.BufferGeometry().setFromPoints([new TH.Vector3(0,0,0),new TH.Vector3(...V.mul(d,5000))]),new TH.LineBasicMaterial({color:c}));
  const b=new TH.Line(new TH.BufferGeometry().setFromPoints([new TH.Vector3(0,0,0),new TH.Vector3(...V.mul(d,-5000))]),new TH.LineDashedMaterial({color:c,dashSize:40,gapSize:30,transparent:true,opacity:.6}));b.computeLineDistances();ax.add(a,b);});ax.children.forEach(o=>o.raycast=()=>{});root.add(ax);}
 F3.built=JSON.stringify(f3);draw();}
F3.sync=function(){if(!F3.shown)return;if(!state.f3){F3.hide();return;}if(JSON.stringify(state.f3)!==F3.built){if(MS.size){MS=new Set([...MS].filter(id=>state.f3.items.some(i=>i.id===id)));SEL=MS.size?[...MS].pop():null;}rebuild();side();preview();}const nm=ui&&ui.querySelector('.nm');if(nm)nm.textContent=state.name||'';};
function save(){commit();F3.built='';rebuild();side();preview();}
/* ---------- pointer: orbit / pan / zoom, picking, band selection, drawing ---------- */
const PT=new Map();let drag=null,pinch=null,downAt=null;
function ndc(e){const r=canvas.getBoundingClientRect();return new (T().Vector2)((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);}
function rayAt(e){ray.setFromCamera(ndc(e),curCam());return ray.ray;}
const pxW=n=>n*2*camS.dist*Math.tan(20*Math.PI/180)/Math.max(1,canvas.clientHeight);   // n screen px in world mm
function bindPointer(){canvas.addEventListener('pointerdown',e=>{if(e.button===1)e.preventDefault();canvas.setPointerCapture(e.pointerId);PT.set(e.pointerId,{x:e.clientX,y:e.clientY});downAt={x:e.clientX,y:e.clientY,t:Date.now(),b:e.button,shift:e.shiftKey,touch:e.pointerType!=='mouse'};
  if(PT.size===2){const [a,b]=[...PT.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),mx:(a.x+b.x)/2,my:(a.y+b.y)/2,dist:camS.dist,tx:camS.tx,ty:camS.ty,tz:camS.tz};drag=null;bandHide();return;}
  // mouse: the wheel pressed turns the view, Shift + wheel or the right button pans, the left button draws / picks (a drag with the
  // selection tool draws a selection band); touch: one finger turns (when not drawing), two fingers pan and zoom
  const mouse=e.pointerType==='mouse',mode=mouse?(e.button===2||(e.button===1&&e.shiftKey)?'pan':e.button===1?'rot':(e.button===0&&(TOOL==='sel'||TOOL==='as')?'band':null)):(e.shiftKey?'pan':'rot');
  if(mouse&&e.button===1&&!e.shiftKey){const now=Date.now();if(now-LASTMID<350){LASTMID=0;fitAll();drag=null;return;}LASTMID=now;}
  drag={x:e.clientX,y:e.clientY,th:camS.th,ph:camS.ph,tx:camS.tx,ty:camS.ty,tz:camS.tz,mode,moved:false,piv:mode==='rot'&&mouse?pointUnder(e):null};});
 canvas.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault();});
 canvas.addEventListener('pointermove',e=>{if(PT.has(e.pointerId))PT.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&PT.size===2){const [a,b]=[...PT.values()],d=Math.hypot(a.x-b.x,a.y-b.y);camS.dist=Math.max(200,Math.min(200000,pinch.dist*pinch.d/Math.max(10,d)));
   panBy((a.x+b.x)/2-pinch.mx,(a.y+b.y)/2-pinch.my,pinch);draw();return;}
  if(drag&&PT.size===1){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;
   if(drag.moved&&drag.mode==='band'){bandShow(drag.x,drag.y,e.clientX,e.clientY);return;}
   if(drag.moved&&!drag.base){drag.base=1;drag.x=e.clientX;drag.y=e.clientY;return;}   // start from here: no jump at the threshold
   if(drag.moved&&(drag.mode==='pan'||(drag.mode==='rot'&&(downAt.b===1||TOOL==='sel'||!DRAFT)))){if(drag.mode==='pan')panBy(dx,dy,drag);
    else{const th=drag.th-dx*.008,ph=Math.max(-1.55,Math.min(1.55,drag.ph+dy*.008));camS.th=th;camS.ph=ph;
     if(drag.piv){const tg=orbitAbout(drag.piv,[drag.tx,drag.ty,drag.tz],drag.th,drag.ph,th,ph);camS.tx=tg[0];camS.ty=tg[1];camS.tz=tg[2];pivShow(drag.piv);}}drawSoon();return;}}
  hoverSel(e);if(!skHover(e))hover(e);});
 canvas.addEventListener('pointerleave',()=>hovSet(null));
 const up=e=>{PT.delete(e.pointerId);if(PT.size<2)pinch=null;if(PIV&&PIV.visible){pivShow(null);drawSoon();}if(!drag)return;const d=drag,moved=d.moved;drag=null;
  if(moved&&d.mode==='band'){bandHide();if(TOOL==='as'){bandApply(d.x,d.y,e.clientX,e.clientY);return;}bandSelect(d.x,d.y,e.clientX,e.clientY,downAt&&downAt.shift);return;}
  if(!moved&&downAt&&downAt.b===2&&!downAt.touch){if(DRAFT)cancel();else ctxMenu(e);return;}
  if(!moved&&downAt&&downAt.b===0)click(e);};
 canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',e=>{PT.delete(e.pointerId);drag=null;pinch=null;bandHide();});
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('wheel',e=>{e.preventDefault();const dy=Math.max(-120,Math.min(120,e.deltaMode===1?e.deltaY*33:e.deltaY)),d0=camS.dist,d1=Math.max(200,Math.min(200000,d0*Math.exp(dy*.0012))),f=d1/d0;
  const P=pointUnder(e);if(P){const tg=V.add(P,V.mul(V.sub([camS.tx,camS.ty,camS.tz],P),f));camS.tx=tg[0];camS.ty=tg[1];camS.tz=tg[2];}camS.dist=d1;drawSoon();},{passive:false});}
// orbit / zoom round a point: the view's own frame for angles th / ph (eye = target + dist · back)
function vBasis(th,ph){const b=[Math.cos(ph)*Math.sin(th),Math.sin(ph),Math.cos(ph)*Math.cos(th)],r=[Math.cos(th),0,-Math.sin(th)];return {b,r,u:V.cross(b,r)};}
function orbitAbout(Q,tg,th0,ph0,th1,ph1){const A=vBasis(th0,ph0),B=vBasis(th1,ph1),d=V.sub(tg,Q),o=[V.dot(d,A.r),V.dot(d,A.u),V.dot(d,A.b)];return V.add(Q,V.add(V.add(V.mul(B.r,o[0]),V.mul(B.u,o[1])),V.mul(B.b,o[2])));}
// the point under the pointer: a part's surface, else the plane through the view's target facing the viewer
function pointUnder(e){const h=pickItem(e);if(h)return [h.point.x,h.point.y,h.point.z];const tg=[camS.tx,camS.ty,camS.tz],B=vBasis(camS.th,camS.ph);return planeHit(e,{o:tg,n:B.b,u:B.r,v:B.u});}
let RAFD=0;function drawSoon(){if(!RAFD)RAFD=requestAnimationFrame(()=>{RAFD=0;draw();});}
let PIV=null,LASTMID=0;function pivShow(Q){const TH=T();if(!PIV){PIV=new TH.Mesh(new TH.SphereGeometry(1,16,10),new TH.MeshBasicMaterial({color:0xf59e0b,depthTest:false}));PIV.renderOrder=20;scene.add(PIV);}PIV.visible=!!Q;if(Q){PIV.position.set(...Q);PIV.scale.setScalar(pxW(5));}}
function panBy(dx,dy,from){const TH=T(),c=curCam(),h=canvas.clientHeight||1,k=2*camS.dist*Math.tan(20*Math.PI/180)/h;const right=new TH.Vector3().setFromMatrixColumn(c.matrixWorld,0),upv=new TH.Vector3().setFromMatrixColumn(c.matrixWorld,1);
 const d=right.multiplyScalar(-dx*k).add(upv.multiplyScalar(dy*k));camS.tx=from.tx+d.x;camS.ty=from.ty+d.y;camS.tz=from.tz+d.z;}
// band selection: left → right = window (every point inside), right → left = crossing (any point inside), as in the drawing
function bandShow(x0,y0,x1,y1){const b=ui.querySelector('.band'),r=canvas.getBoundingClientRect();Object.assign(b.style,{display:'block',left:Math.min(x0,x1)-r.left+'px',top:Math.min(y0,y1)-r.top+'px',width:Math.abs(x1-x0)+'px',height:Math.abs(y1-y0)+'px'});b.classList.toggle('cr',x1<x0);}
function bandApply(x0,y0,x1,y1){const cr=x1<x0,X0=Math.min(x0,x1),X1=Math.max(x0,x1),Y0=Math.min(y0,y1),Y1=Math.max(y0,y1),inR=([x,y])=>x>=X0&&x<=X1&&y>=Y0&&y<=Y1;
 const its=state.f3.items.filter(it=>(LINE_T(it.k)||CIRC_T(it.k))&&(()=>{const p=keyPts(it).map(project);return cr?p.some(inR):p.every(inR);})());
 const done=new Set();let n=0;its.forEach(it=>{if(isPl(ELK)&&LINE_T(it.k)){if(done.has(it.id))return;const lp=findLoop(it);if(!lp)return;lp.segs.forEach(s=>done.add(s.id));makePlate(lp,plT(ELK),1);n++;return;}if(applyEl(it))n++;});
 if(n){save();flash(its.map(i=>i.id));}msg(n?`${n} הפכו ל${isPl(ELK)?'פח':'ברזל'}`:'לא נמצאו קווי מתאר בתוך המלבן');}
function bandHide(){const b=ui&&ui.querySelector('.band');if(b)b.style.display='none';}
function bandSelect(x0,y0,x1,y1,add){const cr=x1<x0,X0=Math.min(x0,x1),X1=Math.max(x0,x1),Y0=Math.min(y0,y1),Y1=Math.max(y0,y1),inR=([x,y])=>x>=X0&&x<=X1&&y>=Y0&&y<=Y1;
 const ids=state.f3.items.filter(it=>{const p=keyPts(it).map(project);return p.length&&(cr?p.some(inR):p.every(inR));}).map(i=>i.id);setSel(add?[...MS,...ids.filter(i=>!MS.has(i))]:ids);
 msg(ids.length?`${MS.size} נבחרו`+(selItems().some(i=>i.k==='ln')?' — בחר סוג ברזל ברשימה':''):hintOf(TOOL));}
/* snapping: member / outline ends and middles, solid corners, then the grid on the plane */
function keyPts(it){if(it.k==='fc')return fcPts(it);if(it.k==='gp'||it.k==='gl')return [it.p];if(it.k==='mem'||it.k==='ln'||it.k==='dim')return [it.a,it.b];if(CIRC_T(it.k))return circPts(it);if(it.k==='ext'){const r=shapeOf(it.s);return r.flatMap(([u,v])=>[fromPl(it.pl,u,v,0),fromPl(it.pl,u,v,+it.d||0)]);}if(it.k==='drill')return [it.p];if(it.k==='weld'){const p=weldPts(it);return p?[p[0]]:[];}return [];}
function snapPts(ex){const out=[];state.f3.items.forEach(it=>{if(ex&&ex.has(it.id))return;if(CIRC_T(it.k))out.push(...circPts(it));if(it.k==='mem'||it.k==='ln'){out.push(it.a,it.b,V.mul(V.add(it.a,it.b),.5));}
 else if(it.k==='ext'){shapeOf(it.s).forEach(([u,v])=>{out.push(fromPl(it.pl,u,v,0),fromPl(it.pl,u,v,+it.d||0));});if(it.s.t==='circ'){out.push(fromPl(it.pl,it.s.x,it.s.y,0),fromPl(it.pl,it.s.x,it.s.y,+it.d||0));}}});return out;}
function project(P){const TH=T(),v=new TH.Vector3(...P).project(curCam()),r=canvas.getBoundingClientRect();return [(v.x+1)/2*r.width+r.left,(1-v.y)/2*r.height+r.top];}
function nearSnap(e){let best=null,bd=14;snapPts().forEach(P=>{const [x,y]=project(P),d=Math.hypot(x-e.clientX,y-e.clientY);if(d<bd){bd=d;best=P;}});return best;}
function planeHit(e,pl){const TH=T(),r=rayAt(e),n=new TH.Vector3(...pl.n),o=new TH.Vector3(...pl.o),den=n.dot(r.direction);if(Math.abs(den)<1e-6)return null;const t=n.dot(o.clone().sub(r.origin))/den;if(t<0&&!ORTHO)return null;const p=r.origin.clone().add(r.direction.multiplyScalar(t));return [p.x,p.y,p.z];}
function gridSnap(pl,P){if(!GRID)return P.map(r1);const G=pl.host?Math.min(GRID,5):GRID;const [u,v]=toPl(pl,P);return fromPl(pl,Math.round(u/G)*G,Math.round(v/G)*G,0).map(r1);}
function workPlane(){const k=q$('[data-c=wp]').value,el=+q$('[data-c=elev]').value||0;if(k==='face'&&WP)return WP;const b=PLANES[k==='face'?'floor':k];return Object.assign({},b,{o:V.mul(b.n,el)});}
function pickItem(e){ray.setFromCamera(ndc(e),curCam());const hits=ray.intersectObjects(root.children,false).filter(h=>h.object.userData.id&&h.object.isMesh);return hits[0]||null;}
// anything under the pointer, outlines included (an 8 px reach)
function pickAny(e){ray.setFromCamera(ndc(e),curCam());ray.params.Line.threshold=pxW(8);const hs=ray.intersectObjects(root.children,false).filter(h=>h.object.userData.id);
 const ln=hs.find(h=>h.object.isLine&&!h.object.isLineSegments);if(ln&&hs[0]&&ln.distance-hs[0].distance<pxW(30))return ln.object.userData.id;return hs[0]?hs[0].object.userData.id:null;}
// a face under the pointer as a sketch plane: a solid's own plane when the face is one of its caps, else a plane on the face
function facePlane(h){const TH=T(),it=state.f3.items.find(i=>i.id===h.object.userData.id);if(!it||!h.face)return null;const n=h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize(),N=[n.x,n.y,n.z],P=[h.point.x,h.point.y,h.point.z];
 if(it.k==='ext'){const c=V.dot(N,it.pl.n);if(Math.abs(c)>.999){const w=toPl(it.pl,P)[2];return {o:fromPl(it.pl,0,0,w),u:it.pl.u,v:c>0?it.pl.v:V.mul(it.pl.v,-1),n:c>0?it.pl.n:V.mul(it.pl.n,-1),host:it.id,hu:c<0};}}
 const ref=Math.abs(N[1])>.9?[1,0,0]:[0,1,0],u=V.norm(V.cross(ref,N)),v=V.cross(N,u);return {o:P.map(r1),u,v,n:N,host:it.id};}
let HOVER=null;
const LINE_T=t=>t==='mem'||t==='ln';
function hover(e){if(TOOL==='sel'||TOOL==='as'||!state.f3)return;let P=null;
 if(LINE_T(TOOL)&&DRAFT&&DRAFT.k===TOOL){P=memEnd(e);}
 else if(DRAFT&&['pp','ppx','boxh','dset'].includes(DRAFT.k)){return;}
 else{const pl=DRAFT?DRAFT.pl:(TOOL==='box'?workPlane():curPlane(e));if(!pl)return;const s=nearSnap(e);P=s||((()=>{const h=planeHit(e,pl);return h?(DRAFT&&DRAFT.k==='circ'?h:gridSnap(pl,h)):null;})());if(DRAFT)DRAFT.cur=P;}
 HOVER=P;preview();}
const FACE_T=t=>['rect','circ','poly','hole'].includes(t);
function faceUnder(e){const h=pickItem(e);if(!h)return null;const it=state.f3.items.find(i=>i.id===h.object.userData.id);if(!it)return null;if(it.k==='fc'){if(!it.pts&&!it.lc)return null;const fp=Object.assign(fcPlane(it),{host:it.id});return {h,it,fp};}if(!(it.k==='mem'||it.k==='ext'))return null;const fp=facePlane(h);return fp?{h,it,fp}:null;}
function curPlane(e){if(FACE_T(TOOL)){if(PLK)return PLK;const f=faceUnder(e);if(f)return f.fp;}return workPlane();}
// the face the pointer is on (drawing tools, hole, weld): the part lights up
function faceHov(e){if(DRAFT||!(FACE_T(TOOL)||TOOL==='weld'))return;const f=faceUnder(e);hovSet(f?f.it.id:null);}
// the far end of a line being drawn: along the axis the pointer leads along most, on the axis plane facing the viewer
function memEnd(e){const A=DRAFT.a,s=nearSnap(e);if(s&&V.len(V.sub(s,A))>1)return s;const TH=T(),dir=curCam().getWorldDirection(new TH.Vector3());let best=null;
 [[1,0,0],[0,1,0],[0,0,1]].forEach(n=>{const pl={o:A,n,u:[0,0,0],v:[0,0,0]},h=planeHit(e,pl);if(!h)return;const fac=Math.abs(dir.dot(new TH.Vector3(...n)));if(!best||fac>best.f)best={f:fac,h};});
 if(!best)return null;if(!AXL){if(!GRID)return best.h.map(r1);const g=GRID/5;return best.h.map(v=>Math.round(v/g)*g);}const d=V.sub(best.h,A);let ax=0;[0,1,2].forEach(i=>{if(Math.abs(d[i])>Math.abs(d[ax]))ax=i;});const L=GRID?Math.round(d[ax]/GRID)*GRID:Math.round(d[ax]);const B=A.slice();B[ax]+=L;return B;}
/* ---------- SketchUp-style core (item 197 stage A): faces that close by themselves, inference, push / pull of any face, move / copy with x5 and /5, tape measure guides, eraser ---------- */
const AXD=[[1,0,0],[0,1,0],[0,0,1]],AXCOL=[0xdc2626,0x2563eb,0x16a34a],AXNM=['ציר אדום','ציר כחול (גובה)','ציר ירוק (עומק)'];
const SKEY={KeyL:'ln',KeyR:'rect',KeyC:'circ',KeyP:'pp',KeyM:'mv',KeyT:'tape',KeyE:'er',KeyB:'as',KeyD:'dim',Space:'sel'};
let PLK=null,INF=null,TRK=null,LOCK=-1,LASTMV=null,INFC=null,INFK='';
// the point on the line (o, dir) nearest to the pointer's ray
function rayLine(e,o,dir){const r=rayAt(e),ro=[r.origin.x,r.origin.y,r.origin.z],rd=[r.direction.x,r.direction.y,r.direction.z],w=V.sub(o,ro),a=V.dot(dir,dir),b=V.dot(dir,rd),c=V.dot(rd,rd),d=V.dot(dir,w),f=V.dot(rd,w),den=a*c-b*b;if(Math.abs(den)<1e-9)return null;return V.add(o,V.mul(dir,(b*f-c*d)/den));}
function segRay(e,a,b){const d=V.sub(b,a),Q=rayLine(e,a,d);if(!Q)return null;const t=V.dot(V.sub(Q,a),d)/(V.dot(d,d)||1);return t<0||t>1?null:Q;}
function segX(a,b){const d1=V.sub(a[1],a[0]),d2=V.sub(b[1],b[0]),r=V.sub(a[0],b[0]),A=V.dot(d1,d1),B=V.dot(d1,d2),C=V.dot(d2,d2),D=V.dot(d1,r),E=V.dot(d2,r),den=A*C-B*B;if(Math.abs(den)<1e-9)return null;
 const s=(B*E-C*D)/den,t=(A*E-B*D)/den;if(s<0||s>1||t<0||t>1)return null;const P=V.add(a[0],V.mul(d1,s)),Q=V.add(b[0],V.mul(d2,t));return V.len(V.sub(P,Q))<.5?P:null;}
function nrmOf(pts){let n=[0,0,0];for(let i=0;i<pts.length;i++){const a=pts[i],b=pts[(i+1)%pts.length];n[0]+=(a[1]-b[1])*(a[2]+b[2]);n[1]+=(a[2]-b[2])*(a[0]+b[0]);n[2]+=(a[0]-b[0])*(a[1]+b[1]);}return V.len(n)<1e-9?[0,1,0]:V.norm(n);}
function fcPts(f){if(f.lc){const c=state.f3.items.find(i=>i.id===f.lc);if(!c)return [];return Array.from({length:48},(_,i)=>{const a=i/48*Math.PI*2;return fromPl(c.pl,c.x+c.r*Math.cos(a),c.y+c.r*Math.sin(a),0);});}return f.pts||[];}
function fcPlane(f){f={pts:fcPts(f)};const n=nrmOf(f.pts);let u=null;for(let i=1;i<f.pts.length&&!u;i++){const d=V.sub(f.pts[i],f.pts[0]);if(V.len(d)>.5)u=V.norm(V.sub(d,V.mul(n,V.dot(d,n))));}u=u||[1,0,0];return {o:f.pts[0],u,v:V.cross(n,u),n};}
function fcCenter(f){return V.mul(f.pts.reduce((a,p)=>V.add(a,p),[0,0,0]),1/f.pts.length);}
const segK=(a,b)=>[key(a),key(b)].sort().join('|');
// a member's section corners at both ends (on the mitre plane where it is mitred): real corners to snap to
function memCorners(m){const s=secOf(m.prof),off=ancOff(m),F=memFrame(m),L=V.len(V.sub(m.b,m.a));if(L<1)return [];let r=s.kp||s.o;if(r.length>12)r=[0,1,2,3].map(i=>r[Math.round(i*r.length/4)%r.length]);const out=[];
 [0,1].forEach(end=>{const c=endCut(m,end),cl=c?[V.dot(c,F.ex),V.dot(c,F.ey),V.dot(c,F.ez)]:null;r.forEach(([x0,y0])=>{const x=x0+off[0],y=y0+off[1];let z=0;if(cl&&Math.abs(cl[2])>.2)z=-(cl[0]*x+cl[1]*y)/cl[2];
  out.push(V.add(m.a,V.add(V.add(V.mul(F.ex,x),V.mul(F.ey,y)),V.mul(F.ez,end?L+z:z))));});});return out;}
function infData(){if(INFK===F3.built&&INFC)return INFC;const E=[],M=[],S=[];
 state.f3.items.forEach(it=>{if(LINE_T(it.k)){E.push([it.a,'קצה'],[it.b,'קצה']);M.push([V.mul(V.add(it.a,it.b),.5),'אמצע']);S.push([it.a,it.b,'על קו']);if(it.k==='mem'){const C=memCorners(it),h=C.length/2;C.forEach(P=>E.push([P,'פינת פרופיל']));for(let i=0;i<h;i++)S.push([C[i],C[i+h],'שפת פרופיל']);}}
  else if(CIRC_T(it.k)){E.push([fromPl(it.pl,it.x,it.y,0),'מרכז']);circPts(it).slice(1).forEach(P=>E.push([P,'רבע עיגול']));}
  else if(it.k==='ext'){const sh=shapeOf(it.s);sh.forEach(([u,v])=>{E.push([fromPl(it.pl,u,v,0),'פינה'],[fromPl(it.pl,u,v,+it.d||0),'פינה']);});const cu=sh.reduce((t,q)=>t+q[0],0)/sh.length,cv=sh.reduce((t,q)=>t+q[1],0)/sh.length;M.push([fromPl(it.pl,cu,cv,0),'מרכז'],[fromPl(it.pl,cu,cv,+it.d||0),'מרכז']);}
  else if(it.k==='fc'&&!it.lc&&it.pts)M.push([fcCenter(it),'מרכז פאה']);
  else if(it.k==='gp')E.push([it.p,'נקודת עזר']);else if(it.k==='gl')S.push([V.add(it.p,V.mul(it.d,-50000)),V.add(it.p,V.mul(it.d,50000)),'קו עזר']);else if(it.k==='drill')E.push([it.p,'מרכז קדח']);});
 E.push([[0,0,0],'ראשית']);AXD.forEach((d,i)=>S.push([V.mul(d,-50000),V.mul(d,50000),AXNM[i]]));
 S.filter(s=>s[2]==='קו עזר').forEach(g=>S.forEach(s=>{if(s===g)return;const X=segX(g,s);if(X)E.push([X,'הצטלבות']);}));
 INFC={E,M,S};INFK=F3.built;return INFC;}
function infAll(){const D=infData();if(!PLK)return D;const S=D.S.slice();state.f3.items.forEach(m=>{if(m.k!=='mem')return;const pa=V.sub(m.a,V.mul(PLK.n,V.dot(V.sub(m.a,PLK.o),PLK.n))),pb=V.sub(m.b,V.mul(PLK.n,V.dot(V.sub(m.b,PLK.o),PLK.n)));if(V.len(V.sub(pa,pb))>1)S.push([pa,pb,'ציר הפרופיל']);});return {E:D.E,M:D.M,S};}
// inference: what the pointer would snap to, with its name (SketchUp-style)
function infer(e,from){const R=matchMedia('(pointer:coarse)').matches?24:12,mx=e.clientX,my=e.clientY,sd=P=>{const [x,y]=project(P);return Math.hypot(x-mx,y-my);},D=infAll();
 if(LOCK>=0&&from){const Q=rayLine(e,from,AXD[LOCK]);if(!Q)return null;let X=null,bd=R;D.E.forEach(([P])=>{const d=sd(P);if(d<bd){bd=d;X=V.add(from,V.mul(AXD[LOCK],V.dot(V.sub(P,from),AXD[LOCK])));}});
  return {P:(X||Q).map(r1),kind:'ax',ax:LOCK,lab:AXNM[LOCK]+' (נעול)',from};}
 let b=null,bd=R;D.E.forEach(([P,l])=>{const d=sd(P);if(d<bd){bd=d;b={P,kind:'end',lab:l};}});if(b){TRK=b.P;return b;}
 bd=R;D.M.forEach(([P,l])=>{const d=sd(P);if(d<bd){bd=d;b={P,kind:'mid',lab:l};}});if(b){TRK=b.P;return b;}
 if(from){let best=null;AXD.forEach((dir,i)=>{if(PLK&&Math.abs(V.dot(dir,PLK.n))>.1)return;const Q=rayLine(e,from,dir);if(!Q||V.len(V.sub(Q,from))<.5)return;const d=sd(Q);if(d<R*1.5&&(!best||d<best.d))best={d,Q,i};});
  if(best){let P=best.Q,lab=AXNM[best.i],trk=null;if(TRK&&V.len(V.sub(TRK,from))>.5){const X=from.slice();X[best.i]=TRK[best.i];if(sd(X)<R*1.5){P=X;trk=TRK;lab+=' · מיושר לנקודה';}}
   if(!trk&&GRID){const g=Math.max(1,GRID/5),t=V.dot(V.sub(P,from),AXD[best.i]);P=V.add(from,V.mul(AXD[best.i],Math.round(t/g)*g));}return {P:P.map(r1),kind:'ax',ax:best.i,lab,from,trk};}}
 bd=R;D.S.forEach(s=>{const Q=segRay(e,s[0],s[1]);if(!Q)return;const d=sd(Q);if(d<bd){bd=d;b={P:Q.map(r1),kind:'edge',lab:s[2],seg:s};}});if(b)return b;
 if(PLK){const h=planeHit(e,PLK);if(h)return {P:gridSnap(PLK,h),kind:'plane',lab:''};}
 const h=pickItem(e);if(h)return {P:[h.point.x,h.point.y,h.point.z].map(r1),kind:'face',lab:'על פאה',id:h.object.userData.id};return null;}
function inferP(e,from){const r=infer(e,from);if(r)return r;if(from){const keep=DRAFT;DRAFT=Object.assign({},DRAFT||{},{a:from});let P=null;try{P=memEnd(e);}finally{DRAFT=keep;}return P?{P,kind:'free',lab:''}:null;}
 const pl=PLK||workPlane(),h=planeHit(e,pl);return h?{P:gridSnap(pl,h),kind:'grid',lab:''}:null;}
function infDraw(){if(!INF||!helpers)return;const TH=T(),c={end:0x16a34a,mid:0x06b6d4,edge:0xdc2626,face:0x2563eb}[INF.kind]||(INF.kind==='ax'?AXCOL[INF.ax]:0xf59e0b);
 const s=new TH.Mesh(new TH.SphereGeometry(pxW(INF.kind==='end'?6:4.5),12,8),new TH.MeshBasicMaterial({color:c,depthTest:false}));s.userData.own=1;s.position.set(...INF.P);s.renderOrder=11;helpers.add(s);
 const ln=(a,b,col,dash)=>{const g=new TH.BufferGeometry().setFromPoints([new TH.Vector3(...a),new TH.Vector3(...b)]),m=dash?new TH.LineDashedMaterial({color:col,dashSize:pxW(6),gapSize:pxW(5),depthTest:false}):new TH.LineBasicMaterial({color:col,depthTest:false}),l=new TH.Line(g,m);if(dash)l.computeLineDistances();l.userData.own=1;l.renderOrder=10;helpers.add(l);};
 if(INF.kind==='ax'&&INF.from)ln(INF.from,INF.P,AXCOL[INF.ax]);if(INF.trk)ln(INF.trk,INF.P,0x6b7280,1);
 if(INF.lab){const B=vBasis(camS.th,camS.ph);label(V.add(INF.P,V.add(V.mul(B.u,pxW(18)),V.mul(B.r,pxW(14)))),INF.lab,'env');}}
// a line's far end (SketchUp: inference; with 90° on, a free point is pulled onto the axis it leads along)
function lineTarget(e,from){const r=infer(e,from);if(r)return r;return inferP(e,from);}
// faces: a closed planar loop of lines makes one by itself
function autoFaces(it){const lp=findLoop(it);if(!lp||lp.pts.length<3)return 0;const k=lp.pts.map(key).sort().join('|');if(state.f3.items.some(f=>f.k==='fc'&&f.pts.map(key).sort().join('|')===k))return 0;state.f3.items.push({id:uid(),k:'fc',pts:lp.pts.map(P=>P.map(r1))});return 1;}
function skLine(k,a,b){const it={id:uid(),k,a:a.map(r1),b:b.map(r1)};if(k==='mem')Object.assign(it,{prof:PROFK,roll:0,anc:'c'});state.f3.items.push(it);const nf=k==='ln'?autoFaces(it):0,s0=DRAFT&&DRAFT.s;
 if(k==='mem'){MS=new Set([it.id]);SEL=it.id;}const closed=!!(s0&&key(b)===key(s0));DRAFT=closed?null:{k,a:it.b,s:s0||a};LOCK=-1;if(closed){INF=null;showLen(false);}save();
 msg(nf?'נוצרה פאה — משוך אותה (P), או המשך לצייר':closed?'':(k==='ln'?'המשך: נקודה הבאה, או הקלד אורך · Esc מסיים':''));return it;}
function addEdge(a,b){const k=segK(a,b);if(state.f3.items.some(i=>LINE_T(i.k)&&segK(i.a,i.b)===k))return;state.f3.items.push({id:uid(),k:'ln',a:a.map(r1),b:b.map(r1)});}
function moveVerts(keys,d){const mv=P=>keys.has(key(P))?V.add(P,d).map(r1):P;state.f3.items.forEach(it=>{if(LINE_T(it.k)||it.k==='dim'){it.a=mv(it.a);it.b=mv(it.b);}else if(it.k==='fc'&&it.pts){it.pts=it.pts.map(mv);if(it.holes)it.holes=it.holes.map(h=>h.map(mv));}});}
// push / pull a face: a face that caps a body moves (the body grows), a loose face is pulled into a body
function pfApply(f,t,n){DRAFT=null;showLen(false);INF=null;if(Math.abs(t)<.5){preview();return;}const f3=state.f3,d=V.mul(n,t);
 if(f.lc){const lc=f3.items.find(i=>i.id===f.lc);if(!lc){preview();return;}if(f3.items.some(i=>i.k==='sf'&&(i.c0===f.lc||i.c1===f.lc))){lc.pl=Object.assign({},lc.pl,{o:V.add(lc.pl.o,d).map(r1)});save();msg('הגליל הוארך');return;}
  const lc2=JSON.parse(JSON.stringify(lc));lc2.id=uid();lc2.pl.o=V.add(lc.pl.o,d).map(r1);f3.items.push(lc2,{id:uid(),k:'fc',lc:lc2.id},{id:uid(),k:'sf',c0:lc.id,c1:lc2.id});if(f.in)f3.items=f3.items.filter(i=>i!==f);save();msg('נוצר גליל — אפשר למשוך את המכסה שלו');return;}
 const cnt={};f3.items.forEach(o=>{if(o.k!=='fc'||o===f)return;o.pts.forEach((P,i)=>{const k=segK(P,o.pts[(i+1)%o.pts.length]);cnt[k]=(cnt[k]||0)+1;});});const L=f.pts.length;
 if(f.pts.every((P,i)=>cnt[segK(P,f.pts[(i+1)%L])])){moveVerts(new Set(f.pts.map(key)),d);save();msg('הפאה זזה — הגוף השתנה. אפשר למשוך כל פאה');return;}
 const top=f.pts.map(P=>V.add(P,d).map(r1));for(let i=0;i<L;i++){const a=f.pts[i],b=f.pts[(i+1)%L],a2=top[i],b2=top[(i+1)%L];addEdge(a2,b2);addEdge(a,a2);f3.items.push({id:uid(),k:'fc',pts:[a,b,b2,a2].map(P=>P.map(r1))});}
 if(f.in)f3.items=f3.items.filter(i=>i!==f);f3.items.push({id:uid(),k:'fc',pts:top});save();msg('נמשך לגוף — אפשר למשוך כל פאה שלו, להזיז (M) או לסמן לברזל (B)');}
function cloneTo(src,d){const map={},ids=[];src.forEach(s=>{map[s.id]=uid();});src.forEach(s=>{const c=JSON.parse(JSON.stringify(s));c.id=map[s.id];if(c.on&&map[c.on])c.on=map[c.on];if(c.lc&&map[c.lc])c.lc=map[c.lc];if(c.c0&&map[c.c0])c.c0=map[c.c0];if(c.c1&&map[c.c1])c.c1=map[c.c1];moveItem(c,d);state.f3.items.push(c);ids.push(c.id);});return ids;}
function mvApply(d){const D=DRAFT;DRAFT=null;showLen(false);INF=null;LOCK=-1;if(V.len(d)<.5){preview();return;}const src=selWithKids();if(!src.length){preview();return;}
 if(D&&D.copy){const ids=cloneTo(src,d);LASTMV={src:src.map(s=>s.id),d,made:ids};MS=new Set(ids.filter(id=>{const i=state.f3.items.find(x=>x.id===id);return i&&!i.on;}));save();
  DRAFT={k:'mvarr'};showLen(true,'','x5 / ‎/5',true);msg('הועתק — הקלד x5 לעוד עותקים באותו מרחק, או ‎/5 לחלוקה שווה, ו-Enter (או המשך לעבוד)');return;}
 const keys=new Set();src.forEach(it=>{if(LINE_T(it.k)||it.k==='dim'){keys.add(key(it.a));keys.add(key(it.b));}else if(it.k==='fc'&&it.pts)it.pts.forEach(P=>keys.add(key(P)));});moveVerts(keys,d);
 src.forEach(it=>{if(!(LINE_T(it.k)||it.k==='dim'||(it.k==='fc'&&it.pts)))moveItem(it,d);});LASTMV=null;save();msg('הוזז');}
function mvArray(raw){const L=LASTMV;DRAFT=null;showLen(false);if(!L){preview();return;}const s=String(raw).trim().replace(/\s/g,''),mm=s.match(/^(?:[x*×](\d+)|(\d+)[x*×])$/i),dv=s.match(/^\/(\d+)$/);if(!mm&&!dv){msg('הקלד למשל x5 או ‎/5');return;}
 const src=state.f3.items.filter(i=>L.src.includes(i.id));if(!src.length)return;const gone=new Set(L.made);state.f3.items=state.f3.items.filter(i=>!gone.has(i.id));let made=[];
 if(mm){const n=Math.max(1,Math.min(200,+(mm[1]||mm[2])));for(let k=1;k<=n;k++)made=made.concat(cloneTo(src,V.mul(L.d,k)));msg(`${n} עותקים`);}
 else{const n=Math.max(1,Math.min(200,+dv[1]));for(let k=1;k<=n;k++)made=made.concat(cloneTo(src,V.mul(L.d,k/n)));msg(`חולק ל-${n}`);}
 L.made=made;MS=new Set();save();}
function mvGhost(d,line){selWithKids().forEach(it=>{if(LINE_T(it.k)||it.k==='dim')line([V.add(it.a,d),V.add(it.b,d)]);else if(it.k==='fc'){const p=fcPts(it);if(p.length)line([...p,p[0]].map(P=>V.add(P,d)));}else{const P=keyPts(it);if(P.length>1)line(P.map(Q=>V.add(Q,d)));}});}
// tape measure: from a line — a guide line parallel to it at a distance; from a point — a guide point at a distance
function tapeGuide(D){const [a,b]=D.seg,dir=V.norm(V.sub(b,a)),Q=D.cur,F=V.add(a,V.mul(dir,V.dot(V.sub(Q,a),dir)));return {p:Q,f:F,d:dir,off:V.len(V.sub(Q,F))};}
function tapeApply(D,v){const f3=state.f3;if(D.seg){const g=tapeGuide(D);if(g.off<.5&&v==null){msg('הזז את העכבר הצידה מהקו');return;}const off=g.off>.5?V.norm(V.sub(g.p,g.f)):null;if(v!=null&&!off){msg('הזז את העכבר לצד שבו רוצים את הקו, ואז הקלד');return;}
  const p=v!=null?V.add(g.f,V.mul(off,v)):g.p;f3.items.push({id:uid(),k:'gl',p:p.map(r1),d:g.d});}
 else{const dv=V.sub(D.cur||D.p0,D.p0);if(V.len(dv)<.5){msg('בחר כיוון');return;}const p=v!=null?V.add(D.p0,V.mul(V.norm(dv),v)):D.cur;f3.items.push({id:uid(),k:'gp',p:p.map(r1)});}
 DRAFT=null;showLen(false);INF=null;save();msg('נוסף קו / נקודת עזר — מחיקה: "מחק קווי עזר"');}
function eraseIds(ids){const f3=state.f3,del=new Set(ids);f3.items.forEach(it=>{if(!del.has(it.id))return;if(LINE_T(it.k)){const k=segK(it.a,it.b);f3.items.forEach(f=>{if(f.k==='fc'&&f.pts&&f.pts.some((P,i)=>segK(P,f.pts[(i+1)%f.pts.length])===k))del.add(f.id);});}
  if(it.k==='lc')f3.items.forEach(o=>{if((o.k==='fc'&&o.lc===it.id)||(o.k==='sf'&&(o.c0===it.id||o.c1===it.id)))del.add(o.id);});});
 f3.items=f3.items.filter(i=>!del.has(i.id)&&!del.has(i.on));MS=new Set([...MS].filter(x=>!del.has(x)));SEL=MS.size?[...MS].pop():null;save();msg(del.size>1?`נמחקו ${del.size}`:'נמחק');}
function fcGeom(f){const TH=T(),pts=fcPts(f);if(pts.length<3)return null;const pl=fcPlane(f),v2=P=>{const q=toPl(pl,P);return new TH.Vector2(q[0],q[1]);},c=pts.map(v2),hs=(f.holes||[]).map(h=>h.map(v2)),tri=TH.ShapeUtils.triangulateShape(c,hs),pos=[];pts.forEach(P=>pos.push(...P));(f.holes||[]).forEach(h=>h.forEach(P=>pos.push(...P)));
 const g=new TH.BufferGeometry();g.setAttribute('position',new TH.Float32BufferAttribute(pos,3));g.setIndex(tri.flat());g.computeVertexNormals();return g;}
function sfGeom(it){const f3=state.f3,a=f3.items.find(i=>i.id===it.c0),b=f3.items.find(i=>i.id===it.c1);if(!a||!b)return null;const TH=T(),N=48,pos=[],idx=[];
 [a,b].forEach(c=>{for(let i=0;i<=N;i++){const t=i/N*Math.PI*2;pos.push(...fromPl(c.pl,c.x+c.r*Math.cos(t),c.y+c.r*Math.sin(t),0));}});for(let i=0;i<N;i++){const p=i,q=i+1,r=i+N+1,s=i+N+2;idx.push(p,q,s,p,s,r);}
 const g=new TH.BufferGeometry();g.setAttribute('position',new TH.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;}
// the face on screen: front light, back blue-grey (SketchUp), hidden once all its edges are steel
function memSegs(){const s=new Set();state.f3.items.forEach(i=>{if(i.k==='mem')s.add(segK(i.a,i.b));});return s;}
function skHover(e){if(!state.f3)return false;
 if(LINE_T(TOOL)){const from=DRAFT&&DRAFT.k===TOOL?DRAFT.a:null;INF=lineTarget(e,from);HOVER=INF?INF.P:null;preview();return true;}
 if(TOOL==='pp'&&DRAFT&&DRAFT.k==='pf'){const D=DRAFT,s=infer(e,null);let t;if(s&&(s.kind==='end'||s.kind==='mid')){t=V.dot(V.sub(s.P,D.o),D.n);INF=s;}else{INF=null;const Q=rayLine(e,D.o,D.n);if(!Q)return true;t=V.dot(V.sub(Q,D.o),D.n);const g=GRID?Math.max(1,GRID/5):1;t=Math.round(t/g)*g;}
  D.t=Math.round(t*10)/10;HOVER=null;const LI=ui.querySelector('[data-c=len]');if(document.activeElement!==LI)LI.value=Math.abs(D.t)?Math.round(D.t):'';preview();return true;}
 if(TOOL==='mv'||TOOL==='cp'){if(DRAFT&&DRAFT.k==='mvarr')return true;const from=DRAFT&&DRAFT.k==='mv'?DRAFT.base:null;INF=inferP(e,from);HOVER=INF?INF.P:null;if(DRAFT&&DRAFT.k==='mv')DRAFT.cur=HOVER;preview();return true;}
 if(TOOL==='tape'){const from=DRAFT&&DRAFT.k==='tp'&&!DRAFT.seg?DRAFT.p0:null;INF=inferP(e,from);HOVER=INF?INF.P:null;if(DRAFT&&DRAFT.k==='tp')DRAFT.cur=HOVER;preview();return true;}
 if(TOOL==='er'){INF=null;if(e.pointerType==='mouse')hovSet(pickAny(e)||null);return true;}
 if(TOOL==='pp'&&!DRAFT){INF=null;if(e.pointerType==='mouse'){const h=pickItem(e),it=h&&state.f3.items.find(i=>i.id===h.object.userData.id);hovSet(it&&(it.k==='fc'||it.k==='ext')?it.id:null);preview();msg(it&&it.k==='fc'?'לחץ כדי למשוך את הפאה המסומנת':hintOf('pp'));}return true;}
 INF=null;return false;}
function skClick(e){const f3=state.f3;
 if(TOOL==='pp'){if(DRAFT&&DRAFT.k==='pf'){pfApply(DRAFT.f,DRAFT.t||0,DRAFT.n);return true;}if(DRAFT)return false;const h=pickItem(e),it=h&&f3.items.find(i=>i.id===h.object.userData.id);if(!it||it.k!=='fc')return false;
  let n=it.lc?(()=>{const c=f3.items.find(i=>i.id===it.lc);return c?c.pl.n:[0,1,0];})():nrmOf(it.pts);const dir=curCam().getWorldDirection(new (T().Vector3)());if(V.dot(n,[dir.x,dir.y,dir.z])>0)n=V.mul(n,-1);
  DRAFT={k:'pf',f:it,o:[h.point.x,h.point.y,h.point.z],n,t:0};hovSet(null);showLen(true,'','מרחק מ״מ (מינוס = פנימה)');msg('משיכה: הזז את העכבר ולחץ, או הקלד מרחק ו-Enter');return true;}
 if(TOOL==='mv'||TOOL==='cp'){if(DRAFT&&DRAFT.k==='mvarr'){DRAFT=null;showLen(false);}if(DRAFT&&DRAFT.k==='mv'){if(DRAFT.cur)mvApply(V.sub(DRAFT.cur,DRAFT.base));return true;}
  if(!MS.size){const id=pickAny(e);if(!id){msg('בחר קודם מה להזיז (לחיצה על חלק, או מלבן בחירה בכלי הבחירה) ואז נקודת בסיס');return true;}setSel([id]);msg('נבחר — עכשיו לחץ נקודת בסיס');return true;}
  const s=inferP(e,null);if(!s)return true;DRAFT={k:'mv',base:s.P,cur:null,copy:TOOL==='cp'||!!(e.ctrlKey||e.metaKey)};showLen(true,'','מרחק מ״מ');msg('בחר נקודת יעד — או הקלד מרחק ו-Enter');return true;}
 if(TOOL==='tape'){if(DRAFT&&DRAFT.k==='tp'){if(DRAFT.cur)tapeApply(DRAFT,null);return true;}const s=inferP(e,null);if(!s)return true;DRAFT={k:'tp',p0:s.P,seg:s.kind==='edge'?s.seg:null,cur:null};showLen(true,'','מרחק מ״מ');
  msg(DRAFT.seg?'קו עזר מקביל: הזז לצד והקלק, או הקלד מרחק':'נקודת עזר: בחר כיוון והקלק, או הקלד מרחק');return true;}
 if(TOOL==='er'){const id=pickAny(e);if(!id){msg(hintOf('er'));return true;}eraseIds([id]);return true;}
 if(LINE_T(TOOL)){const from=DRAFT&&DRAFT.k===TOOL?DRAFT.a:null,s=lineTarget(e,from);if(!s)return true;if(!from){if(s.kind==='face'&&!PLK){const h=pickItem(e),fp=h&&facePlane(h);if(fp){PLK=Object.assign(fp,{o:s.P});msg('המשטח ננעל — הקווים יישארו עליו (Esc משחרר)');}}DRAFT={k:TOOL,a:s.P,s:s.P};showLen(true);msg(TOOL==='ln'?'קו: נקודה הבאה — לחיצה, או הקלד אורך ו-Enter (חיצים נועלים ציר)':'בחר את סוף הפרופיל — לחיצה, או הקלד אורך');return true;}
  if(V.len(V.sub(s.P,from))<1)return true;skLine(TOOL,from,s.P);return true;}
 return false;}
/* ---------- live dimensions (item 185): the part's own sizes in orange, distances to its surroundings in blue (dashed) ---------- */
const LBLC=new Map();
function lblMat(t,kind){const k=kind+'|'+t;let m=LBLC.get(k);if(m)return m;const TH=T(),c=document.createElement('canvas'),g=c.getContext('2d'),F='700 38px Arial';g.font=F;const w=Math.ceil(g.measureText(t).width)+22;c.width=w;c.height=54;g.font=F;
 const C=kind==='env'?'#1d4ed8':'#c2410c';g.textBaseline='middle';g.lineJoin='round';g.lineWidth=9;g.strokeStyle='rgba(238,241,244,.95)';g.strokeText(t,11,28);g.fillStyle=C;g.fillText(t,11,28);
 m={mat:new TH.SpriteMaterial({map:new TH.CanvasTexture(c),depthTest:false}),a:w/54};LBLC.set(k,m);if(LBLC.size>300){const f=LBLC.keys().next().value,o=LBLC.get(f);LBLC.delete(f);o.mat.map.dispose();o.mat.dispose();}return m;}
const fmt=d=>String(Math.round(d));
function label(P,t,kind,dd){const TH=T(),m=lblMat(t,kind),s=new TH.Sprite(m.mat),h=LBLH();s.scale.set(m.a*h,h,1);s.position.set(...P);s.renderOrder=12;s.userData.la=m.a;if(dd)s.userData.dd=dd;helpers.add(s);}
function dline(a,b){const TH=T(),g=new TH.BufferGeometry().setFromPoints([new TH.Vector3(...a),new TH.Vector3(...b)]),m=new TH.LineDashedMaterial({color:0x2563eb,dashSize:pxW(6),gapSize:pxW(4),depthTest:false}),l=new TH.Line(g,m);l.computeLineDistances();l.renderOrder=11;l.userData.own=1;helpers.add(l);}
function nearOther(P,ex,skip){let best=null,bd=Infinity;snapPts(ex).forEach(N=>{if(skip&&skip.some(q=>V.len(V.sub(q,N))<.5))return;const d=V.len(V.sub(N,P));if(d>.5&&d<bd){bd=d;best=N;}});return best?{N:best,d:bd}:null;}
// a point's distance to the nearest point of another part and its height over the floor
// the nearest thing straight along ±X / ±Z from P: a part's surface (ray) or an outline point in line with it
function nearAx(P,ex,skip){const TH=T(),out=[],objs=root.children.filter(o=>o.isMesh&&o.userData.id&&!(ex&&ex.has&&ex.has(o.userData.id))&&o.visible),rc=new TH.Raycaster();
 [[1,0,0],[0,0,1]].forEach(ax=>{let best=null;[1,-1].forEach(sg=>{const d=V.mul(ax,sg);rc.set(new TH.Vector3(...V.add(P,V.mul(d,.6))),new TH.Vector3(...d));rc.far=6000;const h=rc.intersectObjects(objs,false)[0];if(h&&h.distance>.5){const N=[h.point.x,h.point.y,h.point.z];if(!best||h.distance<best.d)best={N,d:h.distance+.6};}
  snapPts(ex).forEach(N=>{if(skip&&skip.some(q=>V.len(V.sub(q,N))<.5))return;const w=V.sub(N,P),t=V.dot(w,d);if(t<1)return;if(V.len(V.sub(w,V.mul(d,t)))>.6)return;if(!best||t<best.d)best={N:V.add(P,V.mul(d,t)),d:t};});});if(best)out.push(best);});return out;}
function envAt(P,ex,skip,click){const nbs=root?nearAx(P,ex,skip):[];nbs.forEach(nb=>{dline(P,nb.N);label(V.mul(V.add(P,nb.N),.5),fmt(nb.d),'env',click?{kind:'near',P,N:nb.N,v:nb.d}:null);});
 if(P[1]>1){const F=[P[0],0,P[2]];dline(P,F);label(V.mul(V.add(P,F),.5),fmt(P[1]),'env',click?{kind:'floor',P,v:P[1]}:null);}}
function skLabels(pl,sk,off){if(!sk)return;const w=off||0;if(sk.t==='rect'){label(fromPl(pl,sk.x+sk.w/2,sk.y,w),fmt(sk.w),'own');label(fromPl(pl,sk.x+sk.w,sk.y+sk.h/2,w),fmt(sk.h),'own');}
 else if(sk.t==='circ')label(fromPl(pl,sk.x,sk.y,w),'Ø'+fmt(sk.r*2),'own');}
function boxPts(pl,r,H){const c=[[r.x,r.y],[r.x+r.w,r.y],[r.x+r.w,r.y+r.h],[r.x,r.y+r.h]],B=c.map(([u,v])=>fromPl(pl,u,v,0)),Tp=c.map(([u,v])=>fromPl(pl,u,v,H));return {B,Tp};}
function boxSegs(pl,r,H){const {B,Tp}=boxPts(pl,r,H),S=[];for(let i=0;i<4;i++){S.push([B[i],B[(i+1)%4]],[Tp[i],Tp[(i+1)%4]],[B[i],Tp[i]]);}return S;}
function preview(){if(!helpers)return;const TH=T(),M=mats();while(helpers.children.length){const o=helpers.children.pop();if(o.geometry)o.geometry.dispose();if(o.userData.own&&o.material)o.material.dispose();}
 const dot=P=>{const s=new TH.Mesh(new TH.SphereGeometry(camS.dist/260,12,8),new TH.MeshBasicMaterial({color:0xf59e0b,depthTest:false}));s.userData.own=1;s.position.set(...P);s.renderOrder=9;helpers.add(s);};
 const line=(pts)=>{const l=new TH.Line(new TH.BufferGeometry().setFromPoints(pts.map(p=>new TH.Vector3(...p))),M.dline);l.renderOrder=9;helpers.add(l);};
 const D=DRAFT;if(INF)infDraw();else if(HOVER&&!(D&&['pp','ppx','boxh','dset'].includes(D.k)))dot(HOVER);
 if(PLK){const g=new TH.PlaneGeometry(6000,6000),q=new TH.Quaternion().setFromUnitVectors(new TH.Vector3(0,0,1),new TH.Vector3(...PLK.n));g.applyQuaternion(q);g.translate(...PLK.o);const m=new TH.Mesh(g,new TH.MeshBasicMaterial({color:0x2563eb,transparent:true,opacity:.07,side:TH.DoubleSide,depthWrite:false}));m.userData.own=1;m.raycast=()=>{};helpers.add(m);}
 if(!D&&TOOL==='pp'&&HOVID){const f=state.f3.items.find(i=>i.id===HOVID);if(f&&f.k==='fc'){const P=fcPts(f);if(P.length)line([...P,P[0]]);}}
 if(D&&D.k==='pf'&&Math.abs(D.t||0)>.5){const P=fcPts(D.f),d=V.mul(D.n,D.t),pos=[],idx=[],L=P.length;P.forEach(Q=>pos.push(...Q));P.forEach(Q=>pos.push(...V.add(Q,d)));for(let i=0;i<L;i++){const j=(i+1)%L;idx.push(i,j,L+j,i,L+j,L+i);}
  const top=TH.ShapeUtils.triangulateShape(P.map(Q=>{const q=toPl(fcPlane(D.f),Q);return new TH.Vector2(q[0],q[1]);}),[]);top.forEach(t=>idx.push(L+t[0],L+t[1],L+t[2]));const g=new TH.BufferGeometry();g.setAttribute('position',new TH.Float32BufferAttribute(pos,3));g.setIndex(idx);const gm=new TH.Mesh(g,M.draft);gm.renderOrder=8;helpers.add(gm);}
 if(D&&D.k==='pf'){const P=fcPts(D.f),d=V.mul(D.n,D.t||0);if(P.length){line([...P,P[0]].map(Q=>V.add(Q,d)));P.forEach((Q,i)=>{if(P.length<10||i%6===0)line([Q,V.add(Q,d)]);});label(V.add(fcCenter({pts:P}),d),fmt(Math.abs(D.t||0)),'own');}msg('משיכה: '+Math.round(D.t||0)+' מ״מ — לחיצה מאשרת, או הקלד מרחק ו-Enter (מינוס = פנימה)');}
 if(D&&D.k==='mv'&&D.cur){const d=V.sub(D.cur,D.base);mvGhost(d,line);line([D.base,D.cur]);if(V.len(d)>.5)label(V.mul(V.add(D.base,D.cur),.5),fmt(V.len(d)),'own');}
 if(D&&D.k==='tp'&&D.cur){if(D.seg){const g=tapeGuide(D);line([V.add(g.p,V.mul(g.d,-3000)),V.add(g.p,V.mul(g.d,3000))]);line([g.f,g.p]);if(g.off>.5)label(V.mul(V.add(g.f,g.p),.5),fmt(g.off),'own');}else{line([D.p0,D.cur]);label(V.mul(V.add(D.p0,D.cur),.5),fmt(V.len(V.sub(D.cur,D.p0))),'own');}}
 if(D&&LINE_T(D.k)&&HOVER&&!INF){line([D.a,HOVER]);const L=V.len(V.sub(HOVER,D.a));if(L>.5)label(V.mul(V.add(D.a,HOVER),.5),fmt(L),'own');envAt(HOVER,null,[D.a]);msg(`${D.k==='ln'?'קו מתאר':'פרופיל'}: ${Math.round(L)} מ״מ — לחיצה מניחה, או הקלד אורך ו-Enter · Esc מסיים`);}
 else if(D&&LINE_T(D.k)&&HOVER){const L=V.len(V.sub(HOVER,D.a));if(L>.5)label(V.mul(V.add(D.a,HOVER),.5),fmt(L),'own');msg(`${D.k==='ln'?'קו':'פרופיל'}: ${Math.round(L)} מ״מ — לחיצה מניחה, או הקלד אורך ו-Enter · חיצים נועלים ציר · Esc מסיים`);}
 else if(D&&D.k==='dim'&&HOVER){line([D.a,HOVER]);label(V.mul(V.add(D.a,HOVER),.5),fmt(V.len(V.sub(HOVER,D.a))),'own');}
 else if(D&&['rect','circ','poly','box'].includes(D.k)){const sk=draftSketch();if(sk){const ring=shapeOf(sk).map(([u,v])=>fromPl(D.pl,u,v,.5));line([...ring,ring[0]]);skLabels(D.pl,sk,.5);
   if(sk.t==='poly'&&D.cur&&D.pts.length){const a=D.pts[D.pts.length-1];label(V.mul(V.add(a,D.cur),.5),fmt(V.len(V.sub(D.cur,a))),'own');}}
  if(D.cur)envAt(D.cur,null,null);else if(HOVER)envAt(HOVER,null,null);}
 else if(!D&&HOVER&&TOOL!=='sel'&&!INF)envAt(HOVER,null,null);
 if(D&&D.k==='boxh'){const H=+D.h||0;boxSegs(D.pl,D.r,H).forEach(s=>line(s));skLabels(D.pl,D.r,0);const {B,Tp}=boxPts(D.pl,D.r,H);label(V.mul(V.add(B[1],Tp[1]),.5),fmt(H),'own');}
 if(D&&D.k==='pp'){const e={s:D.s,pl:D.pl,d:D.d*D.sign,holes:[]};const g=extGeom(e);const m=new TH.Mesh(g,M.draft);m.renderOrder=8;helpers.add(m);
  const r=shapeOf(D.s),cu=r.reduce((t,p)=>t+p[0],0)/r.length,cv=r.reduce((t,p)=>t+p[1],0)/r.length;label(fromPl(D.pl,cu,cv,D.d*D.sign),fmt(D.d),'own');}
 if(!D&&MS.size)selDims();
 draw();}
// a selection's own sizes (tap to type a new one) and its nearest distance / height (tap to type a distance: the selection moves)
// a drawing-style dimension: extension lines out from a / b, the dimension line between them with end ticks, the number in the middle
function secHalf(it){if(it.k!=='mem')return 0;const p=PROF[it.prof],d=p&&p.d||{};return Math.max(d.D||0,d.B||0,d.H||0,d.a||0,d.h||0,d.b||0)/2;}
function offDir(ax){const c=curCam();c.updateMatrixWorld();const m=c.matrixWorld.elements,up=[m[4],m[5],m[6]],rt=[m[0],m[1],m[2]],a=V.norm(ax);
 let o=V.sub(up,V.mul(a,V.dot(up,a)));if(V.len(o)<.3)o=V.sub(rt,V.mul(a,V.dot(rt,a)));return V.norm(o);}
function dimLine(A,B,o,t,dd){const TH=T(),a2=V.add(A,o),b2=V.add(B,o),ax=V.norm(V.sub(B,A)),tk=pxW(5),k1=V.mul(V.norm(V.add(V.norm(o),ax)),tk),k2=V.mul(V.norm(V.sub(V.norm(o),ax)),tk);
 const segs=[[V.add(A,V.mul(V.norm(o),pxW(3))),V.add(a2,V.mul(V.norm(o),pxW(4)))],[V.add(B,V.mul(V.norm(o),pxW(3))),V.add(b2,V.mul(V.norm(o),pxW(4)))],[a2,b2],[V.sub(a2,k1),V.add(a2,k1)],[V.sub(b2,k1),V.add(b2,k1)]];
 const g=new TH.BufferGeometry().setFromPoints(segs.flat().map(q=>new TH.Vector3(...q))),l=new TH.LineSegments(g,new TH.LineBasicMaterial({color:0xd97706,depthTest:false}));l.renderOrder=11;l.userData.own=1;helpers.add(l);
 label(V.mul(V.add(a2,b2),.5),t,'own',dd);}
function selDims(){const its=selItems();if(!its.length||its.length>40)return;
 if(its.length<=3)its.forEach(it=>{if(it.k==='drill'){label(V.add(it.p,V.mul(it.n,-pxW(14))),'Ø'+fmt(it.r*2),'own');const m=state.f3.items.find(i=>i.id===it.on);
   if(m&&m.k==='mem'){const ez=V.norm(V.sub(m.b,m.a)),t=V.dot(V.sub(it.p,m.a),ez),A=V.sub(it.p,V.mul(ez,t));if(t>1)dimLine(A,it.p,V.mul(it.n,-pxW(26)),fmt(t));}return;}
  if(it.k==='weld'){const p=weldPts(it);if(p)label(p[0],'a'+it.sz+' · '+WTY[it.ty]+' · '+weldLen(it)+' מ״מ','own');return;}
  if(CIRC_T(it.k)){const A=fromPl(it.pl,it.x-it.r,it.y,0),B=fromPl(it.pl,it.x+it.r,it.y,0);dimLine(A,B,V.mul(it.pl.v,-(it.r+pxW(22))),'Ø'+fmt(it.r*2));if(it.k==='ring'&&PROF[it.prof])label(fromPl(it.pl,it.x,it.y,0),PROF[it.prof].n,'env');return;}
  if(LINE_T(it.k)){const L=V.len(V.sub(it.b,it.a));if(L<1)return;const o=V.mul(offDir(V.sub(it.b,it.a)),secHalf(it)+pxW(22));dimLine(it.a,it.b,o,fmt(L),{kind:'len',id:it.id,v:L});
   if(it.k==='mem'&&its.length<=4&&PROF[it.prof])label(V.add(V.mul(V.add(it.a,it.b),.5),V.mul(o,-1)),PROF[it.prof].n,'env');}
  else if(it.k==='ext'){const r=shapeOf(it.s),cu=r.reduce((t,p)=>t+p[0],0)/r.length,cv=r.reduce((t,p)=>t+p[1],0)/r.length;label(fromPl(it.pl,cu,cv,+it.d||0),'t='+fmt(Math.abs(+it.d)),'own',{kind:'thk',id:it.id,v:Math.abs(+it.d)});
   if(it.s.t!=='poly')skLabels(it.pl,it.s,+it.d||0);}});
 const ex=new Set(MS);state.f3.items.forEach(i=>{if(i.on&&MS.has(i.on))ex.add(i.id);});const own=its.flatMap(keyPts);if(!own.length)return;
 if(its.length>1){const mn=[0,1,2].map(i=>Math.min(...own.map(q=>q[i]))),mx=[0,1,2].map(i=>Math.max(...own.map(q=>q[i]))),g=pxW(46);
  [0,2,1].forEach(i=>{const L=mx[i]-mn[i];if(L<1)return;const A=mn.slice(),B=mn.slice();B[i]=mx[i];dimLine(A,B,V.mul(offDir(V.sub(B,A)),-g),fmt(L));});}
 const bx=[null,null];own.forEach(P=>{nearAx(P,ex).forEach(nb=>{const i=Math.abs(nb.N[0]-P[0])>.5?0:1;if(!bx[i]||nb.d<bx[i].d)bx[i]={P,N:nb.N,d:nb.d};});});
 bx.forEach(best=>{if(best){dline(best.P,best.N);label(V.mul(V.add(best.P,best.N),.5),fmt(best.d),'env',{kind:'near',P:best.P,N:best.N,v:best.d});}});
 const lo=own.reduce((a,p)=>p[1]<a[1]?p:a,own[0]);if(lo[1]>1){const F=[lo[0],0,lo[2]];dline(lo,F);label(V.mul(V.add(lo,F),.5),fmt(lo[1]),'env',{kind:'floor',P:lo,v:lo[1]});}}
function pickDD(e){ray.setFromCamera(ndc(e),curCam());const hs=ray.intersectObjects(helpers.children.filter(o=>o.isSprite&&o.userData.dd),false);return hs[0]?hs[0].object.userData.dd:null;}
function draftSketch(){const D=DRAFT,pl=D.pl;if(!D.cur&&D.k!=='poly')return null;const uv=P=>toPl(pl,P);
 if(D.k==='rect'||D.k==='box'){const [u0,v0]=uv(D.p0),[u1,v1]=uv(D.cur);if(Math.abs(u1-u0)<1||Math.abs(v1-v0)<1)return null;return {t:'rect',x:Math.min(u0,u1),y:Math.min(v0,v1),w:Math.abs(u1-u0),h:Math.abs(v1-v0)};}
 if(D.k==='circ'){const [u0,v0]=uv(D.p0),[u1,v1]=uv(D.cur),r=Math.round(Math.hypot(u1-u0,v1-v0)*2)/2;if(r<.5)return null;return {t:'circ',x:r1(u0),y:r1(v0),r};}
 const pts=D.pts.map(P=>uv(P).slice(0,2));if(D.cur)pts.push(uv(D.cur).slice(0,2));return pts.length>=2?{t:'poly',pts}:null;}
function click(e){const f3=state.f3;
 if(!DRAFT){const dd=pickDD(e);if(dd){startDimSet(dd);return;}}
 if(skClick(e))return;
 if(TOOL==='sel'){const id=pickAny(e),tog=(downAt&&(downAt.shift||downAt.touch));if(!id){if(!tog||(downAt&&downAt.touch))setSel([]);msg(hintOf('sel'));return;}
  if(tog){const s=[...MS];setSel(MS.has(id)?s.filter(x=>x!==id):[...s,id]);}else setSel([id]);
  const its=selItems();msg(its.length>1?`${its.length} נבחרו`:'');return;}
 if(LINE_T(TOOL)){if(!DRAFT){const s=nearSnap(e)||(()=>{const pl=workPlane(),h=planeHit(e,pl);return h?gridSnap(pl,h):null;})();if(!s)return;DRAFT={k:TOOL,a:s};showLen(true);msg(TOOL==='ln'?'קו מתאר: בחר את הסוף — לחיצה, או הקלד אורך':'בחר את סוף הפרופיל — לחיצה, או הקלד אורך');return;}
  const B=memEnd(e);if(!B||V.len(V.sub(B,DRAFT.a))<1)return;addLine(TOOL,DRAFT.a,B);DRAFT={k:TOOL,a:B};showLen(true);return;}
 if(TOOL==='box'){const pl=DRAFT?DRAFT.pl:workPlane();const s=nearSnap(e)||(()=>{const h=planeHit(e,pl);return h?gridSnap(pl,h):null;})();if(!s)return;
  if(!DRAFT){DRAFT={k:'box',pl,p0:s,cur:null};showLen(true,'','רוחב×עומק×גובה',true);msg('תיבה: לחץ את הפינה הנגדית, או הקלד רוחב×עומק×גובה (למשל 1200x600x800) ו-Enter');return;}
  if(DRAFT.k==='box'){DRAFT.cur=s;const sk=draftSketch();if(!sk)return;toBoxH(sk);}return;}
 if(TOOL==='hole'){const f=faceUnder(e);if(!f||f.it.k==='fc'){msg(hintOf('hole'));return;}holeAt(f);return;}
 if(TOOL==='weld'){weldAt(e);return;}
 if(TOOL==='as'){const id=pickAny(e),it=id&&f3.items.find(i=>i.id===id);if(!it){msg(hintOf('as'));return;}
  if(applyEl(it)){save();flash([it.id]);msg((isPl(ELK)?'פח '+plT(ELK)+' מ״מ':PROF[ELK].n)+' ✓ — המשך לסמן, Esc לסיום');}else msg(isPl(ELK)?'פח צריך קו מתאר שסוגר צורה (או עיגול)':'לחץ על קו מתאר או על ברזל');return;}
 if(TOOL==='pp'&&!DRAFT){const id=pickAny(e),it=id&&f3.items.find(i=>i.id===id);
  if(it&&(it.k==='lc'||it.k==='ring')){DRAFT={pl:it.pl};toPP({t:'circ',x:it.x,y:it.y,r:it.r});return;}
  if(it&&LINE_T(it.k)){const lp=findLoop(it);if(!lp){msg('הקו לא סוגר צורה — משוך / דחוף צריך צורה סגורה');return;}
   const n=lp.n,u=V.norm(V.sub(lp.pts[1],lp.pts[0])),pl={o:lp.pts[0].map(r1),u,v:V.cross(n,u),n};DRAFT={pl};toPP({t:'poly',pts:lp.pts.map(P=>{const q=toPl(pl,P);return [r1(q[0]),r1(q[1])];})});return;}}
 if(TOOL==='pp'){if(DRAFT&&DRAFT.k==='pp')return;const h=pickItem(e);if(!h){msg('לחץ על קו מתאר של צורה סגורה, או על פאה של לוח');return;}const it=f3.items.find(i=>i.id===h.object.userData.id);
  if(it&&it.k==='ext'){const fp=facePlane(h);if(fp&&fp.host===it.id){DRAFT={k:'ppx',it};showLen(true,Math.abs(+it.d));msg('עובי / עומק חדש לחלק (מ״מ) ו-Enter');return;}}msg('משוך / דחוף עובד על לוחות וסקיצות. לפרופיל — שנה אורך בחלון המאפיינים');return;}
 if(TOOL==='dim'){const s=nearSnap(e)||(()=>{const pl=workPlane(),h=planeHit(e,pl);return h?gridSnap(pl,h):null;})();if(!s)return;if(!DRAFT){DRAFT={k:'dim',a:s};msg('בחר את הנקודה השנייה');return;}
  f3.items.push({id:uid(),k:'dim',a:DRAFT.a,b:s});DRAFT=null;save();msg('מידה נוספה');return;}
 if(['rect','circ','poly'].includes(TOOL)){const pl=DRAFT?DRAFT.pl:curPlane(e);const s=nearSnap(e)||(()=>{const h=planeHit(e,pl);return h?gridSnap(pl,h):null;})();if(!s)return;
  if(!DRAFT){DRAFT={k:TOOL,pl,p0:s,pts:[s],cur:null};if(TOOL==='circ')showLen(true,'','קוטר מ״מ');msg(TOOL==='poly'?'לחץ נקודות; סיום בלחיצה על הנקודה הראשונה':TOOL==='circ'?'לחץ לרדיוס, או הקלד קוטר ו-Enter':'בחר את הפינה השנייה');return;}
  if(TOOL==='poly'){const f=DRAFT.pts[0],[x,y]=project(f);if(DRAFT.pts.length>=3&&Math.hypot(x-e.clientX,y-e.clientY)<16){DRAFT.cur=null;skDone(draftSketch());return;}DRAFT.pts.push(s);return;}
  if(TOOL==='circ'){const h=planeHit(e,pl);if(h)DRAFT.cur=h;}else DRAFT.cur=s;skDone(draftSketch());}}
function startDimSet(dd){DRAFT={k:'dset',dd};HOVER=null;showLen(true,Math.round(dd.v),dd.kind==='len'?'אורך חדש מ״מ':dd.kind==='thk'?'עובי מ״מ':'מרחק חדש מ״מ');
 msg({len:'אורך חדש (מ״מ) ו-Enter',thk:'עובי חדש (מ״מ) ו-Enter',near:'מרחק חדש לחלק הקרוב (מ״מ) ו-Enter — הנבחר זז',floor:'גובה חדש מהרצפה (מ״מ) ו-Enter — הנבחר זז'}[dd.kind]);preview();}
function addLine(k,a,b){const it={id:uid(),k,a:a.map(r1),b:b.map(r1)};if(k==='mem')Object.assign(it,{prof:PROFK,roll:0,anc:'c'});state.f3.items.push(it);MS=new Set([it.id]);SEL=it.id;save();}
function toBoxH(sk){const pl=DRAFT.pl;DRAFT={k:'boxh',pl,r:sk,h:800};showLen(true,800,'גובה מ״מ');msg('תיבה: גובה (מ״מ) ו-Enter');preview();}
function makeBox(pl,r,H){const ids=[],seen=new Set();boxSegs(pl,r,H).forEach(([a,b])=>{const k=[key(a),key(b)].sort().join('|');if(seen.has(k)||V.len(V.sub(a,b))<1)return;seen.add(k);const it={id:uid(),k:'ln',a:a.map(r1),b:b.map(r1)};state.f3.items.push(it);ids.push(it.id);});
 DRAFT=null;showLen(false);MS=new Set(ids);SEL=ids[ids.length-1];save();msg(`נוצרה תיבה — ${ids.length} קווי מתאר נבחרו: בחר סוג ברזל ברשימה`);}
// a finished sketch → push / pull: type the depth, ⇅ flips the side; into a plate it becomes a hole, into a member a bore
function skDone(sk){if(!sk){cancel();return;}const pl=DRAFT.pl,f3=state.f3,ids=[],host=pl&&pl.host&&f3.items.find(i=>i.id===pl.host);if(pl&&pl.host&&!PLK)PLK=Object.assign({},pl);
 const inF=host&&host.k==='fc'?host:null;
 if(sk.t==='circ'){const it={id:uid(),k:'lc',pl:{o:pl.o.map(r1),u:pl.u,v:pl.v,n:pl.n},x:sk.x,y:sk.y,r:sk.r};const fc={id:uid(),k:'fc',lc:it.id};if(inF)fc.in=inF.id;f3.items.push(it,fc);ids.push(it.id);if(inF)inF.holes=(inF.holes||[]).concat([fcPts(fc).map(q=>q.map(r1))]);}
 else{const r=shapeOf(sk).map(([u,v])=>fromPl(pl,u,v,0).map(r1));r.forEach((a,i)=>{const b=r[(i+1)%r.length];if(V.len(V.sub(a,b))<1)return;const it={id:uid(),k:'ln',a,b};f3.items.push(it);ids.push(it.id);});if(inF){const ring=shapeOf(sk).map(([u,v])=>fromPl(pl,u,v,0).map(r1));f3.items.push({id:uid(),k:'fc',pts:ring,in:inF.id});inF.holes=(inF.holes||[]).concat([ring]);}else{const last=f3.items.find(i=>i.id===ids[ids.length-1]);if(last)autoFaces(last);}}
 DRAFT=null;showLen(false);MS=new Set();SEL=null;save();msg(inF?'הפאה נחתכה — משוך את הצורה החדשה החוצה או פנימה (P)':PLK?'נוצר על המשטח הנעול — המשך לצייר עליו, Esc משחרר':'נוצרה פאה — משוך אותה (P) לגוף, או "סמן לברזל" (B) על הקווים');}
// the outlines that close a loop with this one (shortest way round, through outline / member ends)
function findLoop(it){const segs=state.f3.items.filter(i=>LINE_T(i.k)),adj={};segs.forEach(s=>[key(s.a),key(s.b)].forEach((k,j,a)=>{(adj[k]=adj[k]||[]).push([s,a[1-j]]);}));
 const start=key(it.b),goal=key(it.a),prev={[start]:null},q=[start];while(q.length){const k=q.shift();if(k===goal)break;(adj[k]||[]).forEach(([s,k2])=>{if(s===it||k2 in prev)return;prev[k2]=[k,s];q.push(k2);});}
 if(!(goal in prev))return null;const out=[it];let k=goal;while(prev[k]){out.push(prev[k][1]);k=prev[k][0];}return loopOf(out);}
function plateOf(it,t){if(it.k==='lc'||it.k==='ring'){const e={id:uid(),k:'ext',s:{t:'circ',x:it.x,y:it.y,r:it.r},pl:it.pl,d:t,holes:[]};state.f3.items.push(e);return e;}
 const lp=findLoop(it);if(!lp)return null;makePlate(lp,t,1);return true;}
// "mark to make steel": the chosen element onto one outline / member
function applyEl(it){const el=ELK;if(!it)return false;
 if(it.k==='fc'){if(it.lc){const c=state.f3.items.find(i=>i.id===it.lc);return c?applyEl(c):false;}const P=it.pts,E=P.map((Q,i)=>state.f3.items.find(o=>LINE_T(o.k)&&segK(o.a,o.b)===segK(Q,P[(i+1)%P.length]))).filter(Boolean);
  if(isPl(el)){makePlate({pts:P,n:nrmOf(P),segs:E},plT(el),1);return true;}E.forEach(o=>applyEl(o));return E.length>0;}
 if(isPl(el)){if(!(LINE_T(it.k)||CIRC_T(it.k)))return false;return !!plateOf(it,plT(el));}
 if(it.k==='ln')Object.assign(it,{k:'mem',prof:el,roll:0,anc:'c'});else if(it.k==='lc')Object.assign(it,{k:'ring',prof:el});else if(it.k==='mem'||it.k==='ring')it.prof=el;else return false;return true;}
function flash(ids){setTimeout(()=>{setSel(ids);setTimeout(()=>{if(TOOL==='as')setSel([]);},350);},10);}
function holeAt(f){const {it,fp,h}=f,P=[h.point.x,h.point.y,h.point.z];
 if(it.k==='mem'){const ez=V.norm(V.sub(it.b,it.a)),L=V.len(V.sub(it.b,it.a)),t=V.dot(V.sub(P,it.a),ez),cr=V.norm(V.cross(fp.n,ez)),o=V.dot(V.sub(P,it.a),cr),thr=Math.round(Math.max(secOf(it.prof).w,secOf(it.prof).ht)*1.6);
  const near=t<=L/2,dist=Math.round(near?t:L-t);
  modal('קדח בפרופיל',`<div style="display:grid;grid-template-columns:auto 110px;gap:8px 12px;align-items:center">
   <label>קוטר (מ״מ)</label><input id="hD" type="number" value="${HOLEP.d}">
   <label>מרחק מ${near?'הקצה הקרוב (התחלה)':'הקצה הקרוב (סוף)'} (מ״מ)</label><input id="hT" type="number" value="${dist}">
   <label>היסט מקו האמצע של הפאה (מ״מ)</label><input id="hO" type="number" value="${Math.round(o)}">
   <label>עומק</label><select id="hZ"><option value="t"${HOLEP.z==='t'?' selected':''}>דרך כל הפרופיל</option><option value="w"${HOLEP.z==='w'?' selected':''}>דופן אחת</option></select>
   <label>כמה קדחים בשורה</label><input id="hN" type="number" min="1" value="${HOLEP.n}">
   <label>מרווח ביניהם (מ״מ)</label><input id="hS" type="number" value="${HOLEP.s}"></div>`,[{t:'ביטול'},{t:'הוסף קדח',cls:'pri',fn:()=>{
   const v=k=>+document.getElementById(k).value,dd=v('hD');if(!(dd>0))return false;HOLEP.d=dd;HOLEP.z=document.getElementById('hZ').value;HOLEP.n=Math.max(1,Math.round(v('hN'))||1);HOLEP.s=v('hS')||50;
   const wall=(PROF[it.prof]||{}).t||3,dep=HOLEP.z==='t'?thr:Math.max(wall+1,4),base=V.add(P,V.add(V.mul(ez,(near?v('hT'):L-v('hT'))-t),V.mul(cr,v('hO')-o)));
   for(let i=0;i<HOLEP.n;i++){const q=V.add(base,V.mul(ez,(near?1:-1)*i*HOLEP.s));state.f3.items.push({id:uid(),k:'drill',on:it.id,p:q.map(r1),n:V.mul(fp.n,-1),r:dd/2,d:dep});}
   save();msg(`נוספו ${HOLEP.n} קדחים Ø${dd}`);}}]);return;}
 const q=toPl(it.pl,P);modal('קדח בפח',`<div style="display:grid;grid-template-columns:auto 110px;gap:8px 12px;align-items:center">
   <label>קוטר (מ״מ)</label><input id="hD" type="number" value="${HOLEP.d}">
   <label>מיקום X בפח (מ״מ)</label><input id="hX" type="number" value="${Math.round(q[0])}"><label>מיקום Y בפח (מ״מ)</label><input id="hY" type="number" value="${Math.round(q[1])}">
   <label>כמה קדחים בשורה</label><input id="hN" type="number" min="1" value="${HOLEP.n}"><label>מרווח לאורך X (מ״מ)</label><input id="hS" type="number" value="${HOLEP.s}"></div>`,[{t:'ביטול'},{t:'הוסף קדח',cls:'pri',fn:()=>{
   const v=k=>+document.getElementById(k).value,dd=v('hD');if(!(dd>0))return false;HOLEP.d=dd;HOLEP.n=Math.max(1,Math.round(v('hN'))||1);HOLEP.s=v('hS')||50;it.holes=it.holes||[];
   for(let i=0;i<HOLEP.n;i++)it.holes.push({t:'circ',x:r1(v('hX')+i*HOLEP.s),y:r1(v('hY')),r:dd/2});save();msg(`נוספו ${HOLEP.n} קדחים Ø${dd} בפח`);}}]);}
const HOLEP={d:10,z:'t',n:1,s:50};
// ---- welds (item 192): on a member's end that meets another part
function memTouch(m,end){const P=end?m.b:m.a,hs=Math.max(secOf(m.prof).w,secOf(m.prof).ht);return state.f3.items.some(o=>{if(o===m)return false;if(o.k==='mem'){const k=key(P);if(key(o.a)===k||key(o.b)===k)return true;const d=V.sub(o.b,o.a),L2=V.dot(d,d)||1,t=Math.max(0,Math.min(1,V.dot(V.sub(P,o.a),d)/L2)),Q=V.add(o.a,V.mul(d,t));return V.len(V.sub(P,Q))<=hs/2+Math.max(secOf(o.prof).w,secOf(o.prof).ht)/2+3;}
  if(o.k==='ext'){const q=toPl(o.pl,P);return Math.abs(q[2])<=hs+Math.abs(+o.d)+3&&q[2]*Math.sign(+o.d||1)>=-hs-3;}return false;});}
const WELDP={sz:3,ty:'all'};
function weldAt(e){const id=pickAny(e),m=id&&state.f3.items.find(i=>i.id===id);if(!m||m.k!=='mem'){msg('לחץ על פרופיל ליד המפגש שלו עם חלק אחר');return;}
 const h=pickItem(e),P=h?[h.point.x,h.point.y,h.point.z]:V.mul(V.add(m.a,m.b),.5),end=V.len(V.sub(P,m.b))<V.len(V.sub(P,m.a))?1:0;
 if(!memTouch(m,end)){msg('הקצה הזה לא נוגע בחלק אחר — לחץ ליד מפגש');return;}
 const ex=state.f3.items.find(i=>i.k==='weld'&&i.on===m.id&&i.end===end);if(ex){MS=new Set([ex.id]);SEL=ex.id;rebuild();side();msg('יש כבר ריתוך במפגש הזה — שנה אותו בחלון');return;}
 const w={id:uid(),k:'weld',on:m.id,end,sz:WELDP.sz,ty:WELDP.ty};state.f3.items.push(w);save();flash([w.id]);msg(`ריתוך a${w.sz} ${WTY[w.ty]} ✓`);}
const WTY={all:'מסביב','1':'צד אחד','2':'שני צדדים'};
function weldAll(){let n=0;state.f3.items.filter(i=>i.k==='mem').forEach(m=>[0,1].forEach(end=>{if(!memTouch(m,end))return;if(state.f3.items.some(i=>i.k==='weld'&&i.on===m.id&&i.end===end))return;
  // a mitred corner gets one bead: skip the second member of a pair meeting end to end
  const k=key(end?m.b:m.a),o=state.f3.items.find(i=>i.k==='mem'&&i!==m&&(key(i.a)===k||key(i.b)===k));if(o&&endCut(m,end)&&state.f3.items.some(i=>i.k==='weld'&&i.on===o.id&&i.end===(key(o.b)===k?1:0)))return;
  state.f3.items.push({id:uid(),k:'weld',on:m.id,end,sz:WELDP.sz,ty:'all'});n++;}));if(n)save();msg(n?`נוספו ${n} ריתוכים (a${WELDP.sz} מסביב)`:'אין מפגשים בלי ריתוך');}
function toPP(sk){if(!sk){cancel();return;}const pl=DRAFT.pl;DRAFT={k:'pp',s:sk,pl,d:10,sign:1};showLen(true,10,'עומק מ״מ');ui.querySelector('[data-a=flip]').style.display='';msg('עומק (מ״מ) ו-Enter — החוצה: מספר (5); פנימה = חיתוך / חור: מינוס (‎-5) או ⇅');preview();}
const nums=s=>String(s).split(/[x×*X,\s]+/).map(parseFloat).filter(isFinite);
function typedOk(){const LI=ui.querySelector('[data-c=len]'),raw=LI.value,v=parseFloat(raw);if(!DRAFT)return;const f3=state.f3;
 if(DRAFT.k==='pf'){if(isFinite(v))pfApply(DRAFT.f,v,DRAFT.n);return;}
 if(DRAFT.k==='mvarr'){mvArray(raw);return;}
 if(DRAFT.k==='mv'){if(!isFinite(v)||v<=0||!DRAFT.cur||V.len(V.sub(DRAFT.cur,DRAFT.base))<.5)return;mvApply(V.mul(V.norm(V.sub(DRAFT.cur,DRAFT.base)),v));return;}
 if(DRAFT.k==='tp'){if(isFinite(v)&&v>0)tapeApply(DRAFT,v);return;}
 if(DRAFT.k==='box'){const n=nums(raw).map(Math.abs);if(n.length<2)return;const pl=DRAFT.pl,[u0,v0]=toPl(pl,DRAFT.p0),c=DRAFT.cur?toPl(pl,DRAFT.cur):[u0+1,v0+1],su=c[0]<u0?-1:1,sv=c[1]<v0?-1:1;
  const r={t:'rect',x:Math.min(u0,u0+su*n[0]),y:Math.min(v0,v0+sv*n[1]),w:n[0],h:n[1]};if(n[2])makeBox(pl,r,n[2]);else toBoxH(r);LI.value=n[2]?'':'800';return;}
 if(DRAFT.k==='pp'&&isFinite(v)&&v<0){finishPP(v);return;}
 if(!isFinite(v)||v<=0)return;
 if(DRAFT.k==='boxh'){makeBox(DRAFT.pl,DRAFT.r,v);return;}
 if(LINE_T(DRAFT.k)){const B=HOVER&&V.len(V.sub(HOVER,DRAFT.a))>1?HOVER:V.add(DRAFT.a,[1,0,0]);const d=V.norm(V.sub(B,DRAFT.a)),E=V.add(DRAFT.a,V.mul(d,v)).map(r1);skLine(DRAFT.k,DRAFT.a,E);if(DRAFT)showLen(true);return;}
 if(DRAFT.k==='circ'){const [u0,v0]=toPl(DRAFT.pl,DRAFT.p0);skDone({t:'circ',x:r1(u0),y:r1(v0),r:v/2});return;}
 if(DRAFT.k==='ppx'){DRAFT.it.d=(+DRAFT.it.d<0?-1:1)*v;DRAFT=null;showLen(false);save();msg('');return;}
 if(DRAFT.k==='dset'){const dd=DRAFT.dd;DRAFT=null;showLen(false);const it=dd.id&&f3.items.find(i=>i.id===dd.id);
  if(dd.kind==='len'&&it){const d=V.norm(V.sub(it.b,it.a));it.b=V.add(it.a,V.mul(d,v)).map(r1);}
  else if(dd.kind==='thk'&&it){it.d=(+it.d<0?-1:1)*v;}
  else if(dd.kind==='floor')moveSel([0,v-dd.v,0]);
  else if(dd.kind==='near'){const u=V.norm(V.sub(dd.P,dd.N));moveSel(V.mul(u,v-dd.v));}
  save();msg('');return;}
 if(DRAFT.k==='pp'){finishPP(v*DRAFT.sign);}}
function finishPP(d){const f3=state.f3,D=DRAFT,pl=D.pl;
 if(d<0&&pl.host){const host=f3.items.find(i=>i.id===pl.host);
  if(host&&host.k==='ext'){// a hole in a plate: the sketch in the plate's own plane coords
   const toH=([u,v])=>{const P=fromPl(pl,u,v,0),q=toPl(host.pl,P);return [r1(q[0]),r1(q[1])];};let h;
   if(D.s.t==='circ'){const c=toH([D.s.x,D.s.y]);h={t:'circ',x:c[0],y:c[1],r:D.s.r};}else{h={t:'poly',pts:shapeOf(D.s).map(toH)};}
   host.holes=host.holes||[];host.holes.push(h);DRAFT=null;showLen(false);save();msg('נוסף חור בלוח');return;}
  if(host&&host.k==='mem'&&D.s.t!=='circ'){f3.items.push({id:uid(),k:'cutx',on:host.id,s:D.s,pl:{o:pl.o,u:pl.u,v:pl.v,n:pl.n},d:Math.abs(d)});DRAFT=null;showLen(false);save();msg('נחתך פתח בפרופיל');return;}
  if(host&&host.k==='mem'&&D.s.t==='circ'){const c=fromPl(pl,D.s.x,D.s.y,0);f3.items.push({id:uid(),k:'drill',on:host.id,p:c.map(r1),n:V.mul(pl.n,-1),r:D.s.r,d:Math.abs(d)});DRAFT=null;showLen(false);save();msg('נוסף קידוח בפרופיל');return;}}
 const it={id:uid(),k:'ext',s:D.s,pl:{o:pl.o,u:pl.u,v:pl.v,n:pl.n},d,holes:[]};f3.items.push(it);DRAFT=null;showLen(false);MS=new Set([it.id]);SEL=it.id;save();msg('');}
function cancel(){DRAFT=null;HOVER=null;INF=null;LOCK=-1;showLen(false);msg(hintOf(TOOL));preview();}
function showLen(on,v,ph,txt){const i=ui.querySelector('[data-c=len]');i.placeholder=ph||'אורך / מידה מ״מ';i.inputMode=txt?'text':'decimal';ui.querySelector('.f3bar').classList.toggle('act',!!on);
 ui.querySelectorAll('.f3bar .f3x').forEach(x=>x.style.display=on?'':(x===i&&!isPhone()?'':'none'));ui.querySelector('[data-a=flip]').style.display='none';i.value=v!=null?v:'';if(on&&matchMedia('(hover:hover)').matches)setTimeout(()=>{if(document.activeElement!==i){i.focus();i.select();}},30);}
function msg(t){const m=ui.querySelector('.f3msg');m.textContent=t||'';}
function hintOf(t){const tch=matchMedia('(pointer:coarse)').matches;return {sel:tch?'הקש על חלקים כדי לסמן / לבטל · אצבע אחת מסובבת, שתי אצבעות מזיזות ומקרבות':'לחץ על חלק כדי לבחור (Shift = הוספה, גרירה = מלבן בחירה) · גלגלת לחוצה מסובבת, Shift + גלגלת / מקש ימני מזיזים',
 ln:'קו (L): לחץ נקודת התחלה — הנקודה נצמדת לקצה / אמצע / פינת פרופיל / קו / פאה; קו שסוגר צורה יוצר פאה',mv:'הזזה (M): בחר חלקים, לחץ נקודת בסיס ואז יעד (או הקלד מרחק). Ctrl בלחיצה הראשונה = העתקה, ואחר כך x5 / ‎/5',tape:'סרט מדידה (T): לחץ על קו ואז הזז לצד — קו עזר מקביל (הקלד מרחק); או לחץ נקודה — נקודת עזר',er:'מחק (E): לחץ על קו, פאה, חלק או קו עזר',box:'תיבה: לחץ פינה ראשונה על משטח העבודה',mem:'פרופיל: לחץ נקודת התחלה (על הרשת או על קצה של חלק)',rect:'מלבן: לחץ פינה ראשונה (על חלק — מצייר על הפאה שלו, ואז משוך / דחוף)',circ:'עיגול: לחץ על המרכז (על חלק — על הפאה שלו)',poly:'קו שבור: לחץ נקודות (על חלק — על הפאה שלו)',pp:'משוך / דחוף (P): לחץ על פאה, הזז את העכבר ולחץ (או הקלד מרחק; מינוס = פנימה); או על קו מתאר של צורה סגורה (מלבן, עיגול, קו שבור) — ואז עומק; או על פאה של לוח לעובי חדש',hole:'קדח: לחץ על פאה של פרופיל או פח במקום הקדח — ואז קוטר, מיקום מדויק וכמות',weld:'ריתוך: לחץ על פרופיל ליד המפגש שלו עם חלק אחר (צד / מסביב וגודל — בחלון). "רתך הכל" מוסיף לכל המפגשים',as:'סמן לברזל: בחרת את סוג האלמנט ברשימה — לחץ על כל קו מתאר שיהפוך אליו (גרירה = הרבה בבת אחת)',dim:'מידה: לחץ נקודה ראשונה'}[t]||'';}
function setTool(t){TOOL=t;DRAFT=null;HOVER=null;INF=null;LOCK=-1;if(!['ln','mem','rect','circ','poly'].includes(t))PLK=null;if(t!=='mv')LASTMV=null;showLen(false);if(ui)side();ui.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===t));msg(hintOf(t));preview();if(typeof acSync==='function')try{acSync();}catch(e){}}
/* ---------- the properties panel: the selection ---------- */
// selected outlines / members forming one closed planar loop → a plate on that face
function loopOf(its){const segs=its.filter(i=>LINE_T(i.k));if(segs.length<3||segs.length!==its.length)return null;const adj={},P={};
 segs.forEach((s,i)=>[s.a,s.b].forEach(p=>{const k=key(p);P[k]=p;(adj[k]=adj[k]||[]).push(i);}));if(Object.values(adj).some(a=>a.length!==2))return null;
 const pts=[],used=new Set(),k0=key(segs[0].a);let k=k0;for(let n=0;n<segs.length;n++){pts.push(P[k]);const si=adj[k].find(j=>!used.has(j));if(si==null)return null;used.add(si);const s=segs[si];k=key(s.a)===k?key(s.b):key(s.a);}
 if(used.size!==segs.length||k!==k0)return null;let n=[0,0,0];for(let j=0;j<pts.length;j++){const p=pts[j],q=pts[(j+1)%pts.length];n[0]+=(p[1]-q[1])*(p[2]+q[2]);n[1]+=(p[2]-q[2])*(p[0]+q[0]);n[2]+=(p[0]-q[0])*(p[1]+q[1]);}
 if(V.len(n)<1)return null;n=V.norm(n);const off=V.dot(n,pts[0]);if(pts.some(p=>Math.abs(V.dot(n,p)-off)>1))return null;return {pts,n,segs};}
function makePlate(lp,t,quiet){const TH=T();let n=lp.n;if(Math.abs(n[1])>.5){if(n[1]<0)n=V.mul(n,-1);}else{const d=curCam().getWorldDirection(new TH.Vector3());if(V.dot(n,[d.x,d.y,d.z])>0)n=V.mul(n,-1);}
 // sit on the members' outer face, not on their axes
 let lift=0;lp.segs.forEach(m=>{if(m.k!=='mem')return;const F=memFrame(m),s=secOf(m.prof),of=ancOff(m);s.o.forEach(([x,y])=>{lift=Math.max(lift,V.dot(n,V.add(V.mul(F.ex,x+of[0]),V.mul(F.ey,y+of[1]))));});});
 const u=V.norm(V.sub(lp.pts[1],lp.pts[0])),v=V.cross(n,u),o=V.add(lp.pts[0],V.mul(n,lift)),pl={o:o.map(r1),u,v,n};
 const it={id:uid(),k:'ext',s:{t:'poly',pts:lp.pts.map(P=>{const q=toPl(pl,P);return [r1(q[0]),r1(q[1])];})},pl,d:t,holes:[]};state.f3.items.push(it);if(quiet)return it;MS=new Set([it.id]);SEL=it.id;save();msg('נוסף פח על הפאה');}
const PLT=[2,3,4,5,6,8,10,12];const isPl=k=>/^pl\d/.test(k||'');const plT=k=>+String(k).slice(2);
const profOpts=cur=>Object.keys(PROF).map(k=>`<option value="${k}"${k===cur?' selected':''}>${PROF[k].n}</option>`).join('');
function side(){const S=ui.querySelector('.f3side'),its=selItems();if(!its.length||(isPhone()&&TOOL!=='sel')){S.classList.remove('show');return;}S.classList.add('show');let h='';const it=its[0];
 if(its.length===1&&it.k==='mem'){const L=Math.round(V.len(V.sub(it.b,it.a)));h=`<h4>פרופיל</h4><label>סוג הברזל</label><select data-f="prof">${profOpts(it.prof)}</select>
  <label>אורך (מ״מ, מהקצה הראשון)</label><input data-f="len" type="number" value="${L}"><label>סיבוב החתך</label><div class="row">${[0,45,90,180].map(r=>`<button data-roll="${r}" class="${(+it.roll||0)===r?'pri':''}">${r}°</button>`).join('')}</div>
  <label>עיגון</label><div class="row">${[['c','מרכז'],['b','תחתון'],['t','עליון'],['l','שמאל'],['r','ימין']].map(([k,n])=>`<button data-anc="${k}" class="${(it.anc||'c')===k?'pri':''}">${n}</button>`).join('')}</div>
  <label>חיבור בקצוות</label><div class="row"><button data-j="m">45° (מיטר)</button><button data-j="s">ישר</button><button data-m="toLn">חזור לקו מתאר</button></div>
  <div style="margin-top:8px;color:#555">${PROF[it.prof]?F3.kgm(it.prof).toFixed(2)+' ק״ג/מ׳ · '+(F3.kgm(it.prof)*L/1000).toFixed(2)+' ק״ג':''}</div>`;}
 else if(its.length===1&&it.k==='ext'){h=`<h4>לוח / חלק מוצק</h4><label>עובי / עומק (מ״מ)</label><input data-f="d" type="number" value="${Math.abs(+it.d)}"><div style="margin-top:6px;color:#555">${(it.holes||[]).length} חורים · ${(extKg(it)).toFixed(2)} ק״ג</div>`;}
 else if(its.length===1&&CIRC_T(it.k)){h=`<h4>${it.k==='ring'?'טבעת מגולגלת':'עיגול (קו מתאר)'}</h4><label>קוטר (מ״מ)</label><input data-f="dia" type="number" value="${r1(it.r*2)}"><label>סוג הברזל${it.k==='lc'?' — העיגול יהפוך לטבעת':''}</label><select data-f="mprof">${profOpts(it.prof||PROFK)}</select>
  <div class="row"><button data-m="toMem" class="pri">${it.k==='lc'?'הפוך לטבעת':'החל'}</button>${it.k==='ring'?'<button data-m="toLn">חזור לקו מתאר</button>':''}<button data-m="cplate">פח עגול</button><input data-f="pt" type="number" value="3" style="width:60px"></div>`;}
 else if(its.length===1&&it.k==='drill'){const m=state.f3.items.find(i=>i.id===it.on);let pos='';if(m&&m.k==='mem'){const ez=V.norm(V.sub(m.b,m.a)),t=V.dot(V.sub(it.p,m.a),ez);pos=`<label>מרחק מתחילת הפרופיל (מ״מ)</label><input data-f="dpos" type="number" value="${Math.round(t)}">`;}
  h=`<h4>קדח</h4><label>קוטר (מ״מ)</label><input data-f="dia" type="number" value="${r1(it.r*2)}">${pos}<label>עומק (מ״מ)</label><input data-f="dd" type="number" value="${r1(it.d)}">`;}
 else if(its.length===1&&it.k==='weld')h=`<h4>ריתוך</h4><label>גודל התפר a (מ״מ)</label><input data-f="wsz" type="number" value="${it.sz}"><label>איפה</label><select data-f="wty">${Object.entries(WTY).map(([k,n])=>`<option value="${k}"${it.ty===k?' selected':''}>${n}</option>`).join('')}</select><div style="margin-top:6px;font-size:12px;opacity:.75">אורך תפר: ${weldLen(it)} מ״מ</div>`;
 else if(its.length===1&&it.k==='cutx')h=`<h4>פתח בפרופיל</h4><label>עומק (מ״מ)</label><input data-f="dd" type="number" value="${r1(it.d)}">`;
 else if(its.length===1&&it.k==='dim')h=`<h4>מידה</h4><div>${Math.round(V.len(V.sub(it.b,it.a)))} מ״מ</div>`;
 else{const nL=its.filter(i=>i.k==='ln').length,nM=its.filter(i=>i.k==='mem').length,nO=its.length-nL-nM;
  h=`<h4>${its.length===1?'קו מתאר':its.length+' נבחרו'}</h4><div style="color:#555">${[nL?nL+' קווי מתאר':'',nM?nM+' פרופילים':'',nO?nO+' אחרים':''].filter(Boolean).join(' · ')}</div>`;
  if(its.length===1)h+=`<label>אורך (מ״מ, מהקצה הראשון)</label><input data-f="len" type="number" value="${Math.round(V.len(V.sub(it.b,it.a)))}">`;
  if(nL+nM){const cur=(its.find(i=>i.k==='mem')||{}).prof||PROFK;h+=`<label>סוג הברזל${nL?' — הקווים יהפכו לפרופילים':''}</label><select data-f="mprof">${profOpts(cur)}</select>
   <div class="row"><button data-m="toMem" class="pri">${nL?'הפוך לפרופיל':'החל על הנבחרים'}</button>${nM?'<button data-m="toLn">חזור לקו מתאר</button>':''}</div>`;
   if(nM>1)h+=`<label>חיבור בקצוות</label><div class="row"><button data-j="m">45° (מיטר)</button><button data-j="s">ישר</button></div>`;}
  const lp=loopOf(its);if(lp)h+=`<label>פאה סגורה — פח / לוח עליה</label><div class="row"><input data-f="pt" type="number" value="3" min="0.5" step="0.5" style="width:70px"><span>מ״מ</span><button data-m="plate" class="pri">צור פח על הפאה</button></div>`;}
 h+=`<label>הזז / שכפל (מ״מ)</label><div class="row"><input data-f="dx" type="number" placeholder="X" style="width:30%"><input data-f="dy" type="number" placeholder="Y (גובה)" style="width:30%"><input data-f="dz" type="number" placeholder="Z" style="width:30%"></div>
  <div class="row"><button data-m="move">הזז</button><button data-m="copy">שכפל</button><input data-f="cnt" type="number" value="1" min="1" style="width:60px" title="כמה עותקים"><span style="color:#555">עותקים</span></div>
  <div class="row"><button data-m="del" style="color:#b91c1c">🗑 מחק</button><button data-m="close">סגור</button></div>`;S.innerHTML=h;}
function extKg(e){let a=Math.abs(ringArea(shapeOf(e.s)));(e.holes||[]).forEach(h=>a-=Math.abs(ringArea(shapeOf(h))));return a*Math.abs(+e.d)*1e-9*STEEL;}
function moveItem(it,d){const mv=P=>V.add(P,d).map(r1);if(LINE_T(it.k)||it.k==='dim'){it.a=mv(it.a);it.b=mv(it.b);}else if(it.k==='ext'||CIRC_T(it.k))it.pl=Object.assign({},it.pl,{o:mv(it.pl.o)});else if(it.k==='drill')it.p=mv(it.p);else if(it.k==='cutx')it.pl=Object.assign({},it.pl,{o:mv(it.pl.o)});else if(it.k==='fc'&&it.pts){it.pts=it.pts.map(mv);if(it.holes)it.holes=it.holes.map(h=>h.map(mv));}else if(it.k==='gp'||it.k==='gl')it.p=mv(it.p);}
// the selection moves together with the drills in its members
function moveSel(d){state.f3.items.forEach(it=>{if(MS.has(it.id)||(it.on&&MS.has(it.on)))moveItem(it,d);});}
function toMem(p){selItems().forEach(i=>{if(i.k==='ln')Object.assign(i,{k:'mem',prof:p,roll:0,anc:'c'});else if(i.k==='lc')Object.assign(i,{k:'ring',prof:p});else if(i.k==='mem'||i.k==='ring')i.prof=p;});ELK=p;PROFK=p;try{localStorage.setItem('ohadcad.f3prof',p);}catch(e){}const ps=q$('[data-c=prof]');if(ps)ps.value=p;save();msg('סוג הברזל: '+(PROF[p]?PROF[p].n:p));}
function onSide(e){const its=selItems();if(!its.length)return;const it=its[0],b=e.target.closest('button');if(!b)return;const q=s=>ui.querySelector('.f3side [data-f='+s+']');
 if(b.dataset.roll!=null){it.roll=+b.dataset.roll;save();return;}if(b.dataset.anc){it.anc=b.dataset.anc;save();return;}
 if(b.dataset.j){state.f3.nodes=state.f3.nodes||{};its.filter(i=>i.k==='mem').forEach(m=>[m.a,m.b].forEach(P=>{state.f3.nodes[key(P)]={j:b.dataset.j};}));save();return;}
 const m=b.dataset.m;if(!m)return;if(m==='close'){setSel([]);return;}if(m==='del'){delSel();return;}
 if(m==='toMem'){toMem(q('mprof').value);return;}
 if(m==='toLn'){state.f3.items=state.f3.items.filter(i=>!(i.k==='drill'&&MS.has(i.on)));its.forEach(i=>{if(i.k==='mem'){i.k='ln';delete i.prof;delete i.roll;delete i.anc;}else if(i.k==='ring'){i.k='lc';delete i.prof;}});save();return;}
 if(m==='cplate'){plateOf(it,Math.max(.5,+q('pt').value||3));save();return;}
 if(m==='plate'){const lp=loopOf(its);if(lp)makePlate(lp,Math.max(.5,+q('pt').value||3));return;}
 const d=[+q('dx').value||0,+q('dy').value||0,+q('dz').value||0];if(!V.len(d)){toast('הקלד מרחק ב-X / Y / Z');return;}
 if(m==='move'){moveSel(d);save();return;}
 const n=Math.max(1,Math.min(200,parseInt(q('cnt').value,10)||1)),src=state.f3.items.filter(i=>MS.has(i.id)||(i.on&&MS.has(i.on)));
 for(let i=1;i<=n;i++){const map={};src.forEach(s=>{map[s.id]=uid();});src.forEach(s=>{const c=JSON.parse(JSON.stringify(s));c.id=map[s.id];if(c.on&&map[c.on])c.on=map[c.on];moveItem(c,V.mul(d,i));state.f3.items.push(c);});}save();toast(n+' עותקים נוספו');}
function onSideChange(e){const its=selItems();if(!its.length)return;const it=its[0],f=e.target.dataset.f,v=e.target.value;
 if(f==='prof'){it.prof=v;PROFK=v;save();}else if(f==='mprof'){toMem(v);}else if(f==='len'){const L=+v;if(L>0){const d=V.norm(V.sub(it.b,it.a));it.b=V.add(it.a,V.mul(d,L)).map(r1);save();}}
 else if(f==='d'){const D=+v;if(D>0){it.d=(+it.d<0?-1:1)*D;save();}}else if(f==='dia'){if(+v>0){it.r=+v/2;save();}}else if(f==='dd'){if(+v>0){it.d=+v;save();}}
 else if(f==='dpos'){const m=state.f3.items.find(i=>i.id===it.on);if(m){const ez=V.norm(V.sub(m.b,m.a)),t=V.dot(V.sub(it.p,m.a),ez);it.p=V.add(it.p,V.mul(ez,+v-t)).map(r1);save();}}
 else if(f==='wsz'){if(+v>0){it.sz=+v;WELDP.sz=+v;save();}}else if(f==='wty'){it.ty=v;WELDP.ty=v;save();}}
function xfSel(a){const src=selWithKids();if(!src.length){msg(a==='rot'?'בחר חלק לסיבוב':'בחר חלק להיפוך');return;}const P=src.flatMap(keyPts);if(!P.length)return;
 const mn=[0,1,2].map(i=>Math.min(...P.map(q=>q[i]))),mx=[0,1,2].map(i=>Math.max(...P.map(q=>q[i]))),c=mn.map((v,i)=>(v+mx[i])/2);
 const fD=a==='rot'?d=>[d[2],d[1],-d[0]]:d=>[-d[0],d[1],d[2]],fP=Q=>V.add(c,fD(V.sub(Q,c))).map(r1);
 src.forEach(it=>{if(LINE_T(it.k)||it.k==='dim'){it.a=fP(it.a);it.b=fP(it.b);}else if(it.k==='ext'||CIRC_T(it.k))it.pl={o:fP(it.pl.o),u:fD(it.pl.u),v:fD(it.pl.v),n:fD(it.pl.n)};else if(it.k==='drill'){it.p=fP(it.p);if(it.n)it.n=fD(it.n);}});
 save();msg(a==='rot'?'סובב 90° סביב הציר האנכי':'הופך שמאל ↔ ימין');}
function delSel(){if(!MS.size)return;eraseIds([...MS]);}
/* ---------- buttons ---------- */
function onUi(e){const b=e.target.closest('button');if(!b)return;if(b.closest('.f3side')){onSide(e);return;}if(b.closest('.f3rb'))useTap(b);
 if(b.dataset.rt){tabSet(b.dataset.rt);return;}doCmd(b.dataset);}
function doCmd(ds){if(ds.t){setTool(ds.t);return;}if(ds.v){view(ds.v);return;}const a=ds.a;
 if(a==='dup'){if(!MS.size){msg('בחר חלק לשכפול');return;}dupSel();return;}if(a==='rot'||a==='mir'){xfSel(a);return;}if(a==='move'){if(!MS.size){msg('בחר חלק להזזה — אחר כך חיצים במקלדת (Shift ×10) או מרחק במאפיינים');return;}setTool('sel');const S=ui.querySelector('.f3side');S.classList.add('show');msg('הזזה: חיצים במקלדת לפי הרשת (Shift ×10), PageUp / PageDown לעומק, או מרחק בחלון המאפיינים');return;}
 if(a==='home'){homeOpen();return;}if(a==='menu'){if(typeof openDrawer==='function')openDrawer();return;}if(a==='undo'){undo();return;}if(a==='redo'){redo();return;}if(a==='del'){delSel();return;}
 if(a==='all'){setSel(state.f3.items.map(i=>i.id));msg(MS.size+' נבחרו');return;}
 if(a==='props'){const S=ui.querySelector('.f3side');if(!MS.size){msg('בחר חלק כדי לראות את המאפיינים שלו');return;}S.classList.toggle('show');return;}
 if(a==='ok'){typedOk();return;}if(a==='esc'){cancel();return;}if(a==='flip'&&DRAFT&&DRAFT.k==='pp'){DRAFT.sign*=-1;preview();return;}
 if(a==='axl'){axlToggle();return;}if(a==='weldall'){weldAll();return;}
 if(a==='cut'){cutDialog();return;}if(a==='pdf'){pdf();return;}if(a==='help'){help();return;}}
function onUiChange(e){if(e.target.closest('.f3side')){onSideChange(e);return;}const c=e.target.dataset.c;
 if(c==='prof'){const v=e.target.value;ELK=v;if(isPl(v)){const its=selItems(),lp=loopOf(its);if(lp){makePlate(lp,plT(v));}else if(its.length===1&&CIRC_T(its[0].k)){plateOf(its[0],plT(v));save();}else msg('פח '+plT(v)+' מ״מ: "סמן לברזל" ולחץ על קו של צורה סגורה');return;}
  PROFK=v;try{localStorage.setItem('ohadcad.f3prof',PROFK);}catch(_){}if(selItems().some(i=>LINE_T(i.k)||CIRC_T(i.k)))toMem(PROFK);else msg('סוג: '+PROF[v].n+' — "סמן לברזל" ולחץ על קווים');}
 else if(c==='grid')GRID=+e.target.value;else if(c==='wp'&&e.target.value==='face')msg('לחץ על פאה של חלק — הסקיצה תצויר עליה');}
function onKey(e){if(!F3.shown||document.body.classList.contains('homeon'))return;if(e.target&&/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;const md=document.getElementById('modal');if(md&&!md.classList.contains('hidden'))return;
 const dr=document.getElementById('drawer');if(dr&&!dr.classList.contains('hidden'))return;
 if(e.key==='F8'){e.preventDefault();axlToggle();return;}
 if(e.key==='Escape'){const cx=ui.querySelector('.f3ctx');if(cx&&cx.style.display==='block'){cx.style.display='none';return;}if(DRAFT)cancel();else if(PLK){PLK=null;msg('המשטח שוחרר');preview();}else if(MS.size)setSel([]);else if(TOOL!=='sel')setTool('sel');}else if(e.key==='Delete'||e.key==='Backspace'){delSel();}
 else if((e.ctrlKey||e.metaKey)&&e.code==='KeyZ'){e.preventDefault();e.shiftKey?redo():undo();}else if((e.ctrlKey||e.metaKey)&&e.code==='KeyY'){e.preventDefault();redo();}
 else if((e.ctrlKey||e.metaKey)&&e.code==='KeyA'){e.preventDefault();setSel(state.f3.items.map(i=>i.id));}
 else if((e.ctrlKey||e.metaKey)&&e.code==='KeyC'){e.preventDefault();clipCopy();}else if((e.ctrlKey||e.metaKey)&&e.code==='KeyX'){e.preventDefault();clipCopy(1);}
 else if((e.ctrlKey||e.metaKey)&&e.code==='KeyV'){e.preventDefault();clipPaste();}else if((e.ctrlKey||e.metaKey)&&e.code==='KeyD'){e.preventDefault();dupSel();}
 else if(MS.size&&!DRAFT&&/^(Arrow(Left|Right|Up|Down)|PageUp|PageDown)$/.test(e.key)){e.preventDefault();const s=(GRID||10)*(e.shiftKey?10:1);nudge({ArrowLeft:[-s,0,0],ArrowRight:[s,0,0],ArrowUp:[0,s,0],ArrowDown:[0,-s,0],PageUp:[0,0,-s],PageDown:[0,0,s]}[e.key]);}
 else if(DRAFT&&/^Arrow(Left|Right|Up|Down)$/.test(e.key)&&(LINE_T(DRAFT.k)||DRAFT.k==='mv'||DRAFT.k==='tp')){e.preventDefault();const a={ArrowRight:0,ArrowUp:1,ArrowLeft:2,ArrowDown:-1}[e.key];LOCK=LOCK===a?-1:a;msg(LOCK<0?'הנעילה בוטלה':AXNM[LOCK]+' נעול — חץ שוב משחרר');}
 else if(!DRAFT&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&SKEY[e.code]){e.preventDefault();setTool(SKEY[e.code]);}
 else if(/^[0-9.\-x\/*]$/i.test(e.key)&&DRAFT){const i=ui.querySelector('[data-c=len]');if(i.style.display!=='none'){e.preventDefault();i.focus();i.value=(DRAFT.k==='pf'||DRAFT.k==='mv'||LINE_T(DRAFT.k)?'':i.value)+e.key;}}}
function view(v,k){const c=camS;if(v==='iso'){c.th=-Math.PI/4;c.ph=Math.PI/5;}else if(v==='front'){c.th=0;c.ph=0;}else if(v==='side'){c.th=Math.PI/2;c.ph=0;}else if(v==='top'){c.th=0;c.ph=1.5707;}fitAll(k);preview();}
function bbox(){const TH=T(),b=new TH.Box3();root.children.forEach(o=>{if(o.isMesh||o.isLine){if(o.geometry){o.geometry.computeBoundingBox();b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}}});return b.isEmpty()?null:b;}
function fitAll(k){const b=bbox();if(b){const c=b.getCenter(new (T().Vector3)()),s=b.getSize(new (T().Vector3)());camS.tx=c.x;camS.ty=c.y;camS.tz=c.z;const asp=canvas&&canvas.clientHeight?canvas.clientWidth/canvas.clientHeight:1.5;camS.dist=Math.max(k?300:800,Math.max(s.x,s.y,s.z)*(k||1.9)/Math.min(1,k?1:asp));}else{camS.tx=0;camS.ty=0;camS.tz=0;camS.dist=4500;}draw();}
/* ---------- cut list ---------- */
function cutRows(){const f3=state.f3,mem={},pl={},dr={},wd={};
 f3.items.forEach(it=>{if(it.k==='mem'){const L=Math.round(V.len(V.sub(it.b,it.a))),c=[endCut(it,0),endCut(it,1)].map(n=>n?'45°':'90°').join(' / '),k=it.prof+'|'+L+'|'+c;mem[k]=mem[k]||{p:it.prof,L,c,n:0};mem[k].n++;}
  else if(it.k==='ext'){const ring=shapeOf(it.s).map(([x,y])=>[x,y]),xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]),w=Math.round(Math.max(...xs)-Math.min(...xs)),h=Math.round(Math.max(...ys)-Math.min(...ys)),t=Math.round(Math.abs(+it.d)),k=t+'|'+w+'|'+h+'|'+(it.holes||[]).length;
   pl[k]=pl[k]||{t,w,h,holes:(it.holes||[]).length,kg:extKg(it),n:0};pl[k].n++;}
  else if(it.k==='ring'){const L=Math.round(2*Math.PI*it.r),c='מגולגל Ø'+Math.round(it.r*2),k=it.prof+'|'+L+'|'+c;mem[k]=mem[k]||{p:it.prof,L,c,n:0};mem[k].n++;}
  else if(it.k==='drill'){const k=r1(it.r*2);dr[k]=(dr[k]||0)+1;}
  else if(it.k==='weld'){const L=weldLen(it);if(L){const k='a'+it.sz;wd[k]=wd[k]||{n:0,L:0};wd[k].n++;wd[k].L+=L;}}});
 return {mem:Object.values(mem).sort((a,b)=>a.p.localeCompare(b.p)||b.L-a.L),pl:Object.values(pl),dr,wd};}
function cutHTML(){const C=cutRows();let tot=0;let h=`<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:rgba(127,127,127,.2)"><th style="text-align:right;padding:5px">פרופיל</th><th>אורך</th><th>חיתוך</th><th>כמות</th><th>ק״ג</th></tr>`;
 C.mem.forEach(r=>{const kg=F3.kgm(r.p)*r.L/1000*r.n;tot+=kg;h+=`<tr style="border-top:1px solid #e3e6ea"><td style="padding:5px">${esc(PROF[r.p]?PROF[r.p].n:r.p)}</td><td style="text-align:center">${r.L}</td><td style="text-align:center">${r.c}</td><td style="text-align:center">${r.n}</td><td style="text-align:center">${kg.toFixed(1)}</td></tr>`;});
 C.pl.forEach(r=>{const kg=r.kg*r.n;tot+=kg;h+=`<tr style="border-top:1px solid #e3e6ea"><td style="padding:5px">פח / לוח ${r.t} מ״מ${r.holes?' · '+r.holes+' חורים':''}</td><td style="text-align:center">${r.w}×${r.h}</td><td style="text-align:center">—</td><td style="text-align:center">${r.n}</td><td style="text-align:center">${kg.toFixed(1)}</td></tr>`;});
 Object.entries(C.dr).forEach(([d,n])=>{h+=`<tr style="border-top:1px solid #e3e6ea"><td style="padding:5px">קידוח Ø${d}</td><td></td><td></td><td style="text-align:center">${n}</td><td></td></tr>`;});
 Object.entries(C.wd).forEach(([a,w])=>{h+=`<tr style="border-top:1px solid #e3e6ea"><td style="padding:5px">ריתוך ${a}</td><td style="text-align:center">${(w.L/1000).toFixed(2)} מ׳</td><td></td><td style="text-align:center">${w.n}</td><td></td></tr>`;});
 const sumL={};C.mem.forEach(r=>{sumL[r.p]=(sumL[r.p]||0)+r.L*r.n;});
 h+=`<tr style="border-top:2px solid #111;font-weight:800"><td style="padding:5px">סה״כ משקל</td><td></td><td></td><td></td><td style="text-align:center">${tot.toFixed(1)}</td></tr></table>`;
 h+=`<div style="margin-top:10px;font-size:12.5px;color:#555">אורך כולל לפי פרופיל (לקניית מוטות של 6 מ׳): ${Object.entries(sumL).map(([p,L])=>`${esc(PROF[p]?PROF[p].n:p)} — ${(L/1000).toFixed(2)} מ׳ (${Math.ceil(L/6000)} מוטות)`).join(' · ')||'—'}</div>`;return {h,tot,C,sumL};}
function cutDialog(){modal('רשימת חיתוך ומשקל',cutHTML().h,[{t:'סגור'}]);}
/* ---------- PDF: iso + front + side + top on one sheet, the cut list on a second ---------- */
function shot(v,w,h){const keep=Object.assign({},camS),ko=ORTHO;ORTHO=true;view(v,1.25);const sz=R.getSize(new (T().Vector2)()),pr=R.getPixelRatio();
 R.setPixelRatio(1);R.setSize(w,h,false);R.setClearColor(0xffffff);const hk=helpers.visible,gk=grid.visible;helpers.visible=false;grid.visible=false;const ol=root.children.filter(c=>c.userData.ol||(c.userData.hv));ol.forEach(c=>{c.userData.vk=c.visible;if(c.userData.ol)c.visible=false;});hovSet(null);placeCam();
 const a=w/h;ocam.left=ocam.bottom*a;ocam.right=ocam.top*a;ocam.updateProjectionMatrix();R.render(scene,ocam);const url=canvas.toDataURL('image/png');
 helpers.visible=hk;grid.visible=gk;ol.forEach(c=>{c.visible=c.userData.vk!==false;});R.setClearColor(0xeef1f4);R.setPixelRatio(pr);R.setSize(sz.x,sz.y,false);Object.assign(camS,keep);ORTHO=ko;resize();return url;}
function pdf(){if(!state.f3.items.length){toast('אין עדיין מה להדפיס');return;}const W=420,H=297,t=pdfDefaults(),tb=tbSVG(t,W,H,1,2,'ללא קנה מידה'),y1=tb.y0-4,x0=30,x1=W-20,cw=(x1-x0)/2,ch=(y1-20)/2;
 const V4=[['iso','איזומטרי'],['front','חזית'],['side','צד'],['top','מבט על']],imgs=V4.map(([v])=>shot(v,1200,Math.round(1200*ch/cw)));
 let s='';V4.forEach(([v,n],i)=>{const x=x0+(i%2)*cw,y=20+Math.floor(i/2)*ch;s+=`<rect x="${x+1}" y="${y+1}" width="${cw-2}" height="${ch-2}" fill="none" stroke="#9ca3af" stroke-width=".3"/><image href="${imgs[i]}" x="${x+3}" y="${y+7}" width="${cw-6}" height="${ch-10}" preserveAspectRatio="xMidYMid meet"/><text x="${x+cw-4}" y="${y+5.5}" font-size="4" font-family="Arial" font-weight="700" text-anchor="start" direction="rtl">${n}</text>`;});
 const p1=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm">${pageFrame(W,H,true)}${s}${tb.s}</svg>`;
 const C=cutRows(),tb2=tbSVG(Object.assign({},t,{title:(t.title||state.name)+' — רשימת חיתוך'}),W,H,2,2,'—');let y=26,s2='';const R0=W-20,rh=7,cols=[[R0,'פרופיל / חלק'],[R0-150,'אורך / מידות'],[R0-200,'חיתוך'],[R0-240,'כמות'],[R0-270,'ק״ג']];
 const TX=(x,yy,str,sz,w=400)=>`<text x="${x-2}" y="${yy}" font-size="${sz}" font-family="Arial" font-weight="${w}" text-anchor="start" direction="rtl">${esc(String(str))}</text>`;
 s2+=`<rect x="${x0}" y="${y}" width="${R0-x0}" height="${rh}" fill="#e5e7eb" stroke="#000" stroke-width=".3"/>`+cols.map(([x,n])=>TX(x,y+4.8,n,3.4,700)).join('');y+=rh;let tot=0;
 const row=c=>{if(y+rh>tb2.y0-6)return;s2+=`<rect x="${x0}" y="${y}" width="${R0-x0}" height="${rh}" fill="#fff" stroke="#000" stroke-width=".2"/>`+c.map((v,i)=>TX(cols[i][0],y+4.8,v,3.2)).join('');y+=rh;};
 C.mem.forEach(r=>{const kg=F3.kgm(r.p)*r.L/1000*r.n;tot+=kg;row([PROF[r.p]?PROF[r.p].n:r.p,r.L,r.c,r.n,kg.toFixed(1)]);});
 C.pl.forEach(r=>{const kg=r.kg*r.n;tot+=kg;row([`פח ${r.t} מ״מ${r.holes?' · '+r.holes+' חורים':''}`,`${r.w}×${r.h}`,'—',r.n,kg.toFixed(1)]);});
 Object.entries(C.dr).forEach(([d,n])=>row([`קידוח Ø${d}`,'','',n,'']));Object.entries(C.wd).forEach(([a,w])=>row([`ריתוך ${a}`,`${(w.L/1000).toFixed(2)} מ׳`,'',w.n,'']));row(['סה״כ משקל','','','',tot.toFixed(1)]);
 const p2=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm">${pageFrame(W,H,true)}${s2}${tb2.s}</svg>`;
 showPreview({svgs:[p1,p2],SZ:[[W,H],[W,H]],W,H,fname:safeName((t.dwgno?t.dwgno+'_':'')+(state.name||'frame'))+'.pdf',t});}
/* ---------- what the drawing tool already does, here too: hover highlight, right-click menu, clipboard, arrow keys ---------- */
let HOVID=null;
function hovSet(id){if(id===HOVID)return;const TH=T(),M=mats();if(!M.hov){M.hov=new TH.MeshStandardMaterial({color:0x93c5fd,metalness:.25,roughness:.5});M.lnHov=new TH.LineBasicMaterial({color:0x2563eb,depthTest:false});}
 root.children.forEach(o=>{if(o.userData.hv){o.material=o.userData.hv;delete o.userData.hv;}});HOVID=id;if(!id||MS.has(id)){draw();return;}
 root.children.forEach(o=>{if(o.userData.id!==id||o.isLineSegments||o.isSprite)return;if(o.isMesh){o.userData.hv=o.material;o.material=M.hov;}else if(o.isLine&&o.userData.ol){o.userData.hv=o.material;o.material=M.lnHov;}});draw();}
function hoverSel(e){if(e.pointerType==='mouse'&&!drag&&(FACE_T(TOOL)||TOOL==='weld')){faceHov(e);return;}if((TOOL!=='sel'&&TOOL!=='as')||drag||e.pointerType!=='mouse'){if(HOVID)hovSet(null);return;}const dd=pickDD(e),id=dd?null:pickAny(e);hovSet(id);canvas.style.cursor=dd?'pointer':id?(MS.has(id)?'move':'pointer'):'crosshair';}
let CLIP=null;try{CLIP=JSON.parse(localStorage.getItem('ohadcad.f3clip')||'null');}catch(e){}
function selWithKids(){return state.f3.items.filter(i=>MS.has(i.id)||(i.on&&MS.has(i.on)));}
function clipCopy(cut){const src=selWithKids();if(!src.length)return;CLIP=JSON.parse(JSON.stringify(src));try{localStorage.setItem('ohadcad.f3clip',JSON.stringify(CLIP));}catch(e){}
 if(cut){delSel();msg(src.length+' נגזרו');}else msg(src.length+' הועתקו — Ctrl+V להדבקה');}
function pasteItems(src,d){const map={},ids=[];src.forEach(s=>{map[s.id]=uid();});src.forEach(s=>{const c=JSON.parse(JSON.stringify(s));c.id=map[s.id];if(c.on&&map[c.on])c.on=map[c.on];moveItem(c,d);state.f3.items.push(c);if(!c.on||!map[s.on])ids.push(c.id);});MS=new Set(ids);SEL=ids[ids.length-1]||null;save();}
function clipPaste(){if(!CLIP||!CLIP.length){msg('אין מה להדביק');return;}const g=GRID||50;pasteItems(CLIP,[g*2,0,g*2]);CLIP=JSON.parse(JSON.stringify(state.f3.items.filter(i=>MS.has(i.id)||(i.on&&MS.has(i.on)))));msg(MS.size+' הודבקו — אפשר להזיז בחיצים');}
function dupSel(){const src=selWithKids();if(!src.length)return;const g=GRID||50;pasteItems(src,[g*2,0,0]);msg('שוכפל — אפשר להזיז בחיצים או לפי מרחק במאפיינים');}
function nudge(d){if(!MS.size)return;moveSel(d);save();}
function ctxMenu(e){const id=pickAny(e);if(id&&!MS.has(id))setSel([id]);let m=ui.querySelector('.f3ctx');if(!m){m=document.createElement('div');m.className='f3ctx';ui.appendChild(m);
  m.addEventListener('click',ev=>{const b=ev.target.closest('[data-x]');if(!b)return;m.style.display='none';const x=b.dataset.x;
   if(x==='props'){side();ui.querySelector('.f3side').classList.add('show');}else if(x==='copy')clipCopy();else if(x==='cut')clipCopy(1);else if(x==='paste')clipPaste();else if(x==='dup')dupSel();else if(x==='del')delSel();
   else if(x==='all')setSel(state.f3.items.map(i=>i.id));else if(x==='mem')toMem(PROFK);else if(x==='ln'){const S=ui.querySelector('.f3side [data-m=toLn]');if(S)S.click();}else if(x==='fit')view('fit');});
  addEventListener('pointerdown',ev=>{if(!m.contains(ev.target))m.style.display='none';},true);}
 const its=selItems(),hasL=its.some(i=>i.k==='ln'),hasM=its.some(i=>i.k==='mem'),I=(x,t,k,dis)=>`<button data-x="${x}"${dis?' disabled':''}><span>${t}</span>${k?`<kbd>${k}</kbd>`:''}</button>`;
 m.innerHTML=(its.length?I('props','מאפיינים')+(hasL?I('mem','הפוך לפרופיל — '+(PROF[PROFK]?PROF[PROFK].n:'')):'')+(hasM&&!hasL?I('ln','חזור לקו מתאר'):'')+'<hr>'+I('copy','העתק','Ctrl+C')+I('cut','גזור','Ctrl+X')+I('dup','שכפל','Ctrl+D'):'')+I('paste','הדבק','Ctrl+V',!(CLIP&&CLIP.length))+'<hr>'+I('all','בחר הכל','Ctrl+A')+I('fit','התאם למסך')+(its.length?'<hr>'+I('del','מחק','Delete').replace('<button','<button class="dng"'):'');
 m.style.display='block';const r=ui.getBoundingClientRect(),w=m.offsetWidth,h=m.offsetHeight;m.style.left=Math.max(4,Math.min(e.clientX,r.width-w-4))+'px';m.style.top=Math.max(4,Math.min(e.clientY,r.height-h-4))+'px';}
function help(){modal('מסגרות 3D — איך עובדים',`<div style="line-height:1.8;font-size:14px">
 <b>קו מתאר / תיבה:</b> קודם בונים את הצורה בקווים (קו מתאר — לחיצות או אורך מוקלד; תיבה — רוחב×עומק×גובה), ואז בוחרים קווים וסוג ברזל ברשימה — הקווים הופכים לפרופילים, עם חיתוך 45° בפינות. ארבעה קווים סגורים באותו מישור → "צור פח על הפאה".<br>
 <b>פרופיל:</b> כמו קו מתאר, אבל ישר בסוג הברזל שברשימה.<br>
 <b>מלבן / עיגול / קו שבור + משוך / דחוף:</b> צורה על משטח העבודה (רצפה / חזית / צד / פאה), עומק ו-Enter → חלק מוצק. ⇅ הופך כיוון; לתוך לוח = חור, עיגול לתוך פרופיל = קידוח.<br>
 <b>מידות:</b> בזמן השרטוט מוצגות המידות של החלק (כתום) והמרחק לחלק הקרוב ולרצפה (כחול). חלק שנבחר מציג אותן גם אחר כך — לחיצה על מספר ומקלידים מידה / מרחק חדשים.<br>
 <b>בחירה:</b> לחיצה; Shift + לחיצה מוסיפה; גרירה = מלבן בחירה (משמאל לימין — רק מה שכולו בפנים, מימין לשמאל — כל מה שנוגע); בטלפון הקשה מסמנת / מבטלת. מקש ימני — תפריט. Ctrl+A / C / X / V / D, Delete, חיצים מזיזים לפי הרשת (Shift ×10; ↑↓ = גובה, PageUp / PageDown = עומק), Esc מבטל.<br>
 <b>תצוגה:</b> במחשב — גרירה עם הגלגלת לחוצה מסובבת, Shift + גלגלת לחוצה או גרירה במקש הימני מזיזים, גלגול מקרב. בטלפון — אצבע אחת מסובבת, שתי אצבעות מזיזות ומקרבות.<br>
 <b>פלט:</b> רשימת חיתוך עם משקלים ו-PDF עם ארבעה מבטים ורשימת החיתוך (קווי מתאר בלי פרופיל לא נכנסים).</div>`,[{t:'הבנתי'}]);}
/* ---------- show / hide ---------- */
F3.cmd=ds=>{if(!ui)return;doCmd(ds);};F3.tool=()=>TOOL;F3.optEl=()=>ui&&ui.querySelector('.f3opt');F3.optHome=()=>{const o=$opt;if(o&&ui&&o.parentNode!==ui.querySelector('.f3rbw'))ui.querySelector('.f3rbw').appendChild(o);};
let $opt=null;let ELK=null;let AXL=(()=>{try{return localStorage.getItem('ohadcad.f3axl')!=='0';}catch(e){return true;}})();
function axlToggle(){AXL=!AXL;try{localStorage.setItem('ohadcad.f3axl',AXL?'1':'0');}catch(e){}if(ui)ui.querySelectorAll('[data-a=axl]').forEach(b=>b.classList.toggle('on',AXL));msg(AXL?'90°: קווים רק בכיוונים ישרים (X / Y / Z)':'90° כבוי: קו בכל כיוון');if(typeof acSync==='function')try{acSync();}catch(e){}}
function q$(k){return ($opt&&$opt.querySelector(k))||(ui&&ui.querySelector(k));}
F3.__draft=()=>DRAFT&&{k:DRAFT.k,id:DRAFT.f&&DRAFT.f.id,n:DRAFT.n,t:DRAFT.t};F3.__proj=P=>project(P).map(Math.round);F3.__face=(x,y)=>!!faceUnder({clientX:x,clientY:y});F3.__cam=()=>({tx:Math.round(camS.tx),ty:Math.round(camS.ty),tz:Math.round(camS.tz),d:Math.round(camS.dist),th:+camS.th.toFixed(2)});
F3.ribbon=(E,proj,ui0)=>{const C=(ic,n,ds,tip,big)=>E(ic,n,()=>F3.cmd(ds),tip,ds.t?()=>TOOL===ds.t:null,big);
 return [{k:'home',t:'בית',g:[
  {t:'הוספה',it:[C('f3mem','פרופיל',{t:'mem'},'פרופיל בסוג שנבחר: נקודת התחלה ונקודת סוף, או אורך ו-Enter',1),[C('f3box','תיבה',{t:'box'},'תיבה: רוחב × עומק × גובה → 12 קווי מתאר'),C('dims','מידה',{t:'dim'},'מידה בין שתי נקודות')]]},
  {t:'שרטוט',it:[C('f3ln','קו מתאר',{t:'ln'},'קווים בלי פרופיל — אחר כך בוחרים להם סוג ברזל',1),[C('rect','מלבן',{t:'rect'},'מלבן על משטח העבודה'),C('circle','עיגול',{t:'circ'},'עיגול על משטח העבודה'),C('f3poly','קו שבור',{t:'poly'},'צורה חופשית על משטח העבודה')],[C('f3pp','משוך / דחוף',{t:'pp'},'משוך / דחוף (P): לחיצה על פאה, הזזת העכבר או הקלדת מרחק; פאה של גוף מאריכה אותו'),C('select','בחירה',{t:'sel'},'בחירה (Shift = הוספה, גרירה = מלבן בחירה)')]]},
  {t:'שינוי',it:[[C('copy','שכפול',{a:'dup'},'שכפול (Ctrl+D)'),C('rot','סיבוב',{a:'rot'},'סיבוב 90° סביב הציר האנכי'),C('mir','מראה',{a:'mir'},'היפוך שמאל ↔ ימין')],[C('del','מחיקה',{a:'del'},'מחק את הנבחר (Delete)'),C('f3all','בחר הכל',{a:'all'},'בחר הכל (Ctrl+A)')],[C('move','הזז / העתק',{t:'mv'},'הזזה (M): נקודת בסיס ואז יעד, עם הצמדה; Ctrl = העתקה, ואחריה x5 / ‎/5'),C('f3tape','סרט מדידה',{t:'tape'},'סרט מדידה (T): מקו — קו עזר מקביל במרחק; מנקודה — נקודת עזר'),C('f3er','מחק',{t:'er'},'מחק (E): לחיצה על קו / פאה / חלק')]]},
  {t:'עיבוד',it:[C('f3hole','קדח',{t:'hole'},'קדח במידות: לחץ על פאה של פרופיל או פח',1),[C('f3weld','ריתוך',{t:'weld'},'ריתוך במפגש: לחץ על פרופיל ליד המפגש'),C('f3weld','רתך הכל',{a:'weldall'},'הוסף ריתוך לכל המפגשים שאין בהם')]]},
  {t:'ברזל ומשטח',it:[C('f3as','סמן לברזל',{t:'as'},'בוחרים סוג אלמנט ברשימה, ואז כל לחיצה על קו מתאר הופכת אותו לברזל (גרירה = הרבה בבת אחת)',1),'#f3opt']},
  {t:'מאפיינים',it:[C('props','מאפיינים',{a:'props'},'מאפייני הנבחר',1)]},
  {t:'עזרה',it:[C('help','עזרה',{a:'help'},'איך עובדים',1)]}]},
 proj,
 {k:'view',t:'תצוגה',g:[
  {t:'עזרים',it:[E('f3axl','90°',()=>F3.cmd({a:'axl'}),'90° (F8): דולק = קווים רק בכיוונים ישרים; כבוי = בכל כיוון',()=>AXL,1)]},
  {t:'ניווט',it:[C('fit','התאם',{v:'fit'},'התאם למסך',1),[C('f3iso','איזומטרי',{v:'iso'},'מבט איזומטרי'),C('f3front','חזית',{v:'front'},'מבט חזית')],[C('f3side','צד',{v:'side'},'מבט צד'),C('f3top','מבט על',{v:'top'},'מבט מלמעלה')]]},
  ...ui0]},
 {k:'out',t:'פלט',g:[
  {t:'ייצור',it:[C('f3cut','רשימת חיתוך',{a:'cut'},'רשימת חיתוך ומשקל',1),[C('f3pdf','PDF',{a:'pdf'},'PDF: ארבעה מבטים ורשימת חיתוך'),E('exp','הורד קובץ',()=>saveFile(safeName(state.name)+'.json',JSON.stringify(state)),'הורד קובץ פרויקט (JSON)')]]}]}];};
F3.show=function(){if(!state.f3)return;if(!ui)build();$opt=ui.querySelector('.f3opt');$opt.id='f3opt';ui.style.display='';F3.shown=true;document.body.classList.add('f3on');if(typeof ACAD!=='undefined'&&ACAD&&typeof acBuild==='function')acBuild();useOrder();resize();F3.built='';rebuild();side();preview();const nm=ui.querySelector('.nm');if(nm)nm.textContent=state.name||'';if(!state.f3.items.length){camS.tx=500;camS.ty=300;camS.tz=-500;camS.dist=4500;draw();}else fitAll();};
F3.hide=function(){if(ui)ui.style.display='none';F3.shown=false;document.body.classList.remove('f3on');F3.optHome();if(typeof ACAD!=='undefined'&&ACAD&&typeof acBuild==='function')acBuild();};
F3.pdf=()=>pdf();F3.cut=()=>cutDialog();F3.select=ids=>setSel(ids);
// a small iso picture for the home screen's cards
F3.thumb=function(f3){const L=[];const pr=P=>[(P[0]-P[2])*.866,-(P[1])+(P[0]+P[2])*.5];(f3.items||[]).forEach(it=>{if(CIRC_T(it.k)){for(let i=0;i<24;i++){const f=j=>pr(fromPl(it.pl,it.x+it.r*Math.cos(j/24*Math.PI*2),it.y+it.r*Math.sin(j/24*Math.PI*2),0));L.push([f(i),f(i+1)]);}}if(it.k==='mem'||it.k==='ln')L.push([pr(it.a),pr(it.b)]);else if(it.k==='ext'){const r=shapeOf(it.s).map(([u,v])=>pr(fromPl(it.pl,u,v,0)));for(let i=0;i<r.length;i++)L.push([r[i],r[(i+1)%r.length]]);}});
 if(!L.length)return '<span class="no">🧱</span>';let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;L.forEach(s=>s.forEach(([x,y])=>{x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}));const w=Math.max(1,x1-x0),h=Math.max(1,y1-y0),pad=Math.max(w,h)*.08;
 return `<svg viewBox="${x0-pad} ${y0-pad} ${w+2*pad} ${h+2*pad}" preserveAspectRatio="xMidYMid meet"><g stroke="#64748b" stroke-width="${Math.max(w,h)/120}" stroke-linecap="round">${L.map(([a,b])=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`).join('')}</g></svg>`;};
})();
