{
/* Runs in two places. Inside Claude it reads Supabase, Hevy and Garmin through connectors.
   Anywhere else it signs in to Supabase and listens for changes.
   URL and KEY are public by design: the database only answers the signed-in owner. */
const URL_='https://lzapzkpwsoqafpttqxci.supabase.co',KEY='sb_publishable_hi2XWbWj42300glUhmC5Og_CHCMiI4s';
const $=i=>document.getElementById(i),PID='lzapzkpwsoqafpttqxci',GAR='Missingmcp MCP';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pad=n=>String(n).padStart(2,'0'),iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const dt=s=>{const[a,b,c]=s.slice(0,10).split('-').map(Number);return new Date(a,b-1,c)};
const add=(d,n)=>{const x=new Date(d);x.setDate(x.getDate()+n);return x};
const mon=d=>add(new Date(d.getFullYear(),d.getMonth(),d.getDate()),-((d.getDay()+6)%7));
const gap=(a,b)=>Math.round((dt(iso(b))-dt(iso(a)))/864e5);
const fd=s=>dt(s).toLocaleDateString('en-CA',{month:'short',day:'numeric'});
const mmss=s=>Math.floor(s/60)+':'+pad(Math.round(s%60));
const pl=(n,w)=>n+' '+w+(n===1?'':'s');
let D=null,mcp=null,sb=null,hist=[],lift='C6272009',mw=4,busy=false;
const LIFT={C6272009:'Deadlift','1E42FD5F':'Hack squat',D04AC939:'Back squat','79D0BB3A':'Bench press','7B8D84E8':'Overhead press','55E6546F':'Bent-over row','1B2B1E7C':'Pull-up','29083183':'Chin-up'};
const LO=['C6272009','1E42FD5F','D04AC939','79D0BB3A','7B8D84E8','55E6546F','1B2B1E7C','29083183'];
const now=()=>new Date();
const cache={get(){try{return JSON.parse(localStorage.getItem('tt'))}catch{return null}},set(d){try{d?localStorage.setItem('tt',JSON.stringify(d)):localStorage.removeItem('tt')}catch{}}};

/* data, inside Claude */
const text=r=>{let p=r?.payload??r;if(p&&typeof p==='object'&&typeof p.result==='string')p=p.result;if(typeof p!=='string'){const t=r?.content?.find(c=>c.type==='text')?.text;p=t??JSON.stringify(p)}try{const j=JSON.parse(p);if(j&&typeof j.result==='string')p=j.result}catch{}return p};
async function sql(q){const r=await mcp.callTool('Supabase','execute_sql',{project_id:PID,query:q},{cache:false}),t=text(r),m=t.match(/<untrusted-data-[^>]+>\s*(\[[\s\S]*\])\s*<\/untrusted-data-/);return JSON.parse(m?m[1]:t)}
const lit=o=>"'"+JSON.stringify(o).replace(/'/g,"''")+"'::jsonb";
const call=async(s,t,i)=>{const r=await mcp.callTool(s,t,i,{cache:false});let p=r.payload;if(typeof p==='string')try{p=JSON.parse(p)}catch{}return p};
/* data, on the portal */
const rpc=async(f,a)=>{const{data,error}=await sb.rpc(f,a);if(error)throw error;return data};
const api={
  dash:async()=>mcp?(await sql('select dashboard() as d'))[0].d:rpc('dashboard'),
  older:async t=>mcp?(await sql(`select workout_history('${t}'::timestamptz,30) as h`))[0].h:rpc('workout_history',{p_before:t,p_limit:30}),
  test:async(k,d,v)=>mcp?sql(`insert into test_results(key,day,value) values('${k}','${d}',${v}) on conflict(key,day) do update set value=excluded.value,note=null returning id`):rpc('save_test',{p_key:k,p_day:d,p_value:v})};
const why=e=>({needs_reauth:'needs you to sign in again in Claude, under Connectors',server_not_connected:'is not connected in this view',approval_required:'needs your approval, and it was not given',blocked_by_policy:'is blocked for this account'}[e?.code]||'did not answer ('+String(e?.message||e).slice(0,140)+')');
const show=m=>{if(m&&!D)$('wait').querySelector('h1').textContent='Your training did not load';$('msg').hidden=!m;$('msg').textContent=m||''};
async function load(){const d=await api.dash();if(!d?.sessions)throw new Error('this account has no access');D=d;const n=hist.length;hist=n>D.recent.length?[...D.recent,...hist.filter(h=>!D.recent.some(r=>r.id===h.id)&&h.start<D.recent.at(-1).start)]:D.recent;cache.set(D);volume();draw()}
const slim=w=>({id:w.id,title:w.title,routine_id:w.routine_id,start_time:w.start_time,end_time:w.end_time,updated_at:w.updated_at,exercises:w.exercises.map(e=>({index:e.index,title:e.title,exercise_template_id:e.exercise_template_id,sets:e.sets.map(s=>({index:s.index,type:s.type,weight_kg:s.weight_kg,reps:s.reps,duration_seconds:s.duration_seconds,distance_meters:s.distance_meters}))}))});
async function sync(){
  if(busy||!mcp)return;busy=true;$('syncb').disabled=true;const bad=[];
  const full=!D?.settings?.backfilled,since=D?.settings?.synced_at;
  try{
    let page=1,pages=1,n=0;
    do{
      $('statt').textContent=full?'Importing Hevy, page '+page+(pages>1?' of '+pages:''):'Reading Hevy';
      const r=await call('Hevy','get_user_workouts',{page,pageSize:10});pages=r.page_count;
      const ws=r.workouts.map(slim);if(ws.length)await sql('select ingest_hevy('+lit(ws)+') as n');n+=ws.length;
      if(!full&&(!ws.length||new Date(ws.at(-1).start_time)<add(new Date(since||0),-7)))break;
      page++;
    }while(page<=pages);
    await sql("insert into settings values('backfilled','true'),('synced_at',to_jsonb(now())) on conflict(key) do update set value=excluded.value");
  }catch(e){bad.push((e.server||'Hevy')+' '+why(e))}
  try{
    $('statt').textContent='Reading Garmin';const t=now();
    const a=await call(GAR,'get_activities_by_date',{start_date:iso(add(t,full?-365:-21)),end_date:iso(t),page_size:200});
    if(a?.activities?.length)await sql('select ingest_activities('+lit(a.activities.map(({id,name,type,start_time,distance_meters,duration_seconds,avg_hr_bpm,max_hr_bpm,calories})=>({id,name,type,start_time,distance_meters,duration_seconds,avg_hr_bpm,max_hr_bpm,calories})))+') as n');
    const s=await call(GAR,'get_sleep_summary_range',{start_date:iso(add(t,-14)),end_date:iso(t)}),v=await call(GAR,'get_vo2max_trend',{start_date:iso(add(t,-30)),end_date:iso(t)});
    const m={};for(const x of s?.nights||[])m[x.date]={date:x.date,sleep_hours:x.sleep_hours,sleep_score:x.sleep_score,resting_heart_rate_bpm:x.resting_heart_rate_bpm,avg_overnight_hrv:x.avg_overnight_hrv};
    for(const x of v?.trend||[])if(!x.carried_forward)(m[x.date]??={date:x.date}).vo2_max=x.vo2_max;
    if(Object.keys(m).length)await sql('select ingest_daily('+lit(Object.values(m))+') as n');
  }catch(e){bad.push((e.server||'Garmin')+' '+why(e))}
  try{const f=await toGarmin();if(f)bad.push(f)}catch(e){bad.push('Garmin upload: '+(e.server||'Garmin')+' '+why(e))}
  try{await load()}catch(e){bad.push('Supabase '+why(e))}
  show(bad.length?'Some data was not refreshed: '+bad.join('; ')+'.':'');
  busy=false;$('syncb').disabled=false;stamp();
}
/* Hevy workouts to Garmin. The database lists what is missing. A watch recording of the same session is reused, so its heart rate stays. */
async function toGarmin(){
  const q=(await sql('select garmin_queue() as q'))[0].q;let failed=0;
  for(const w of q){$('statt').textContent='Sending '+w.name+' to Garmin';
    try{
      let id=w.garmin_id,watch=!!id;
      if(!id){
        const mins=x=>+x.slice(0,2)*60+ +x.slice(3,5),a=mins(w.start_time),b=a+w.duration_minutes;
        const day=await call(GAR,'get_activities_by_date',{start_date:w.date,end_date:w.date,page_size:50});
        if(!day||typeof day!=='object'&&!/no activities/i.test(day))throw new Error('no answer for that day');
        const hit=(day.activities||[]).find(x=>{if(x.type!=='strength_training')return false;const c=mins(x.start_time.slice(11,16));return c<b&&c+x.duration_seconds/60>a});
        if(hit){id=hit.id;watch=true}
        else{const c=await call(GAR,'create_manual_activity',{type_key:'strength_training',date:w.date,start_time:w.start_time,duration_minutes:w.duration_minutes,activity_name:w.name,time_zone:'America/Toronto'});id=c?.activity?.activityId}
        if(!/^\d+$/.test(String(id)))throw new Error('no activity id');
        await sql(`update workouts set garmin_id=${id} where id='${w.workout_id}' returning id`)}
      const put=async sets=>{const i={activity_id:id,sets};if(watch){const g=await call(GAR,'get_activity_exercise_sets',{activity_id:id});if((g?.exerciseSets||[]).filter(x=>x.setType==='ACTIVE').length===sets.length)i.keep_timing=true}const o=await call(GAR,'set_activity_exercise_sets',i);if(!o?.success)throw new Error(typeof o==='string'?o:JSON.stringify(o))};
      try{await put(w.sets)}catch(e){if(!/invalid/i.test(e?.message||e))throw e;await put(w.sets.map(({exercise_name,...x})=>x))}
      if(watch)await call(GAR,'set_activity_name',{activity_id:id,activity_name:w.name});
      await sql(`select garmin_done('${w.workout_id}',${id})`);
    }catch{failed++}}
  return failed?pl(failed,'workout')+' did not reach Garmin and will be tried again':''}
const stamp=()=>{const s=D?.settings?.synced_at;$('statt').textContent=(sb?'Live, data from ':'Synced ')+(s?new Date(s).toLocaleString('en-CA',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'an unknown time')};

/* plan logic */
const P0=()=>dt(D.settings.plan_start||'2026-12-28');
const lifts=(a,b)=>D.week_sessions.filter(x=>dt(x[0])>=a&&dt(x[0])<b);
const cardio=(a,b,re)=>D.cardio.filter(x=>dt(x.d)>=a&&dt(x.d)<b&&(!re||re.test(x.type)));
function level(){let good=0,low=0,l=0;for(let w=P0();w<mon(now());w=add(w,7)){const n=lifts(w,add(w,7)).length;good=n>=4?good+1:0;low=n<3?low+1:0;if(low>=2)l=0;if(good>=2)l=Math.max(l,1);if(good>=4)l=2}return l}
const unlocked=()=>level()>=1;
function volume(){if(D.settings.swim_paused)for(const s of D.steps)s.swims=[];if(level()<2)return;for(const p of D.sessions)for(const x of p.exercises){if(x.up)x.sets=x.up;if(x.back?.up)x.back.n=x.back.up}}
const target=()=>+mon(now())===+mon(P0())?3:unlocked()?5:4;
const CS=()=>dt(D.settings.cardio_start||D.settings.plan_start||'2026-12-28'),cardioOn=()=>level()>=2&&mon(now())>=mon(CS());
function step(){let s=1;for(let w=mon(CS());w<mon(now());w=add(w,7)){const c=D.steps[s-1],r=cardio(w,add(w,7),/run/).length,k=cardio(w,add(w,7),/swim/).length;if(r>=c.runs.length&&k>=c.swims.length)s=Math.min(D.steps.length,s+1);else if(!r&&!k)s=Math.max(1,s-1)}return D.steps[s-1]}
function next(){
  const wk=lifts(mon(now()),add(mon(now()),7)),by=k=>D.sessions.find(s=>s.key===k),L=D.last_session;
  if(unlocked()&&wk.length>=2&&!wk.some(x=>x[1]==='work_capacity'))return by('work_capacity');
  const last=D.week_sessions.filter(x=>/^(upper|lower)/.test(x[1]||'')).at(-1),want=last?.[1].startsWith('upper')?'lower':'upper';
  return D.sessions.filter(s=>s.kind===want).sort((a,b)=>(L[a.key]||'').localeCompare(L[b.key]||''))[0];
}
function prescribe(x){
  const l=D.last_ex[x.id],fresh=!l||dt(l.d)<P0();
  if(x.k==='reps'){const h=(D.lifts[x.id]||[]).filter(p=>gap(dt(p[0]),now())<60).slice(-4).map(p=>p[1]);return{reps:Math.max(x.start,...(h.length?h:[0])),fresh}}
  if(x.start==null)return{fresh};
  if(fresh)return{lb:x.start,fresh};
  /* reset: the date the start weight was set by hand. It wins until a later session is logged. */
  if(x.reset&&l.d<=x.reset)return{lb:x.start,note:'Set to '+x.start};
  const w=l.s.filter(s=>s[0]!=null);if(!w.length)return{lb:x.start,fresh:true};
  let lb=Math.max(...w.map(s=>s[0]));const top=w.filter(s=>s[0]===lb),reps=top.map(s=>s[1]||0),away=gap(dt(l.d),now()),inc=x.inc||5;
  if(away>=21){const c=away>=42?.8:.9;return{lb:Math.max(inc,lb-Math.ceil(lb*(1-c)/inc)*inc),note:'Down '+(away>=42?20:10)+'% after '+away+' days away'}}
  if(x.k==='dist')return{lb};
  const need=x.k==='top'?1:x.sets,back=x.prev&&lb<x.prev,ok=reps.length>=need&&reps.slice(0,need).every(r=>r>=(back||x.k==='main'?x.lo:x.hi));
  if(ok)return{lb:back?Math.min(x.prev,lb+(x.ret||inc)):lb+inc,note:'Up from '+lb};
  return{lb,note:'Repeat '+lb+' until the reps are there'};
}
const r5=n=>Math.round(n/5)*5;
const rng=x=>x.lo===x.hi?x.lo:x.lo+'–'+x.hi;
function line(x){const p=prescribe(x);let l;
  if(x.k==='top')l=`${p.lb} × ${rng(x)}<br>${r5(p.lb*x.back.pct)} × ${rng(x.back)} × ${x.back.n}`;
  else if(x.k==='reps')l=`${p.reps} max, ${x.lo} × ${x.sets-1}`;
  else if(x.k==='time')l=x.sec>=120?`${x.sets>1?x.sets+' × ':''}${x.sec/60} min`:`${x.sets} × ${x.sec} s`;
  else if(x.k==='dist')l=`${p.lb} lb, ${x.sets} × ${x.m} m`;
  else if(x.k==='fixed')l=`${x.sets} × ${rng(x)}`;
  else l=`${p.lb} lb, ${x.sets} × ${rng(x)}`;
  const q=D.last_ex[x.id],s=q&&q.s.map(s=>s[1]!=null?(s[0]?s[0]+'×':'')+s[1]:s[2]?s[2]+' s':s[0]?s[0]+' lb':'').filter(Boolean).join(', ');
  return `<li><b>${esc(x.t)}</b><span class="l num">${l}</span><span class="s">${esc(x.note||p.note||'')}</span><span class="s num">${s?'Last, '+fd(q.d)+': '+esc(s):'New'}</span></li>`}

/* drawing */
function barbell(lb){
  const H={45:150,35:132,25:112,10:78,5:58,2.5:44},side=[];let r=(lb-45)/2;for(const p of[45,35,25,10,5,2.5])while(r>=p-.01){side.push(p);r-=p}
  let o='<rect x="0" y="75" width="1000" height="10" rx="5" fill="#fff" opacity=".55"/>';
  for(const d of[-1,1]){let x=d<0?250:750;o+=`<rect x="${d<0?0:750}" y="71" width="250" height="18" rx="9" fill="#fff" opacity=".7"/><rect x="${d<0?250:738}" y="62" width="12" height="36" rx="4" fill="#fff"/>`;
    for(const p of side){const h=H[p],w=p>=25?40:p===10?32:26;if(d<0)x-=w;const c=x+w/2;o+=`<rect x="${x+2}" y="${80-h/2}" width="${w-4}" height="${h}" rx="10" fill="#fff"/><text x="${c}" y="80" fill="#2443f0" font-family="Geist,system-ui,sans-serif" font-weight="700" font-size="${w>30?20:16}" text-anchor="middle" transform="rotate(-90 ${c} 80)" dy="6">${p}</text>`;if(d>0)x+=w}}
  return`<svg viewBox="0 0 1000 160" role="img" aria-label="Barbell at ${lb} lb: ${side.join(', ')||'no plates'} per side">${o}</svg><p>${side.length?side.join(' + ')+' lb per side on a 45 lb bar':'Empty 45 lb bar'}</p>`}
function tip(box,x,y,t){let e=box.querySelector('.tip');if(!t){e?.remove();return}if(!e){e=document.createElement('div');e.className='tip';box.append(e)}e.textContent=t;const w=e.offsetWidth/2;e.style.left=Math.min(box.clientWidth-w,Math.max(w,x))+'px';e.style.top=(y-8)+'px'}
const ticks=m=>{const s=[1,2,5,10,20,25,50,100,200].find(s=>m/s<=4.5)||500;return Array.from({length:Math.ceil(m/s)+1},(_,i)=>i*s)};
function bars(box,data,o){
  const W=box.clientWidth;if(!W)return;const H=210,l=34,b=26,t=12,T=ticks(Math.max(o.ref||0,...data.map(d=>d.v),1)),M=T.at(-1),y=v=>t+(H-t-b)*(1-v/M),bw=(W-l)/data.length,w=Math.min(24,bw-3);
  let s=T.map(v=>`<line x1="${l}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${v?'#ecebe7':'#c9c8c3'}"/><text x="${l-8}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('');
  let pm='',lx=-99;data.forEach((d,i)=>{const x=l+i*bw+(bw-w)/2,h=y(0)-y(d.v),r=Math.min(6,h,w/2);if(d.v)s+=`<path d="M${x},${y(0)}v${-(h-r)}q0,${-r} ${r},${-r}h${w-2*r}q${r},0 ${r},${r}v${h-r}z" fill="var(--blue)"/>`;
    const m=dt(d.k).toLocaleDateString('en-CA',{month:'short'});if(m!==pm&&x-lx>36&&x<W-26){s+=`<text x="${x}" y="${H-6}">${m}</text>`;lx=x}pm=m;s+=`<rect data-i="${i}" x="${l+i*bw}" y="${t}" width="${bw}" height="${H-t-b}" fill="transparent"/>`});
  if(o.ref)s+=`<line x1="${l}" x2="${W}" y1="${y(o.ref)}" y2="${y(o.ref)}" stroke="var(--mut)" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W}" y="${y(o.ref)-6}" text-anchor="end" style="paint-order:stroke;stroke:#fff;stroke-width:4px">${o.refn}</text>`;
  box.innerHTML=`<svg height="${H}" role="img" aria-label="${esc(o.label)}">${s}</svg>`;
  box.onpointermove=box.onpointerdown=e=>{const i=e.target.dataset?.i;i!=null?tip(box,l+(+i+.5)*bw,y(data[i].v),data[i].t):tip(box)};box.onpointerleave=()=>tip(box)}
function lineChart(box,pts,o){
  const W=box.clientWidth;if(!W)return;if(!pts.length){box.innerHTML='<p class="mut">Nothing logged yet.</p>';return}
  const H=240,l=40,b=26,t=16,r=44,vs=pts.map(p=>p.v),lo0=Math.min(...vs),hi0=Math.max(...vs),st=[1,2,5,10,20,25,50].find(s=>(hi0-lo0)/s<=4)||50,lo=Math.floor(lo0/st)*st-(lo0%st?0:st),hi=Math.ceil(hi0/st)*st;
  const a=+dt(pts[0].k),z=+now(),x=d=>l+(W-l-r)*((+dt(d)-a)/((z-a)||1)),y=v=>t+(H-t-b)*(1-(v-lo)/(hi-lo||1));let s='';
  for(let v=lo;v<=hi;v+=st)s+=`<line x1="${l}" x2="${W-r}" y1="${y(v)}" y2="${y(v)}" stroke="#ecebe7"/><text x="${l-8}" y="${y(v)+4}" text-anchor="end">${v}</text>`;
  let lx=-99;for(let m=new Date(dt(pts[0].k).getFullYear(),dt(pts[0].k).getMonth()+1,1);m<now();m=new Date(m.getFullYear(),m.getMonth()+1,1)){const q=x(iso(m));if(q-lx>48&&q<W-r-10){s+=`<text x="${q}" y="${H-6}">${m.toLocaleDateString('en-CA',{month:'short'})}</text>`;lx=q}}
  s+=`<polyline points="${pts.map(p=>x(p.k)+','+y(p.v)).join(' ')}" fill="none" stroke="var(--blue)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  const e=pts.at(-1);s+=`<circle cx="${x(e.k)}" cy="${y(e.v)}" r="5" fill="var(--blue)" stroke="#fff" stroke-width="2"/><text x="${Math.min(x(e.k)+9,W-r+6)}" y="${y(e.v)-8}" style="fill:var(--ink);font-weight:700">${e.v}</text><line id="cx" y1="${t}" y2="${H-b}" stroke="#15161a" stroke-width="1" visibility="hidden"/>`;
  box.innerHTML=`<svg height="${H}" role="img" aria-label="${esc(o.label)}">${s}</svg>`;
  box.onpointermove=box.onpointerdown=ev=>{const px=ev.clientX-box.getBoundingClientRect().left,p=pts.reduce((m,q)=>Math.abs(x(q.k)-px)<Math.abs(x(m.k)-px)?q:m),c=box.querySelector('#cx');c.setAttribute('x1',x(p.k));c.setAttribute('x2',x(p.k));c.setAttribute('visibility','visible');tip(box,x(p.k),y(p.v),p.t)};
  box.onpointerleave=()=>{tip(box);box.querySelector('#cx')?.setAttribute('visibility','hidden')}}

const ring=(n,t)=>{const c=2*Math.PI*40,f=Math.min(1,n/t);return`<svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label="${n} of ${t} sessions"><circle cx="48" cy="48" r="40" fill="none" stroke="#ecebe7" stroke-width="12"/>${f?`<circle cx="48" cy="48" r="40" fill="none" stroke="#2443f0" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c*f} ${c}" transform="rotate(-90 48 48)"/>`:''}<text x="48" y="56" text-anchor="middle" font-family="Geist,system-ui,sans-serif" font-weight="600" font-size="24" fill="#131316">${n}/${t}</text></svg>`};
const goodRun=()=>{let g=0;for(let w=P0();w<mon(now());w=add(w,7))g=lifts(w,add(w,7)).length>=4?g+1:0;return g};

function today(){
  const s=next(),m=s.exercises.find(x=>['main','top'].includes(x.k))||s.exercises.find(x=>x.start!=null),p=prescribe(m),l=D.last_session[s.key],lv=level();
  $('nx').textContent=s.title;$('nxw').textContent=l?`Up next. Last done ${pl(gap(dt(l),now()),'day')} ago.`:'Up next. Never logged before.';
  $('nxl').innerHTML=`${esc(m.t)}<b>${m.k==='dist'?`${p.lb} lb`:`${p.lb} lb × ${rng(m)}`}</b>`;
  $('bar').innerHTML=['main','top'].includes(m.k)?barbell(p.lb):m.note?`<p>${esc(m.note)}</p>`:'';
  $('nxn').textContent=s.key==='work_capacity'?s.note:`Open ${s.title} in Hevy.`+(p.fresh?' Finish every set with 2 to 3 reps left.':'');
  $('exs').innerHTML=s.exercises.map(line).join('');
  const a=mon(now()),z=add(a,7),L=lifts(a,z),C=cardio(a,z),T=target(),left=T-L.length;
  $('ring').innerHTML=ring(L.length,T);$('wkn').textContent=left>0?`${left} to go`:'Week done';$('wkp').textContent=T===3?'Short first week, then 4.':T===5?'Fifth day is unlocked.':'Target is 4 sessions.';
  $('days').innerHTML=[0,1,2,3,4,5,6].map(i=>{const k=iso(add(a,i)),l=L.find(x=>x[0]===k),c=C.find(x=>x.d.slice(0,10)===k);return`<div class="${l?'l':c?'c':''} ${k===iso(now())?'now':''}" title="${esc(l?l[2]:c?c.name:'')}">${add(a,i).toLocaleDateString('en-CA',{weekday:'narrow'})}<i></i></div>`}).join('');
  const g=goodRun(),need=lv?4:2;
  $('unl').textContent=lv===2?'Everything is unlocked. Two weeks in a row under 3 sessions take it back.':lv?'Four weeks in a row with 4 sessions add sets where you need them.':'Two weeks in a row with 4 sessions unlock the fifth day and the calorie surplus.';
  $('pips').innerHTML=lv===2?'':Array.from({length:need},(_,i)=>`<i class="${i<g?'on':''}"></i>`).join('');
  $('cbox').hidden=!cardioOn();const st=step(),r=cardio(a,z,/run/).length,w=cardio(a,z,/swim/).length;
  $('cst').textContent=`Step ${st.step} of ${D.steps.length}. `+(st.note||'');
  $('todo').innerHTML=st.runs.map((x,i)=>`<li class="${i<r?'done':''}">Run: ${esc(x)}</li>`).join('')+st.swims.map((x,i)=>`<li class="${i<w?'done':''}">Swim: ${esc(x)}</li>`).join('');
  const cs=D.settings.cut_start,cut=cs&&now()>=dt(cs);$('kc').textContent=cut?'2,000':lv?'2,550':'2,300';$('food').textContent=(cut?'175':'165')+' g protein, 60–65 g fat. '+(cut?'Cutting.':(lv?'Surplus is on.':'Maintenance until the first unlock.')+(cs?' Cut starts '+fd(cs)+'.':''));
}
function progress(){
  const W=[];for(let i=25;i>=0;i--){const k=iso(add(mon(now()),-7*i)),n=(D.weeks.find(w=>w[0]===k)||[0,0])[1];W.push({k,v:n,t:`Week of ${fd(k)}\n${pl(n,'session')}`})}
  const a=W.slice(-14,-1).reduce((s,w)=>s+w.v,0)/13,b=W.slice(0,12).reduce((s,w)=>s+w.v,0)/12;
  $('ph').textContent=`${a.toFixed(1)} sessions a week`;$('pp').textContent=`Average of the last 13 weeks. The 12 weeks before that: ${b.toFixed(1)}. ${pl(D.count,'workout')} on record.`;
  const s0=add(mon(now()),-175),LD={},CD={};for(const x of D.days||D.week_sessions)(LD[x[0]]??=[]).push(x[2]||x[1]);for(const x of D.cardio)(CD[x.d.slice(0,10)]??=[]).push(x.type.replace(/_/g,' '));
  $('cal').innerHTML=Array.from({length:182},(_,i)=>{const d=add(s0,i),k=iso(d),l=LD[k],c=CD[k];return`<i class="${d>now()?'f':l?'l':c?'c':''}" title="${fd(k)}${l||c?': '+esc([...(l||[]),...(c||[])].join(', ')):''}"></i>`}).join('');
  $('lc').innerHTML=LO.map(k=>{const p=D.lifts[k]||[],v=p.slice(-14).map(x=>x[1]),lo=Math.min(...v),hi=Math.max(...v),pt=v.map((y,i)=>`${3+i*94/Math.max(1,v.length-1)},${28-(y-lo)/((hi-lo)||1)*24}`);return`<button data-l="${k}" aria-pressed="${k===lift}"><span>${LIFT[k]}</span><b>${v.at(-1)??'–'}</b><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pt.join(' ')}" fill="none" stroke="#2443f0" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></button>`}).join('');
  const bw=/^(1B|29)/.test(lift),pts=(D.lifts[lift]||[]).map(p=>({k:p[0],v:p[1],t:`${fd(p[0])}, ${dt(p[0]).getFullYear()}\n${p[2]?p[2]+' lb × '+p[3]+'\nabout '+p[1]+' lb max':pl(p[3],'rep')}`})),best=pts.reduce((m,p)=>p.v>=(m?.v||0)?p:m,null),e=pts.at(-1);
  $('lt').textContent=LIFT[lift];$('lp').textContent=e?(bw?`Best set per session, in reps. Last ${e.v}, best ${best.v}.`:`Estimated one-rep max in lb. Last ${e.v} on ${fd(e.k)}, best ${best.v} on ${fd(best.k)}.`):'';
  lineChart($('c2'),pts,{label:LIFT[lift]+' over time'});bars($('c1'),W,{ref:4,refn:'Target 4',label:'Lifting sessions per week, last 26 weeks'});
  $('ccard').hidden=!cardioOn();if(cardioOn()){const C=[];for(let i=25;i>=0;i--){const a=add(mon(now()),-7*i),c=cardio(a,add(a,7)),v=c.reduce((s,x)=>s+(+x.min||0),0);C.push({k:iso(a),v,t:`Week of ${fd(iso(a))}\n${v} min`})}$('cp').textContent='From Garmin.';bars($('c3'),C,{label:'Cardio minutes per week, last 26 weeks'})}
  const N=D.daily.filter(x=>x[1]!=null).slice(-7),avg=i=>{const v=N.map(x=>x[i]).filter(x=>x!=null);return v.length?v.reduce((a,b)=>a+ +b,0)/v.length:null},v=D.daily.filter(x=>x[5]!=null).at(-1),f=(n,d)=>n==null?'–':n.toFixed(d);
  $('rt').innerHTML=[[f(avg(1),1)+' h','Sleep, last '+N.length+' nights'],[f(avg(3),0),'Resting heart rate, bpm'],[f(avg(4),0),'Overnight HRV, ms'],[v?v[5]:'–','VO2 max'+(v?', '+fd(v[0]):'')]].map(([a,b])=>`<div><b>${a}</b><span>${b}</span></div>`).join('');
}
const MU=['chest','lats','upper_back','shoulders','biceps','triceps','quadriceps','hamstrings','glutes','calves','abdominals'],mn=m=>({upper_back:'Upper back',quadriceps:'Quads',abdominals:'Core'}[m]||m[0].toUpperCase()+m.slice(1));
function mavg(n){const a=add(mon(now()),-7*n),o={};for(const[w,m,s]of D.muscles)if(dt(w)>=a&&dt(w)<mon(now()))o[m]=(o[m]||0)+ +s;return MU.map(m=>({m,v:(o[m]||0)/n}))}
const hb=(n,v,M,k,bad,t)=>`<div class="b"><span>${n}</span><div class="t"><div class="f ${bad?'bad':''}" style="width:${v/M*100}%"></div><div class="k" style="left:${k/M*100}%"></div></div><span class="v">${t}</span></div>`;
function gaps(){
  const N=now(),last=id=>D.last_ex[id]?.d||null,ld=re=>D.cardio.filter(x=>re.test(x.type)).at(-1)?.d||null;
  const S=[['Deadlift',last('C6272009')],['Squat',[last('1E42FD5F'),last('D04AC939')].filter(Boolean).sort().at(-1)||null],['Overhead press',last('7B8D84E8')],['Barbell row',last('55E6546F')],['Bench press',last('79D0BB3A')],['Pull-ups',last('1B2B1E7C')],...(cardioOn()?[['Run',ld(/run/)],...(D.settings.swim_paused?[]:[['Swim',ld(/swim/)]])]:[])].map(([n,d])=>({n,v:d?gap(dt(d),N):null})).sort((a,b)=>(b.v??999)-(a.v??999));
  const late=S.filter(s=>s.v==null||s.v>14),M=Math.max(30,...S.map(s=>s.v||0));
  $('gh').textContent=late.length?(late[0].v==null?`${late[0].n}: never logged`:`${late[0].n}: ${late[0].v} days without it`):'Nothing is being neglected';
  $('since').innerHTML=S.map(s=>hb(s.n,s.v??M,M,14,!(s.v<=14),s.v??'–')).join('')+'<div class="key"><span><i style="background:var(--red)"></i>Neglected</span><span><i style="background:var(--blue)"></i>Current</span></div>';
  $('cn').textContent=cardioOn()?'':'Running is left out on purpose until you have four straight weeks of 4 sessions.';
  const r=lifts(add(N,-90),add(N,1)),up=r.filter(x=>/^upper/.test(x[1]||'')).length,lo=r.filter(x=>/^lower/.test(x[1]||'')).length,low=mavg(4).filter(x=>x.v<10).sort((a,b)=>a.v-b.v),F=[];
  if(up+lo&&Math.abs(up-lo)>2)F.push([`${up} upper days, ${lo} lower days`,`Last 90 days. ${lo<up?'Legs are what you skip.':'Upper body is what you skip.'}`]);
  if(low.length)F.push([`${low.length} of ${MU.length} muscles under 10 sets`,`Lowest over 4 weeks: ${low.slice(0,3).map(x=>mn(x.m).toLowerCase()+' '+x.v.toFixed(1)).join(', ')} a week.`]);
  const n7=D.daily.filter(x=>x[1]!=null).slice(-7);if(n7.length){const h=n7.reduce((a,x)=>a+ +x[1],0)/n7.length;F.push([`${h.toFixed(1)} hours of sleep`,h>=7?'Recovery is not what is holding you back.':'Below 7 hours. Fix this before adding sets.'])}
  $('find').innerHTML=F.map(([a,b])=>`<li><b>${a}</b>${b}</li>`).join('');
  $('mc').innerHTML=[4,12,26].map(n=>`<button data-w="${n}" aria-pressed="${n===mw}">${n} weeks</button>`).join('');
  const Q=mavg(mw),X=Math.max(14,...Q.map(x=>x.v));$('mus').innerHTML=Q.map(x=>hb(mn(x.m),x.v,X,10,0,x.v.toFixed(1))).join('');
  $('std').innerHTML=D.standards.map(s=>{let v=null,n='';
    if(s.exercise_id){const p=D.lifts[s.exercise_id]||[],q=p.filter(a=>gap(dt(a[0]),N)<=90),u=q.length?q:p.slice(-1),b=u.reduce((m,a)=>a[1]>=(m?.[1]||0)?a:m,null);if(b){v=b[1];n=fd(b[0])+(q.length?'':', out of date')}}
    else{const q=D.results.filter(a=>a.key===s.key).at(-1);if(q){v=+q.value;n=(/^Estimate/.test(q.note||'')?'Estimate, ':'')+fd(q.day)}}
    const f=q=>s.unit==='time'?mmss(q):q+(s.unit==='lb'?' lb':''),rat=q=>s.lower_is_better?s.target/q:q/s.target,ok=(a,b)=>s.lower_is_better?a<=b:a>=b;
    return`<div><div class="h"><span>${esc(s.label)}</span><b>${v==null?'–':f(v)}</b></div><div class="t"><div class="f" style="width:${v==null?0:Math.min(100,rat(v)*100)}%"></div><div class="k" style="left:${rat(s.minimum)*100}%"></div></div><p>${v==null?'Not tested':ok(v,s.target)?'At target':ok(v,s.minimum)?'Past the minimum':'Below the minimum'}${n?'. '+esc(n):''}<br>Minimum ${f(+s.minimum)}, target ${f(+s.target)}</p></div>`}).join('');
}
function tform(){const T=D.standards.filter(s=>!s.exercise_id),k=$('tk').value;$('tk').innerHTML=T.map(s=>`<option value="${s.key}">${esc(s.label)}</option>`).join('');if(k)$('tk').value=k;if(!$('td').value)$('td').value=iso(now());lab()}
const lab=()=>{const s=D.standards.find(s=>s.key===$('tk').value);$('tvl').textContent=s?.unit==='time'?'Time (min:sec)':'Reps'};
function plan(){
  const n=next().key,st=step().step,open=[...document.querySelectorAll('#pls details[open]')].map(d=>d.dataset.k);
  $('pcard').hidden=!!sb;
  $('pls').innerHTML=D.sessions.map(s=>`<details data-k="${s.key}" ${open.length?open.includes(s.key)?'open':'':s.key===n?'open':''}><summary><b>${esc(s.title)}</b><span class="mut">${esc(s.note)}</span>${s.key===n?'<span class="tag">Next</span>':s.key==='work_capacity'&&!unlocked()?'<span class="tag off">Locked</span>':''}</summary><ul class="exs">${s.exercises.map(line).join('')}</ul></details>`).join('');
  $('cwhen').textContent=cardioOn()?'':'Off until you have four straight weeks of 4 gym sessions, '+CS().toLocaleDateString('en-CA',{month:'long',day:'numeric',year:'numeric'})+' at the earliest. Runs are outdoors.'+(D.settings.swim_paused?' Swimming is paused.':'');
  $('stp').innerHTML=D.steps.map(s=>`<tr class="${s.step===st&&cardioOn()?'cur':''}"><td>${s.step}</td><td>${s.runs.map(esc).join('<br>')}</td><td>${s.swims.map(esc).join('<br>')}</td></tr>`).join('');
}
function history(){
  const q=$('hq').value.trim().toLowerCase(),H=hist.filter(w=>!q||(w.title+' '+(w.ex||[]).map(e=>e.t).join(' ')).toLowerCase().includes(q));
  $('hh').textContent=pl(D.count,'workout');
  $('hl').innerHTML=H.map(w=>`<details><summary><b>${esc(w.title)}</b><span class="mut">${new Date(w.start).toLocaleDateString('en-CA',{weekday:'short',month:'short',day:'numeric',year:'numeric'})}, ${w.min} min</span></summary><ul class="exs">${(w.ex||[]).map(e=>`<li><b>${esc(e.t)}</b><span class="s">${e.s.filter(s=>s[0]!=='w').map(s=>(s[1]?s[1]+' × ':'')+(s[2]??(s[3]?s[3]+' s':s[4]?s[4]+' m':'–'))).map(esc).join('<br>')}</span></li>`).join('')}</ul></details>`).join('')||`<p class="mut">No match in the ${hist.length} loaded. Load older ones to search further back.</p>`;
  $('more').hidden=hist.length>=D.count;
}
const V={today,progress,gaps,plan,history};
function draw(){if(!D)return;$('wait').hidden=true;const h=location.hash.slice(1),v=V[h]?h:'today';for(const k in V)$(k).hidden=k!==v;for(const a of document.querySelectorAll('nav a'))a.hash==='#'+v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');V[v]();if(v==='gaps')tform()}

/* Hevy update */
const kg=l=>+(l/2.2046226).toFixed(4);
function sets(x){const p=prescribe(x),n=(k,o)=>Array.from({length:k},()=>({type:'normal',...o})),warm=lb=>[[45,8],[r5(lb*.65),5],[r5(lb*.85),2]].filter(([w],i)=>w<lb&&(i===0||w>45)).map(([w,r])=>({type:'warmup',weight_kg:kg(w),reps:r}));
  if(x.k==='main')return[...warm(p.lb).slice(x.id==='C6272009'?1:0),...n(x.sets,{weight_kg:kg(p.lb),reps:x.lo})];
  if(x.k==='top')return[...warm(p.lb),...n(1,{weight_kg:kg(p.lb),reps:x.hi}),...n(x.back.n,{weight_kg:kg(r5(p.lb*x.back.pct)),reps:x.back.lo})];
  if(x.k==='reps')return[...n(1,{reps:p.reps}),...n(x.sets-1,{reps:x.lo})];
  if(x.k==='time')return n(x.sets,{duration_seconds:x.sec});
  if(x.k==='fixed')return n(x.sets,{reps:x.lo});
  if(x.k==='dist')return n(x.sets,{weight_kg:kg(p.lb),distance_meters:x.m});
  return[...(x.warm?[[.45,10],[.7,5]].map(([f,r])=>({type:'warmup',weight_kg:kg(r5(p.lb*f)),reps:r})):[]),...n(x.sets,{weight_kg:kg(p.lb),reps:x.lo})]}
const cue=x=>[x.k==='top'?`Top set of ${rng(x)}, then ${x.back.n} sets of ${rng(x.back)}.`:x.k==='reps'?`First set to 1 rep short of failure, then ${x.sets-1} sets of ${x.lo}.`:x.lo&&x.lo!==x.hi?`${rng(x)} reps.`:'',x.k==='reps'||x.k==='top'?'':x.note].filter(Boolean).join(' ')||null;
async function push(){
  $('conf').hidden=true;$('push').disabled=true;const m=$('pushm'),done=[];
  try{
    m.textContent='Saving your current routines';
    const r=await call('Hevy','get_user_routines',{page:1,pageSize:10});
    const rows=r.routines.map(x=>({id:x.id,title:x.title,body:x}));
    await sql(`insert into routine_backups(routine_id,title,body) select (a->>'id')::uuid,a->>'title',a->'body' from jsonb_array_elements(${lit(rows)}) a returning id`);
    for(const s of D.sessions.filter(s=>s.hevy_routine_id)){m.textContent='Updating '+s.title;
      await call('Hevy','update_hevy_routine',{routine_id:s.hevy_routine_id,routine:{title:s.title,exercises:s.exercises.map(x=>({exercise_template_id:x.id,rest_seconds:x.rest||60,notes:cue(x),sets:sets(x)}))}});done.push(s.title)}
    m.textContent='Hevy is up to date: '+done.join(', ')+'.';
  }catch(e){m.textContent=(done.length?'Updated '+done.join(', ')+', then stopped. ':'Nothing was changed. ')+'Hevy or Supabase '+why(e)+'.'}
  $('push').disabled=false}

$('push').onclick=()=>{$('conf').hidden=false;$('yes').focus()};$('no').onclick=()=>{$('conf').hidden=true};$('yes').onclick=push;$('syncb').onclick=()=>sb?ask():sync();
$('lc').onclick=e=>{const b=e.target.closest('[data-l]');if(b){lift=b.dataset.l;progress()}};
$('mc').onclick=e=>{const k=e.target.dataset.w;if(k){mw=+k;gaps()}};
$('tk').onchange=lab;$('hq').oninput=()=>history();
$('more').onclick=async()=>{const b=$('more');b.disabled=true;try{hist=[...hist,...await api.older(new Date(hist.at(-1).start).toISOString())];history()}catch(e){show('Older workouts did not load: Supabase '+why(e)+'.')}b.disabled=false};
$('tf').onsubmit=async e=>{e.preventDefault();const s=D.standards.find(s=>s.key===$('tk').value),r=$('tv').value.trim(),m=$('tm'),d=$('td').value;let v;
  if(s.unit==='time'){const q=r.match(/^(\d{1,2}):([0-5]\d)$/);v=q?+q[1]*60+ +q[2]:NaN}else v=/^\d{1,3}$/.test(r)?+r:NaN;
  if(!(v>0)||!/^\d{4}-\d\d-\d\d$/.test(d)){m.textContent=s.unit==='time'?'Enter a time such as 11:45, and a date.':'Enter a whole number of reps, and a date.';return}
  if(!mcp&&!sb){m.textContent='Still connecting. Try again in a moment.';return}
  m.textContent='Saving';try{await api.test(s.key,d,v);$('tv').value='';await load();m.textContent='Saved.'}catch(x){m.textContent='Not saved. Supabase '+why(x)+'.'}};
addEventListener('hashchange',()=>{draw();scrollTo(0,0)});
let rt,rw=0;const ro=new ResizeObserver(()=>{if(innerWidth===rw)return;rw=innerWidth;clearTimeout(rt);rt=setTimeout(()=>{if(D&&!$('progress').hidden)progress()},120)});ro.observe(document.body);

function fromCache(){const c=cache.get();if(c?.sessions){D=c;hist=D.recent;volume();draw();$('statt').textContent='Showing the last copy'}}
async function inClaude(s){
  if(s?.tv)$('tv').value=s.tv;if(s?.hq)$('hq').value=s.hq;
  $('syncb').hidden=false;$('waitp').textContent='If Claude asks to use Supabase, Hevy or Missingmcp MCP, allow it. That is where your data lives.';fromCache();
  mcp=await window.claude.use('mcp');
  if(!mcp){$('statt').textContent='Offline';show('This page reads your data through your Claude connectors, and they are not available in this view.');return}
  try{await load();stamp();$('syncb').disabled=false}catch(e){$('statt').textContent='Not connected';show('Supabase '+why(e)+'. Fix that, then reload this page.');return}
  const at=D.settings.synced_at;if(!D.settings.backfilled||!at||now()-new Date(at)>3*36e5)sync();
}
let chan,timer,waiting=null;
/* The portal cannot reach Hevy itself. The button asks an edge function to start the Claude task that copies the data. */
const SAY={setup:'The sync button is not connected yet. Add the SYNC_TOKEN secret in Supabase.',token:'Claude refused the sync token. Generate a new one and update SYNC_TOKEN in Supabase.',limit:'Claude has hit its hourly limit for this task. Try again later.',claude:'Claude did not start the sync. Try again in a minute.',forbidden:'This account cannot start a sync.'};
function settle(m){clearTimeout(waiting?.t);waiting=null;$('syncb').disabled=false;$('syncb').textContent='Sync now';stamp();show(m||'')}
async function ask(){
  $('syncb').disabled=true;$('syncb').textContent='Syncing';$('statt').textContent='Asking Claude to sync';show('');
  waiting={at:D?.settings?.synced_at,t:setTimeout(()=>settle('The sync has not finished after 6 minutes. Check the task named Sync training data in Claude.'),36e4)};
  const{error}=await sb.functions.invoke('sync-now',{method:'POST',body:{}});if(!waiting)return;
  if(!error){$('statt').textContent='Claude is copying your data, about a minute';return}
  let b={};try{b=await error.context.json()}catch{}
  settle(b.error==='wait'?`A sync started moments ago. Wait ${b.seconds} seconds.`:SAY[b.error]||'The sync did not start. Check your connection and try again.')}
async function portal(){
  await new Promise((ok,no)=>{const s=document.createElement('script');s.src='supabase.js';s.onload=ok;s.onerror=()=>no(new Error('the sign-in library did not load'));document.head.append(s)});
  sb=window.supabase.createClient(URL_,KEY);
  const gate=on=>{$('login').hidden=!on;$('app').hidden=on};
  const enter=async()=>{gate(false);$('out').hidden=false;$('syncb').hidden=false;$('syncb').disabled=false;fromCache();
    try{await load();stamp()}catch(e){$('statt').textContent='Not connected';show('Supabase '+why(e)+'.');return}
    const again=e=>{const k=e?.new?.key;clearTimeout(timer);timer=setTimeout(()=>load().then(()=>{const n=D.settings.sync_note;if(waiting){if(D.settings.synced_at!==waiting.at||k==='sync_note')settle(n);return}stamp();show(n)}).catch(e=>show('The update did not load: '+why(e)+'.')),1200)};
    if(chan)sb.removeChannel(chan);chan=sb.channel('training');for(const table of['workouts','activities','daily_metrics','test_results','plan_sessions','settings'])chan.on('postgres_changes',{event:'*',schema:'public',table},again);
    let was=false;chan.subscribe(s=>{const on=s==='SUBSCRIBED';$('stat').classList.toggle('live',on);if(on&&was)again();if(on)was=true;if(!on&&D&&!waiting)$('statt').textContent='Reconnecting'; else if(on&&!waiting)stamp()})};
  const{data}=await sb.auth.getSession();if(data.session)enter();else gate(true);
  $('login').onsubmit=async e=>{e.preventDefault();const b=$('lgb');b.disabled=true;$('lgm').textContent='';const{error}=await sb.auth.signInWithPassword({email:$('em').value.trim(),password:$('pw').value});b.disabled=false;
    if(error){$('lgm').textContent=/invalid/i.test(error.message)?'Wrong email or password.':error.message;return}$('pw').value='';enter()};
  $('out').onclick=async()=>{if(chan)sb.removeChannel(chan);await sb.auth.signOut({scope:'local'});cache.set(null);location.reload()};
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&D&&!$('app').hidden)load().then(()=>{if(waiting){if(D.settings.synced_at!==waiting.at)settle(D.settings.sync_note)}else stamp()}).catch(()=>{})});
}
if(window.claude?.use){const hot=window.claude.hot;hot?.snapshot?.(()=>({tv:$('tv').value,hq:$('hq').value}));hot?.ready?hot.ready(inClaude):inClaude(hot?.data)}
else portal().catch(e=>show('The portal could not start: '+e.message+'.'));
}
