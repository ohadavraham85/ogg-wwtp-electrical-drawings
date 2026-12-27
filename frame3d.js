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
[[100,55,4.1,5.7],[120,64,4.4,6.3],[140,73,4.7,6.9],[160,82,5,7.4],[200,100,5.6,8.5]].forEach(([h,b,tw,tf])=>P(`ipe${h}`,`IPE ${h}`,'i',{h,b,tw,tf}));
[[96,100,5,8,100],[114,120,5,8,120],[133,140,5.5,8.5,140],[152,160,6,9,160]].forEach(([h,b,tw,tf,nm])=>P(`hea${nm}`,`HEA ${nm}`,'i',{h,b,tw,tf}));
[[20,3],[30,5],[40,5],[50,5],[60,8],[80,10],[100,10]].forEach(([b,t])=>P(`fl${b}x${t}`,`פלח ${b}×${t}`,'flat',{b,t}));
F3.PROF=PROF;
// a profile's section: outer ring + holes, centred on its box; w / h its box
function secOf(k){const p=PROF[k]||PROF['shs40x2'],d=p.d,circ=(r,n=40)=>Array.from({length:n},(_,i)=>[r*Math.cos(i/n*Math.PI*2),r*Math.sin(i/n*Math.PI*2)]),rect=(w,h)=>[[-w/2,-h/2],[w/2,-h/2],[w/2,h/2],[-w/2,h/2]];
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
let R,scene,cam,ocam,root,grid,helpers,canvas,ui,ray,TOOL='sel',SEL=null,DRAFT=null,WP=null,GRID=50,ORTHO=true,camS={tx:0,ty:300,tz:0,dist:4500,th:-Math.PI/4,ph:Math.PI/5};
const PLANES={floor:{o:[0,0,0],u:[1,0,0],v:[0,0,-1],n:[0,1,0],nm:'רצפה'},front:{o:[0,0,0],u:[1,0,0],v:[0,1,0],n:[0,0,1],nm:'חזית'},side:{o:[0,0,0],u:[0,0,-1],v:[0,1,0],n:[1,0,0],nm:'צד'}};
let PROFK='shs40x2';try{PROFK=localStorage.getItem('ohadcad.f3prof')||PROFK;}catch(e){}
function css(){if(document.getElementById('f3css'))return;const st=document.createElement('style');st.id='f3css';st.textContent=`
#f3{position:fixed;inset:0;z-index:18;background:#eef1f4;display:flex;flex-direction:column;direction:rtl;font-family:Heebo,Arial,sans-serif}
body.homeon #f3{display:none}
#f3 .f3top{display:flex;align-items:center;gap:6px;padding:6px 8px;background:#1b1f24;color:#fff;flex:none;overflow-x:auto;scrollbar-width:none}
#f3 .f3top::-webkit-scrollbar{display:none}
#f3 button{flex:none;font:600 13px Heebo,Arial,sans-serif;padding:7px 10px;border-radius:8px;border:1px solid #3a414b;background:#262c33;color:#e8eaed;cursor:pointer;white-space:nowrap}
#f3 button.on{background:#f59e0b;color:#111;border-color:#f59e0b}
#f3 button.pri{background:#f59e0b;color:#111;border-color:#f59e0b}
#f3 .sep{width:1px;align-self:stretch;background:#3a414b;margin:0 3px;flex:none}
#f3 .nm{font-weight:800;font-size:14px;margin-inline:6px;white-space:nowrap;max-width:30vw;overflow:hidden;text-overflow:ellipsis}
#f3 select,#f3 input{font:600 13px Heebo,Arial,sans-serif;padding:6px 8px;border-radius:8px;border:1px solid #3a414b;background:#11151a;color:#fff;flex:none}
#f3 .f3cv{flex:1;position:relative;min-height:0;touch-action:none}
#f3 canvas{display:block;width:100%;height:100%}
#f3 .f3hint{position:absolute;bottom:10px;right:10px;left:10px;display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;pointer-events:none}
#f3 .f3hint>*{pointer-events:auto}
#f3 .f3msg{background:rgba(20,24,29,.88);color:#fff;padding:7px 12px;border-radius:10px;font-size:13px;max-width:92vw}
#f3 .f3side{position:absolute;top:10px;left:10px;width:min(270px,80vw);max-height:calc(100% - 70px);overflow:auto;background:#fff;color:#111;border:1px solid #d0d5db;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,.18);padding:10px;font-size:13px;display:none}
#f3 .f3side.show{display:block}
#f3 .f3side h4{margin:0 0 8px;font-size:14px}
#f3 .f3side label{display:block;margin:8px 0 3px;color:#555;font-size:12px}
#f3 .f3side input,#f3 .f3side select{width:100%;box-sizing:border-box;background:#f6f7f9;color:#111;border-color:#cfd5dc}
#f3 .f3side .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
#f3 .f3side button{background:#f1f3f5;color:#111;border-color:#cfd5dc;padding:6px 9px}
#f3 .f3side button.pri{background:#f59e0b;border-color:#f59e0b}
#f3 .f3views{position:absolute;top:10px;right:10px;display:flex;flex-direction:column;gap:5px}
#f3 .f3views button{background:rgba(27,31,36,.85)}
@media (max-width:600px){#f3 button{padding:7px 8px;font-size:12px}#f3 .nm{display:none}}
`;document.head.appendChild(st);}
const TOOLS=[['sel','👆 בחירה'],['mem','📏 פרופיל'],['rect','▭ מלבן'],['circ','◯ עיגול'],['poly','⬠ קו שבור'],['pp','⇕ משוך / דחוף'],['dim','↔ מידה']];
function build(){css();const el=document.createElement('div');el.id='f3';
 el.innerHTML=`<div class="f3top"><button data-a="home" title="מסך הבית">🏠</button><span class="nm"></span><button data-a="undo" title="בטל">↶</button><button data-a="redo" title="בצע שוב">↷</button><span class="sep"></span>
  ${TOOLS.map(([k,t])=>`<button data-t="${k}">${t}</button>`).join('')}<span class="sep"></span>
  <select data-c="prof" title="פרופיל">${Object.keys(PROF).map(k=>`<option value="${k}">${PROF[k].n}</option>`).join('')}</select>
  <select data-c="wp" title="משטח עבודה"><option value="floor">משטח: רצפה</option><option value="front">משטח: חזית</option><option value="side">משטח: צד</option><option value="face">משטח: פאה שאלחץ עליה</option></select>
  <label style="font-size:12px;color:#aab">גובה <input data-c="elev" type="number" value="0" step="10" style="width:70px"></label>
  <select data-c="grid" title="הצמדה לרשת"><option value="10">רשת 10</option><option value="50" selected>רשת 50</option><option value="100">רשת 100</option><option value="0">בלי רשת</option></select>
  <span class="sep"></span><button data-a="del" title="מחק את הנבחר (Delete)">🗑 מחק</button><button data-a="cut" title="רשימת חיתוך ומשקל">📋 רשימת חיתוך</button><button data-a="pdf" title="PDF: שלושה מבטים, איזומטרי ורשימת חיתוך">🖨 PDF</button><button data-a="help">❓</button></div>
  <div class="f3cv"><div class="f3views"><button data-v="iso">איזו</button><button data-v="front">חזית</button><button data-v="side">צד</button><button data-v="top">למעלה</button><button data-v="fit">⤢ הכל</button></div>
  <div class="f3side"></div><div class="f3hint"><span class="f3msg"></span><input data-c="len" type="number" placeholder="אורך / עומק מ״מ" style="width:130px;display:none"><button data-a="ok" class="pri" style="display:none">✓</button><button data-a="flip" style="display:none">⇅ כיוון</button><button data-a="esc" style="display:none">✕</button></div></div>`;
 document.body.appendChild(el);ui=el;const cv=el.querySelector('.f3cv');
 const TH=T();R=new TH.WebGLRenderer({antialias:true,preserveDrawingBuffer:true});R.setPixelRatio(Math.min(2,devicePixelRatio||1));R.setClearColor(0xeef1f4);canvas=R.domElement;cv.insertBefore(canvas,cv.firstChild);
 scene=new TH.Scene();cam=new TH.PerspectiveCamera(40,1,10,200000);ocam=new TH.OrthographicCamera(-1,1,1,-1,-100000,100000);
 scene.add(new TH.HemisphereLight(0xffffff,0x8899aa,1.1));const dl=new TH.DirectionalLight(0xffffff,1.3);dl.position.set(3,5,4);scene.add(dl);const dl2=new TH.DirectionalLight(0xffffff,.5);dl2.position.set(-4,2,-3);scene.add(dl2);
 root=new TH.Group();scene.add(root);helpers=new TH.Group();scene.add(helpers);ray=new TH.Raycaster();
 el.querySelector('[data-c=prof]').value=PROFK;
 el.addEventListener('click',onUi);el.addEventListener('change',onUiChange);
 el.querySelector('[data-c=len]').addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();typedOk();}if(e.key==='Escape')cancel();});
 el.querySelector('[data-c=len]').addEventListener('input',()=>{if(DRAFT&&DRAFT.k==='pp'){const v=parseFloat(el.querySelector('[data-c=len]').value);if(isFinite(v)&&v>0){DRAFT.d=v;preview();}}});
 bindPointer();addEventListener('resize',resize);addEventListener('keydown',onKey);setTool('sel');}
function resize(){if(!F3.shown||!canvas)return;const cv=ui.querySelector('.f3cv'),w=cv.clientWidth,h=cv.clientHeight;R.setSize(w,h,false);cam.aspect=w/Math.max(1,h);cam.updateProjectionMatrix();draw();}
function curCam(){return ORTHO?ocam:cam;}
function placeCam(){const TH=T(),c=camS,ph=Math.max(-1.55,Math.min(1.55,c.ph));c.ph=ph;const dir=new TH.Vector3(Math.cos(ph)*Math.sin(c.th),Math.sin(ph),Math.cos(ph)*Math.cos(c.th));
 const tgt=new TH.Vector3(c.tx,c.ty,c.tz),eye=tgt.clone().add(dir.multiplyScalar(c.dist));[cam,ocam].forEach(k=>{k.position.copy(eye);k.up.set(0,1,0);if(Math.abs(ph)>1.54)k.up.set(-Math.sin(c.th),0,-Math.cos(c.th));k.lookAt(tgt);});
 const w=canvas?canvas.clientWidth:1,h=canvas?canvas.clientHeight:1,hh=c.dist*Math.tan(20*Math.PI/180);ocam.left=-hh*w/Math.max(1,h);ocam.right=hh*w/Math.max(1,h);ocam.top=hh;ocam.bottom=-hh;ocam.near=-c.dist*20;ocam.far=c.dist*20;ocam.updateProjectionMatrix();cam.near=c.dist/200;cam.far=c.dist*50;cam.updateProjectionMatrix();}
function draw(){if(!R)return;placeCam();R.render(scene,curCam());}
F3.draw=draw;
/* ---------- scene from state ---------- */
const MAT={};function mats(){const TH=T();if(MAT.mem)return MAT;MAT.mem=new TH.MeshStandardMaterial({color:0x9aa3ad,metalness:.35,roughness:.55});MAT.ext=new TH.MeshStandardMaterial({color:0x7f96ad,metalness:.3,roughness:.6});
 MAT.sel=new TH.MeshStandardMaterial({color:0xf59e0b,metalness:.2,roughness:.5});MAT.drill=new TH.MeshBasicMaterial({color:0x1f2937});MAT.edge=new TH.LineBasicMaterial({color:0x1f2937});MAT.dim=new TH.LineBasicMaterial({color:0x2563eb});
 MAT.draft=new TH.MeshBasicMaterial({color:0xf59e0b,transparent:true,opacity:.35,side:TH.DoubleSide,depthTest:false});MAT.dline=new TH.LineBasicMaterial({color:0xf59e0b,depthTest:false});return MAT;}
function textSprite(t,px){const TH=T(),c=document.createElement('canvas'),g=c.getContext('2d');g.font='700 44px Arial';const w=Math.ceil(g.measureText(t).width)+24;c.width=w;c.height=60;g.font='700 44px Arial';g.fillStyle='#fff';g.fillRect(0,0,w,60);g.strokeStyle='#2563eb';g.lineWidth=3;g.strokeRect(1.5,1.5,w-3,57);g.fillStyle='#1e3a8a';g.textBaseline='middle';g.fillText(t,12,31);
 const sp=new TH.Sprite(new TH.SpriteMaterial({map:new TH.CanvasTexture(c),depthTest:false,sizeAttenuation:true}));sp.scale.set(w/60*px,px,1);sp.renderOrder=5;return sp;}
function rebuild(){if(!root)return;const TH=T(),M=mats();while(root.children.length){const c=root.children.pop();c.traverse(o=>{if(o.geometry)o.geometry.dispose();});}
 const f3=state.f3;let size=0;f3.items.forEach(it=>{let g=null,mat=it.id===SEL?M.sel:(it.k==='ext'?M.ext:M.mem);
  if(it.k==='mem')g=memGeom(it);else if(it.k==='ext')g=extGeom(it);
  else if(it.k==='drill'){const c=new TH.CylinderGeometry(it.r,it.r,it.d,32),q=new TH.Quaternion().setFromUnitVectors(new TH.Vector3(0,1,0),new TH.Vector3(...it.n));c.applyQuaternion(q);c.translate(...V.add(it.p,V.mul(it.n,it.d/2-.4)));g=c;mat=it.id===SEL?M.sel:M.drill;}
  else if(it.k==='dim'){const a=new TH.Vector3(...it.a),b=new TH.Vector3(...it.b),L=a.distanceTo(b);const ln=new TH.Line(new TH.BufferGeometry().setFromPoints([a,b]),M.dim);ln.userData.id=it.id;root.add(ln);
   const sp=textSprite(String(Math.round(L)),Math.max(40,L*.06));sp.position.copy(a.clone().add(b).multiplyScalar(.5));sp.userData.id=it.id;root.add(sp);return;}
  if(!g)return;const mesh=new TH.Mesh(g,mat);mesh.userData.id=it.id;root.add(mesh);if(it.k!=='drill'){const e=new TH.LineSegments(new TH.EdgesGeometry(g,25),M.edge);e.userData.id=it.id;e.raycast=()=>{};root.add(e);}
  g.computeBoundingSphere();size=Math.max(size,g.boundingSphere.radius+g.boundingSphere.center.length());});
 if(grid)scene.remove(grid);const span=Math.max(3000,Math.ceil(size*2.5/1000)*1000);grid=new TH.GridHelper(span,span/100,0xb8c0ca,0xd7dce2);const bb=bbox();grid.position.y=Math.min(0,bb?bb.min.y:0)-1;scene.add(grid);F3.built=JSON.stringify(f3);draw();}
F3.sync=function(){if(!F3.shown)return;if(!state.f3){F3.hide();return;}if(JSON.stringify(state.f3)!==F3.built){if(SEL&&!state.f3.items.some(i=>i.id===SEL))SEL=null;rebuild();side();}const nm=ui&&ui.querySelector('.nm');if(nm)nm.textContent=state.name||'';};
function save(){commit();F3.built='';rebuild();side();preview();}
/* ---------- pointer: orbit / pan / zoom, picking, drawing ---------- */
const PT=new Map();let drag=null,pinch=null,downAt=null;
function ndc(e){const r=canvas.getBoundingClientRect();return new (T().Vector2)((e.clientX-r.left)/r.width*2-1,-((e.clientY-r.top)/r.height)*2+1);}
function rayAt(e){ray.setFromCamera(ndc(e),curCam());return ray.ray;}
function bindPointer(){canvas.addEventListener('pointerdown',e=>{if(e.button===1)e.preventDefault();canvas.setPointerCapture(e.pointerId);PT.set(e.pointerId,{x:e.clientX,y:e.clientY});downAt={x:e.clientX,y:e.clientY,t:Date.now(),b:e.button,shift:e.shiftKey};
  if(PT.size===2){const [a,b]=[...PT.values()];pinch={d:Math.hypot(a.x-b.x,a.y-b.y),mx:(a.x+b.x)/2,my:(a.y+b.y)/2,dist:camS.dist,tx:camS.tx,ty:camS.ty,tz:camS.tz};drag=null;return;}
  // mouse: the wheel pressed turns the view, Shift + wheel or the right button pans, the left button draws / picks only;
  // touch: one finger turns (when not drawing), two fingers pan and zoom
  const mouse=e.pointerType==='mouse',mode=mouse?(e.button===2||(e.button===1&&e.shiftKey)?'pan':e.button===1?'rot':null):(e.shiftKey?'pan':'rot');
  drag={x:e.clientX,y:e.clientY,th:camS.th,ph:camS.ph,tx:camS.tx,ty:camS.ty,tz:camS.tz,mode,moved:false};});
 canvas.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault();});
 canvas.addEventListener('pointermove',e=>{if(PT.has(e.pointerId))PT.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&PT.size===2){const [a,b]=[...PT.values()],d=Math.hypot(a.x-b.x,a.y-b.y);camS.dist=Math.max(200,Math.min(200000,pinch.dist*pinch.d/Math.max(10,d)));
   panBy((a.x+b.x)/2-pinch.mx,(a.y+b.y)/2-pinch.my,pinch);draw();return;}
  if(drag&&PT.size===1){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.moved=true;
   if(drag.moved&&(drag.mode==='pan'||(drag.mode==='rot'&&(downAt.b===1||TOOL==='sel'||!DRAFT)))){if(drag.mode==='pan')panBy(dx,dy,drag);else{camS.th=drag.th-dx*.008;camS.ph=drag.ph+dy*.008;}draw();return;}}
  hover(e);});
 const up=e=>{PT.delete(e.pointerId);if(PT.size<2)pinch=null;if(!drag)return;const moved=drag.moved;drag=null;if(!moved&&downAt&&downAt.b===0)click(e);};
 canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',e=>{PT.delete(e.pointerId);drag=null;pinch=null;});
 canvas.addEventListener('contextmenu',e=>e.preventDefault());
 canvas.addEventListener('wheel',e=>{e.preventDefault();camS.dist=Math.max(200,Math.min(200000,camS.dist*Math.exp(e.deltaY*.0012)));draw();},{passive:false});}
function panBy(dx,dy,from){const TH=T(),c=curCam(),h=canvas.clientHeight||1,k=2*camS.dist*Math.tan(20*Math.PI/180)/h;const right=new TH.Vector3().setFromMatrixColumn(c.matrixWorld,0),upv=new TH.Vector3().setFromMatrixColumn(c.matrixWorld,1);
 const d=right.multiplyScalar(-dx*k).add(upv.multiplyScalar(dy*k));camS.tx=from.tx+d.x;camS.ty=from.ty+d.y;camS.tz=from.tz+d.z;}
/* snapping: member ends / middles, solid corners, then the grid on the plane */
function snapPts(){const out=[];state.f3.items.forEach(it=>{if(it.k==='mem'){out.push(it.a,it.b,V.mul(V.add(it.a,it.b),.5));}
 else if(it.k==='ext'){shapeOf(it.s).forEach(([u,v])=>{out.push(fromPl(it.pl,u,v,0),fromPl(it.pl,u,v,+it.d||0));});if(it.s.t==='circ'){out.push(fromPl(it.pl,it.s.x,it.s.y,0),fromPl(it.pl,it.s.x,it.s.y,+it.d||0));}}});return out;}
function project(P){const TH=T(),v=new TH.Vector3(...P).project(curCam()),r=canvas.getBoundingClientRect();return [(v.x+1)/2*r.width+r.left,(1-v.y)/2*r.height+r.top];}
function nearSnap(e){let best=null,bd=14;snapPts().forEach(P=>{const [x,y]=project(P),d=Math.hypot(x-e.clientX,y-e.clientY);if(d<bd){bd=d;best=P;}});return best;}
function planeHit(e,pl){const TH=T(),r=rayAt(e),n=new TH.Vector3(...pl.n),o=new TH.Vector3(...pl.o),den=n.dot(r.direction);if(Math.abs(den)<1e-6)return null;const t=n.dot(o.clone().sub(r.origin))/den;if(t<0&&!ORTHO)return null;const p=r.origin.clone().add(r.direction.multiplyScalar(t));return [p.x,p.y,p.z];}
function gridSnap(pl,P){if(!GRID)return P.map(r1);const [u,v]=toPl(pl,P);return fromPl(pl,Math.round(u/GRID)*GRID,Math.round(v/GRID)*GRID,0).map(r1);}
function workPlane(){const k=ui.querySelector('[data-c=wp]').value,el=+ui.querySelector('[data-c=elev]').value||0;if(k==='face'&&WP)return WP;const b=PLANES[k==='face'?'floor':k];return Object.assign({},b,{o:V.mul(b.n,el)});}
function pickItem(e){ray.setFromCamera(ndc(e),curCam());const hits=ray.intersectObjects(root.children,false).filter(h=>h.object.userData.id&&h.object.isMesh);return hits[0]||null;}
// a face under the pointer as a sketch plane: a solid's own plane when the face is one of its caps, else a plane on the face
function facePlane(h){const TH=T(),it=state.f3.items.find(i=>i.id===h.object.userData.id);if(!it||!h.face)return null;const n=h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize(),N=[n.x,n.y,n.z],P=[h.point.x,h.point.y,h.point.z];
 if(it.k==='ext'){const c=V.dot(N,it.pl.n);if(Math.abs(c)>.999){const w=toPl(it.pl,P)[2];return {o:fromPl(it.pl,0,0,w),u:it.pl.u,v:c>0?it.pl.v:V.mul(it.pl.v,-1),n:c>0?it.pl.n:V.mul(it.pl.n,-1),host:it.id,hu:c<0};}}
 const ref=Math.abs(N[1])>.9?[1,0,0]:[0,1,0],u=V.norm(V.cross(ref,N)),v=V.cross(N,u);return {o:P.map(r1),u,v,n:N,host:it.id};}
let HOVER=null;
function hover(e){if(TOOL==='sel'||!state.f3)return;let P=null;
 if(TOOL==='mem'&&DRAFT){P=memEnd(e);}
 else if(DRAFT&&DRAFT.k==='pp'){return;}
 else{const pl=DRAFT?DRAFT.pl:curPlane(e);if(!pl)return;const s=nearSnap(e);P=s||((()=>{const h=planeHit(e,pl);return h?(DRAFT&&DRAFT.k==='circ'?h:gridSnap(pl,h)):null;})());if(DRAFT)DRAFT.cur=P;}
 HOVER=P;preview();}
function curPlane(e){if(ui.querySelector('[data-c=wp]').value==='face'&&['rect','circ','poly'].includes(TOOL)){const h=pickItem(e);if(h){const fp=facePlane(h);if(fp)return fp;}}return workPlane();}
// the far end of a member being drawn: along the axis the pointer leads along most, on the axis plane facing the viewer
function memEnd(e){const A=DRAFT.a,s=nearSnap(e);if(s&&V.len(V.sub(s,A))>1)return s;const TH=T(),dir=curCam().getWorldDirection(new TH.Vector3());let best=null;
 [[1,0,0],[0,1,0],[0,0,1]].forEach(n=>{const pl={o:A,n,u:[0,0,0],v:[0,0,0]},h=planeHit(e,pl);if(!h)return;const fac=Math.abs(dir.dot(new TH.Vector3(...n)));if(!best||fac>best.f)best={f:fac,h};});
 if(!best)return null;const d=V.sub(best.h,A);let ax=0;[0,1,2].forEach(i=>{if(Math.abs(d[i])>Math.abs(d[ax]))ax=i;});const L=GRID?Math.round(d[ax]/GRID)*GRID:Math.round(d[ax]);const B=A.slice();B[ax]+=L;return B;}
function preview(){const TH=T(),M=mats();while(helpers.children.length)helpers.remove(helpers.children[helpers.children.length-1]);
 const dot=P=>{const s=new TH.Mesh(new TH.SphereGeometry(camS.dist/260,12,8),new TH.MeshBasicMaterial({color:0xf59e0b,depthTest:false}));s.position.set(...P);s.renderOrder=9;helpers.add(s);};
 const line=(pts)=>{const l=new TH.Line(new TH.BufferGeometry().setFromPoints(pts.map(p=>new TH.Vector3(...p))),M.dline);l.renderOrder=9;helpers.add(l);};
 if(HOVER)dot(HOVER);
 if(DRAFT&&DRAFT.k==='mem'&&HOVER){line([DRAFT.a,HOVER]);const L=Math.round(V.len(V.sub(HOVER,DRAFT.a)));msg(`אורך ${L} מ״מ — לחיצה מניחה, או הקלד אורך ו-Enter`);}
 if(DRAFT&&['rect','circ','poly'].includes(DRAFT.k)){const sk=draftSketch();if(sk){const ring=shapeOf(sk).map(([u,v])=>fromPl(DRAFT.pl,u,v,.5));line([...ring,ring[0]]);}}
 if(DRAFT&&DRAFT.k==='pp'){const e={s:DRAFT.s,pl:DRAFT.pl,d:DRAFT.d*DRAFT.sign,holes:[]};const g=extGeom(e);const m=new TH.Mesh(g,M.draft);m.renderOrder=8;helpers.add(m);}
 draw();}
function draftSketch(){const D=DRAFT,pl=D.pl;if(!D.cur&&D.k!=='poly')return null;const uv=P=>toPl(pl,P);
 if(D.k==='rect'){const [u0,v0]=uv(D.p0),[u1,v1]=uv(D.cur);if(Math.abs(u1-u0)<1||Math.abs(v1-v0)<1)return null;return {t:'rect',x:Math.min(u0,u1),y:Math.min(v0,v1),w:Math.abs(u1-u0),h:Math.abs(v1-v0)};}
 if(D.k==='circ'){const [u0,v0]=uv(D.p0),[u1,v1]=uv(D.cur),r=Math.round(Math.hypot(u1-u0,v1-v0)*2)/2;if(r<.5)return null;return {t:'circ',x:r1(u0),y:r1(v0),r};}
 const pts=D.pts.map(P=>uv(P).slice(0,2));if(D.cur)pts.push(uv(D.cur).slice(0,2));return pts.length>=2?{t:'poly',pts}:null;}
function click(e){const f3=state.f3;
 if(TOOL==='sel'){const h=pickItem(e);let id=h?h.object.userData.id:null;if(!id){ray.setFromCamera(ndc(e),curCam());const hs=ray.intersectObjects(root.children,false).filter(x=>x.object.userData.id);id=hs[0]?hs[0].object.userData.id:null;}SEL=id;F3.built='';rebuild();side();return;}
 if(TOOL==='mem'){if(!DRAFT){const s=nearSnap(e)||(()=>{const pl=workPlane(),h=planeHit(e,pl);return h?gridSnap(pl,h):null;})();if(!s)return;DRAFT={k:'mem',a:s};showLen(true);msg('בחר את סוף הפרופיל — לחיצה, או הקלד אורך');return;}
  const B=memEnd(e);if(!B||V.len(V.sub(B,DRAFT.a))<1)return;addMem(DRAFT.a,B);DRAFT={k:'mem',a:B};return;}
 if(TOOL==='pp'){if(DRAFT&&DRAFT.k==='pp')return;const h=pickItem(e);if(!h){msg('לחץ על סקיצה שציירת או על פאה של לוח');return;}const it=f3.items.find(i=>i.id===h.object.userData.id);
  if(it&&it.k==='ext'){const fp=facePlane(h);if(fp&&fp.host===it.id){DRAFT={k:'ppx',it};showLen(true,Math.abs(+it.d));msg('עובי / עומק חדש לחלק (מ״מ) ו-Enter');return;}}msg('משוך / דחוף עובד על לוחות וסקיצות. לפרופיל — שנה אורך בחלון הצד');return;}
 if(TOOL==='dim'){const s=nearSnap(e)||(()=>{const pl=workPlane(),h=planeHit(e,pl);return h?gridSnap(pl,h):null;})();if(!s)return;if(!DRAFT){DRAFT={k:'dim',a:s};msg('בחר את הנקודה השנייה');return;}
  f3.items.push({id:uid(),k:'dim',a:DRAFT.a,b:s});DRAFT=null;save();msg('מידה נוספה');return;}
 if(['rect','circ','poly'].includes(TOOL)){const pl=DRAFT?DRAFT.pl:curPlane(e);const s=nearSnap(e)||(()=>{const h=planeHit(e,pl);return h?gridSnap(pl,h):null;})();if(!s)return;
  if(!DRAFT){DRAFT={k:TOOL,pl,p0:s,pts:[s],cur:null};if(TOOL==='circ'){showLen(true);ui.querySelector('[data-c=len]').placeholder='קוטר מ״מ';}msg(TOOL==='poly'?'לחץ נקודות; סיום בלחיצה על הנקודה הראשונה':TOOL==='circ'?'לחץ לרדיוס, או הקלד קוטר ו-Enter':'בחר את הפינה השנייה');return;}
  if(TOOL==='poly'){const f=DRAFT.pts[0],[x,y]=project(f);if(DRAFT.pts.length>=3&&Math.hypot(x-e.clientX,y-e.clientY)<16){DRAFT.cur=null;toPP(draftSketch());return;}DRAFT.pts.push(s);return;}
  if(TOOL==='circ'){const h=planeHit(e,pl);if(h)DRAFT.cur=h;}else DRAFT.cur=s;toPP(draftSketch());}}
function addMem(a,b){state.f3.items.push({id:uid(),k:'mem',a:a.map(r1),b:b.map(r1),prof:PROFK,roll:0,anc:'c'});save();}
// a finished sketch → push / pull: type the depth, ⇅ flips the side; into a plate it becomes a hole, into a member a bore
function toPP(sk){if(!sk){cancel();return;}const pl=DRAFT.pl;DRAFT={k:'pp',s:sk,pl,d:10,sign:1};showLen(true,10);ui.querySelector('[data-a=flip]').style.display='';msg('עומק (מ״מ) ו-Enter · ⇅ להפוך כיוון — פנימה לתוך לוח = חור');preview();}
function typedOk(){const v=parseFloat(ui.querySelector('[data-c=len]').value);if(!DRAFT||!isFinite(v)||v<=0)return;const f3=state.f3;
 if(DRAFT.k==='mem'){const B=HOVER&&V.len(V.sub(HOVER,DRAFT.a))>1?HOVER:V.add(DRAFT.a,[1,0,0]);const d=V.norm(V.sub(B,DRAFT.a)),E=V.add(DRAFT.a,V.mul(d,v)).map(r1);addMem(DRAFT.a,E);DRAFT={k:'mem',a:E};ui.querySelector('[data-c=len]').value='';return;}
 if(DRAFT.k==='circ'){const [u0,v0]=toPl(DRAFT.pl,DRAFT.p0);toPP({t:'circ',x:r1(u0),y:r1(v0),r:v/2});return;}
 if(DRAFT.k==='ppx'){DRAFT.it.d=(+DRAFT.it.d<0?-1:1)*v;DRAFT=null;showLen(false);save();msg('');return;}
 if(DRAFT.k==='pp'){finishPP(v*DRAFT.sign);}}
function finishPP(d){const f3=state.f3,D=DRAFT,pl=D.pl;
 if(d<0&&pl.host){const host=f3.items.find(i=>i.id===pl.host);
  if(host&&host.k==='ext'){// a hole in a plate: the sketch in the plate's own plane coords
   const toH=([u,v])=>{const P=fromPl(pl,u,v,0),q=toPl(host.pl,P);return [r1(q[0]),r1(q[1])];};let h;
   if(D.s.t==='circ'){const c=toH([D.s.x,D.s.y]);h={t:'circ',x:c[0],y:c[1],r:D.s.r};}else{h={t:'poly',pts:shapeOf(D.s).map(toH)};}
   host.holes=host.holes||[];host.holes.push(h);DRAFT=null;showLen(false);save();msg('נוסף חור בלוח');return;}
  if(host&&host.k==='mem'&&D.s.t==='circ'){const c=fromPl(pl,D.s.x,D.s.y,0);f3.items.push({id:uid(),k:'drill',on:host.id,p:c.map(r1),n:V.mul(pl.n,-1),r:D.s.r,d:Math.abs(d)});DRAFT=null;showLen(false);save();msg('נוסף קידוח בפרופיל');return;}}
 const it={id:uid(),k:'ext',s:D.s,pl:{o:pl.o,u:pl.u,v:pl.v,n:pl.n},d,holes:[]};f3.items.push(it);DRAFT=null;showLen(false);save();msg('');}
function cancel(){DRAFT=null;HOVER=null;showLen(false);msg(hintOf(TOOL));preview();}
function showLen(on,v){const i=ui.querySelector('[data-c=len]');i.placeholder='אורך / עומק מ״מ';i.style.display=on?'':'none';ui.querySelector('[data-a=ok]').style.display=on?'':'none';ui.querySelector('[data-a=esc]').style.display=on?'':'none';ui.querySelector('[data-a=flip]').style.display='none';i.value=v!=null?v:'';if(on&&matchMedia('(hover:hover)').matches)setTimeout(()=>i.focus(),30);}
function msg(t){const m=ui.querySelector('.f3msg');m.textContent=t||'';m.style.display=t?'':'none';}
function hintOf(t){return {sel:matchMedia('(pointer:coarse)').matches?'הקש על חלק כדי לבחור · אצבע אחת מסובבת, שתי אצבעות מזיזות ומקרבות':'לחץ על חלק כדי לבחור · גלגלת לחוצה מסובבת, Shift + גלגלת / מקש ימני מזיזים, גלגול מקרב',mem:'פרופיל: לחץ נקודת התחלה (על הרשת או על קצה של חלק)',rect:'מלבן: לחץ פינה ראשונה',circ:'עיגול: לחץ על המרכז',poly:'קו שבור: לחץ נקודות',pp:'משוך / דחוף: לחץ על פאה של לוח כדי לשנות את העובי',dim:'מידה: לחץ נקודה ראשונה'}[t]||'';}
function setTool(t){TOOL=t;DRAFT=null;HOVER=null;showLen(false);ui.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===t));msg(hintOf(t));preview();}
/* ---------- the side panel: the selected item ---------- */
function side(){const S=ui.querySelector('.f3side'),it=SEL&&state.f3.items.find(i=>i.id===SEL);if(!it){S.classList.remove('show');return;}S.classList.add('show');let h='';
 if(it.k==='mem'){const L=Math.round(V.len(V.sub(it.b,it.a)));h=`<h4>פרופיל</h4><label>סוג</label><select data-f="prof">${Object.keys(PROF).map(k=>`<option value="${k}"${k===it.prof?' selected':''}>${PROF[k].n}</option>`).join('')}</select>
  <label>אורך (מ״מ, מהקצה הראשון)</label><input data-f="len" type="number" value="${L}"><label>סיבוב החתך</label><div class="row">${[0,45,90,180].map(r=>`<button data-roll="${r}" class="${(+it.roll||0)===r?'pri':''}">${r}°</button>`).join('')}</div>
  <label>עיגון</label><div class="row">${[['c','מרכז'],['b','תחתון'],['t','עליון'],['l','שמאל'],['r','ימין']].map(([k,n])=>`<button data-anc="${k}" class="${(it.anc||'c')===k?'pri':''}">${n}</button>`).join('')}</div>
  <label>חיבור בקצוות</label><div class="row"><button data-j="m">45° (מיטר)</button><button data-j="s">ישר</button></div>
  <div style="margin-top:8px;color:#555">${PROF[it.prof]?F3.kgm(it.prof).toFixed(2)+' ק״ג/מ׳ · '+(F3.kgm(it.prof)*L/1000).toFixed(2)+' ק״ג':''}</div>`;}
 else if(it.k==='ext'){h=`<h4>לוח / חלק מוצק</h4><label>עובי / עומק (מ״מ)</label><input data-f="d" type="number" value="${Math.abs(+it.d)}"><div style="margin-top:6px;color:#555">${(it.holes||[]).length} חורים · ${(extKg(it)).toFixed(2)} ק״ג</div>`;}
 else if(it.k==='drill')h=`<h4>קידוח</h4><label>קוטר (מ״מ)</label><input data-f="dia" type="number" value="${r1(it.r*2)}"><label>עומק</label><input data-f="dd" type="number" value="${r1(it.d)}">`;
 else if(it.k==='dim')h=`<h4>מידה</h4><div>${Math.round(V.len(V.sub(it.b,it.a)))} מ״מ</div>`;
 h+=`<label>הזז / שכפל (מ״מ)</label><div class="row"><input data-f="dx" type="number" placeholder="X" style="width:31%"><input data-f="dy" type="number" placeholder="Y (גובה)" style="width:31%"><input data-f="dz" type="number" placeholder="Z" style="width:31%"></div>
  <div class="row"><button data-m="move">הזז</button><button data-m="copy">שכפל</button><input data-f="cnt" type="number" value="1" min="1" style="width:60px" title="כמה עותקים"><span style="align-self:center;color:#555">עותקים</span></div>
  <div class="row"><button data-m="del" style="color:#b91c1c">🗑 מחק</button><button data-m="close">סגור</button></div>`;S.innerHTML=h;}
function extKg(e){let a=Math.abs(ringArea(shapeOf(e.s)));(e.holes||[]).forEach(h=>a-=Math.abs(ringArea(shapeOf(h))));return a*Math.abs(+e.d)*1e-9*STEEL;}
function moveItem(it,d){const mv=P=>V.add(P,d).map(r1);if(it.k==='mem'||it.k==='dim'){it.a=mv(it.a);it.b=mv(it.b);}else if(it.k==='ext')it.pl=Object.assign({},it.pl,{o:mv(it.pl.o)});else if(it.k==='drill')it.p=mv(it.p);}
function onSide(e){const it=SEL&&state.f3.items.find(i=>i.id===SEL);if(!it)return;const b=e.target.closest('button');if(!b)return;const q=s=>ui.querySelector('.f3side [data-f='+s+']');
 if(b.dataset.roll!=null){it.roll=+b.dataset.roll;save();return;}if(b.dataset.anc){it.anc=b.dataset.anc;save();return;}
 if(b.dataset.j){[it.a,it.b].forEach(P=>{const k=key(P);state.f3.nodes=state.f3.nodes||{};state.f3.nodes[k]={j:b.dataset.j};});save();return;}
 const m=b.dataset.m;if(!m)return;if(m==='close'){SEL=null;F3.built='';rebuild();side();return;}if(m==='del'){delSel();return;}
 const d=[+q('dx').value||0,+q('dy').value||0,+q('dz').value||0];if(!V.len(d)){toast('הקלד מרחק ב-X / Y / Z');return;}
 if(m==='move'){moveItem(it,d);save();return;}
 const n=Math.max(1,Math.min(200,parseInt(q('cnt').value,10)||1));for(let i=1;i<=n;i++){const c=JSON.parse(JSON.stringify(it));c.id=uid();moveItem(c,V.mul(d,i));state.f3.items.push(c);}save();toast(n+' עותקים נוספו');}
function onSideChange(e){const it=SEL&&state.f3.items.find(i=>i.id===SEL);if(!it)return;const f=e.target.dataset.f,v=e.target.value;
 if(f==='prof'){it.prof=v;save();}else if(f==='len'){const L=+v;if(L>0){const d=V.norm(V.sub(it.b,it.a));it.b=V.add(it.a,V.mul(d,L)).map(r1);save();}}
 else if(f==='d'){const D=+v;if(D>0){it.d=(+it.d<0?-1:1)*D;save();}}else if(f==='dia'){if(+v>0){it.r=+v/2;save();}}else if(f==='dd'){if(+v>0){it.d=+v;save();}}}
function delSel(){if(!SEL)return;const f3=state.f3;f3.items=f3.items.filter(i=>i.id!==SEL&&i.on!==SEL);SEL=null;save();}
/* ---------- toolbar ---------- */
function onUi(e){const b=e.target.closest('button');if(!b)return;if(b.closest('.f3side')){onSide(e);return;}
 if(b.dataset.t){setTool(b.dataset.t);return;}if(b.dataset.v){view(b.dataset.v);return;}const a=b.dataset.a;
 if(a==='home'){homeOpen();return;}if(a==='undo'){undo();return;}if(a==='redo'){redo();return;}if(a==='del'){delSel();return;}
 if(a==='ok'){typedOk();return;}if(a==='esc'){cancel();return;}if(a==='flip'&&DRAFT&&DRAFT.k==='pp'){DRAFT.sign*=-1;preview();return;}
 if(a==='cut'){cutDialog();return;}if(a==='pdf'){pdf();return;}if(a==='help'){help();return;}}
function onUiChange(e){if(e.target.closest('.f3side')){onSideChange(e);return;}const c=e.target.dataset.c;
 if(c==='prof'){PROFK=e.target.value;try{localStorage.setItem('ohadcad.f3prof',PROFK);}catch(_){}if(SEL){const it=state.f3.items.find(i=>i.id===SEL);if(it&&it.k==='mem'){it.prof=PROFK;save();}}}
 else if(c==='grid')GRID=+e.target.value;else if(c==='wp'&&e.target.value==='face')msg('לחץ על פאה של חלק — הסקיצה תצויר עליה');}
function onKey(e){if(!F3.shown||document.body.classList.contains('homeon'))return;if(e.target&&/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;const md=document.getElementById('modal');if(md&&!md.classList.contains('hidden'))return;
 if(e.key==='Escape'){cancel();if(TOOL!=='sel')setTool('sel');}else if(e.key==='Delete'||e.key==='Backspace'){delSel();}else if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}
 else if(/^[0-9]$/.test(e.key)&&DRAFT){const i=ui.querySelector('[data-c=len]');if(i.style.display!=='none'){i.focus();}}}
function view(v,k){const c=camS;if(v==='iso'){c.th=-Math.PI/4;c.ph=Math.PI/5;}else if(v==='front'){c.th=0;c.ph=0;}else if(v==='side'){c.th=Math.PI/2;c.ph=0;}else if(v==='top'){c.th=0;c.ph=1.5707;}fitAll(k);}
function bbox(){const TH=T(),b=new TH.Box3();root.children.forEach(o=>{if(o.isMesh||o.isLine){if(o.geometry){o.geometry.computeBoundingBox();b.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld));}}});return b.isEmpty()?null:b;}
function fitAll(k){const b=bbox();if(b){const c=b.getCenter(new (T().Vector3)()),s=b.getSize(new (T().Vector3)());camS.tx=c.x;camS.ty=c.y;camS.tz=c.z;const asp=canvas&&canvas.clientHeight?canvas.clientWidth/canvas.clientHeight:1.5;camS.dist=Math.max(k?300:800,Math.max(s.x,s.y,s.z)*(k||1.9)/Math.min(1,k?1:asp));}else{camS.tx=0;camS.ty=0;camS.tz=0;camS.dist=4500;}draw();}
/* ---------- cut list ---------- */
function cutRows(){const f3=state.f3,mem={},pl={},dr={};
 f3.items.forEach(it=>{if(it.k==='mem'){const L=Math.round(V.len(V.sub(it.b,it.a))),c=[endCut(it,0),endCut(it,1)].map(n=>n?'45°':'90°').join(' / '),k=it.prof+'|'+L+'|'+c;mem[k]=mem[k]||{p:it.prof,L,c,n:0};mem[k].n++;}
  else if(it.k==='ext'){const ring=shapeOf(it.s).map(([x,y])=>[x,y]),xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1]),w=Math.round(Math.max(...xs)-Math.min(...xs)),h=Math.round(Math.max(...ys)-Math.min(...ys)),t=Math.round(Math.abs(+it.d)),k=t+'|'+w+'|'+h+'|'+(it.holes||[]).length;
   pl[k]=pl[k]||{t,w,h,holes:(it.holes||[]).length,kg:extKg(it),n:0};pl[k].n++;}
  else if(it.k==='drill'){const k=r1(it.r*2);dr[k]=(dr[k]||0)+1;}});
 return {mem:Object.values(mem).sort((a,b)=>a.p.localeCompare(b.p)||b.L-a.L),pl:Object.values(pl),dr};}
function cutHTML(){const C=cutRows();let tot=0;let h=`<table style="width:100%;border-collapse:collapse;font-size:13px"><tr style="background:rgba(127,127,127,.2)"><th style="text-align:right;padding:5px">פרופיל</th><th>אורך</th><th>חיתוך</th><th>כמות</th><th>ק״ג</th></tr>`;
 C.mem.forEach(r=>{const kg=F3.kgm(r.p)*r.L/1000*r.n;tot+=kg;h+=`<tr style="border-top:1px solid #e3e6ea"><td style="padding:5px">${esc(PROF[r.p]?PROF[r.p].n:r.p)}</td><td style="text-align:center">${r.L}</td><td style="text-align:center">${r.c}</td><td style="text-align:center">${r.n}</td><td style="text-align:center">${kg.toFixed(1)}</td></tr>`;});
 C.pl.forEach(r=>{const kg=r.kg*r.n;tot+=kg;h+=`<tr style="border-top:1px solid #e3e6ea"><td style="padding:5px">פח / לוח ${r.t} מ״מ${r.holes?' · '+r.holes+' חורים':''}</td><td style="text-align:center">${r.w}×${r.h}</td><td style="text-align:center">—</td><td style="text-align:center">${r.n}</td><td style="text-align:center">${kg.toFixed(1)}</td></tr>`;});
 Object.entries(C.dr).forEach(([d,n])=>{h+=`<tr style="border-top:1px solid #e3e6ea"><td style="padding:5px">קידוח Ø${d}</td><td></td><td></td><td style="text-align:center">${n}</td><td></td></tr>`;});
 const sumL={};C.mem.forEach(r=>{sumL[r.p]=(sumL[r.p]||0)+r.L*r.n;});
 h+=`<tr style="border-top:2px solid #111;font-weight:800"><td style="padding:5px">סה״כ משקל</td><td></td><td></td><td></td><td style="text-align:center">${tot.toFixed(1)}</td></tr></table>`;
 h+=`<div style="margin-top:10px;font-size:12.5px;color:#555">אורך כולל לפי פרופיל (לקניית מוטות של 6 מ׳): ${Object.entries(sumL).map(([p,L])=>`${esc(PROF[p]?PROF[p].n:p)} — ${(L/1000).toFixed(2)} מ׳ (${Math.ceil(L/6000)} מוטות)`).join(' · ')||'—'}</div>`;return {h,tot,C,sumL};}
function cutDialog(){modal('רשימת חיתוך ומשקל',cutHTML().h,[{t:'סגור'}]);}
/* ---------- PDF: iso + front + side + top on one sheet, the cut list on a second ---------- */
function shot(v,w,h){const keep=Object.assign({},camS),ko=ORTHO;ORTHO=true;view(v,1.25);const sz=R.getSize(new (T().Vector2)()),pr=R.getPixelRatio();
 R.setPixelRatio(1);R.setSize(w,h,false);R.setClearColor(0xffffff);const hk=helpers.visible,gk=grid.visible;helpers.visible=false;grid.visible=false;placeCam();
 const a=w/h;ocam.left=ocam.bottom*a;ocam.right=ocam.top*a;ocam.updateProjectionMatrix();R.render(scene,ocam);const url=canvas.toDataURL('image/png');
 helpers.visible=hk;grid.visible=gk;R.setClearColor(0xeef1f4);R.setPixelRatio(pr);R.setSize(sz.x,sz.y,false);Object.assign(camS,keep);ORTHO=ko;resize();return url;}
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
 Object.entries(C.dr).forEach(([d,n])=>row([`קידוח Ø${d}`,'','',n,'']));row(['סה״כ משקל','','','',tot.toFixed(1)]);
 const p2=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}mm" height="${H}mm">${pageFrame(W,H,true)}${s2}${tb2.s}</svg>`;
 showPreview({svgs:[p1,p2],SZ:[[W,H],[W,H]],W,H,fname:safeName((t.dwgno?t.dwgno+'_':'')+(state.name||'frame'))+'.pdf',t});}
function help(){modal('מסגרות 3D — איך עובדים',`<div style="line-height:1.8;font-size:14px">
 <b>📏 פרופיל:</b> בוחרים סוג פרופיל ברשימה, לוחצים נקודת התחלה ואז נקודת סוף (הפרופיל הולך לאורך X / Y / Z — לפי הכיוון שהעכבר מוביל אליו), או מקלידים אורך ו-Enter. ממשיכים מאותה נקודה; Esc מסיים. שני פרופילים שנפגשים בקצוות נחתכים ב-45° (בחלון הצד אפשר "ישר").<br>
 <b>▭ ◯ ⬠ סקיצה + ⇕ משוך / דחוף:</b> מציירים צורה על משטח העבודה (רצפה / חזית / צד / פאה של חלק), מקלידים עומק ו-Enter — נוצר חלק מוצק. ⇅ הופך את הכיוון; צורה שנדחפת לתוך לוח הופכת לחור, עיגול שנדחף לתוך פרופיל — לקידוח. עם "משוך / דחוף" לוחצים על פאה של לוח כדי לשנות את העובי.<br>
 <b>👆 בחירה:</b> לחיצה על חלק פותחת את חלון הצד: סוג, אורך, סיבוב חתך, עיגון, הזזה ושכפול במרווח (למעקות, עמודים, מרישים).<br>
 <b>↔ מידה:</b> שתי לחיצות על נקודות.<br>
 <b>תצוגה:</b> במחשב — גרירה עם הגלגלת לחוצה מסובבת, Shift + גלגלת לחוצה או המקש הימני מזיזים, גלגול מקרב. בטלפון — אצבע אחת מסובבת, שתי אצבעות מזיזות ומקרבות; כפתורי איזו / חזית / צד / למעלה / הכל.<br>
 <b>📋 / 🖨:</b> רשימת חיתוך עם משקלים ו-PDF עם ארבעה מבטים ורשימת החיתוך.</div>`,[{t:'הבנתי'}]);}
/* ---------- show / hide ---------- */
F3.show=function(){if(!state.f3)return;if(!ui)build();ui.style.display='';F3.shown=true;document.body.classList.add('f3on');resize();F3.built='';rebuild();side();const nm=ui.querySelector('.nm');if(nm)nm.textContent=state.name||'';if(!state.f3.items.length){camS.tx=500;camS.ty=300;camS.tz=-500;camS.dist=4500;draw();}else fitAll();};
F3.hide=function(){if(ui)ui.style.display='none';F3.shown=false;document.body.classList.remove('f3on');};
// a small iso picture for the home screen's cards
F3.thumb=function(f3){const L=[];const pr=P=>[(P[0]-P[2])*.866,-(P[1])+(P[0]+P[2])*.5];(f3.items||[]).forEach(it=>{if(it.k==='mem')L.push([pr(it.a),pr(it.b)]);else if(it.k==='ext'){const r=shapeOf(it.s).map(([u,v])=>pr(fromPl(it.pl,u,v,0)));for(let i=0;i<r.length;i++)L.push([r[i],r[(i+1)%r.length]]);}});
 if(!L.length)return '<span class="no">🧱</span>';let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9;L.forEach(s=>s.forEach(([x,y])=>{x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);}));const w=Math.max(1,x1-x0),h=Math.max(1,y1-y0),pad=Math.max(w,h)*.08;
 return `<svg viewBox="${x0-pad} ${y0-pad} ${w+2*pad} ${h+2*pad}" preserveAspectRatio="xMidYMid meet"><g stroke="#64748b" stroke-width="${Math.max(w,h)/120}" stroke-linecap="round">${L.map(([a,b])=>`<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`).join('')}</g></svg>`;};
})();
