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
async function load(){const d=await api.dash();if(!d?.sessions)throw new Error('this account has no access');D=d;const n=hist.length;hist=n>D.recent.length?[...D.recent,...hist.filter(h=>!D.recent.some(r=>r.id===h.id)&&h.start<D.recent.at(-1).start)]:D.recent;cache.set(D);volume();draw();food()}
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
    await garminDays();
  }catch(e){bad.push((e.server||'Garmin')+' '+why(e))}
  try{$('statt').textContent='Reading Google Calendar';await calendars()}catch(e){bad.push((e.server||'Google Calendar')+' '+why(e))}
  try{const f=await toGarmin();if(f)bad.push(f)}catch(e){bad.push('Garmin upload: '+(e.server||'Garmin')+' '+why(e))}
  try{await load()}catch(e){bad.push('Supabase '+why(e))}
  show(bad.length?'Some data was not refreshed: '+bad.join('; ')+'.':'');
  busy=false;$('syncb').disabled=false;stamp();
}
/* Day details for Home and Body: all of today, plus yesterday's totals once that day is over. */
const KEEP={stats:['total_steps','daily_step_goal','avg_stress_level','max_stress_level','body_battery_highest','body_battery_lowest','body_battery_current','total_calories','active_calories','last_7_days_avg_resting_hr'],
  sleep:['sleep_start','sleep_end','sleep_score_qualifier','deep_sleep_seconds','light_sleep_seconds','rem_sleep_seconds','awake_seconds'],
  readiness:['timestamp','level','score','sleep_factor_percent','recovery_factor_percent','training_load_factor_percent','hrv_factor_percent','stress_history_factor_percent','sleep_history_factor_percent'],
  hrv:['weekly_avg_hrv_ms','baseline_balanced_low_ms','baseline_balanced_upper_ms','status'],status:['training_status_feedback','vo2_max'],intensity:['total_minutes','weekly_goal','week_start']};
async function garminDays(){
  const t=iso(now()),y=iso(add(now(),-1)),ask=(f,i)=>call(GAR,f,i).then(r=>r&&typeof r==='object'?r:null).catch(()=>null),
    keep=(k,o)=>{if(!o)return;const v=Object.fromEntries(KEEP[k].filter(f=>o[f]!=null).map(f=>[f,o[f]]));return Object.keys(v).length?v:undefined},
    save=async(d,o)=>{o=JSON.parse(JSON.stringify(o));if(Object.keys(o).length)await sql(`select ingest_garmin_day('${d}',${lit(o)})`);return Object.keys(o).length};
  const[st,sl,rd,hv,ts,im,bb,ys,yl]=await Promise.all([ask('get_stats',{date:t}),ask('get_sleep_summary',{date:t}),ask('get_training_readiness',{date:t}),ask('get_hrv_data',{date:t}),ask('get_training_status',{date:t}),ask('get_weekly_intensity_minutes',{end_date:t,weeks:1}),ask('get_all_day_stress',{date:t}),ask('get_stats',{date:y}),ask('get_sleep_summary',{date:y})]);
  const q=(bb?.bodyBatteryValuesArray||[]).filter(v=>v[2]!=null),w=im?.weekly_data?.find(v=>v.week_start===iso(mon(now()))),r0=Array.isArray(rd)?rd[0]:rd;
  await save(y,{stats:keep('stats',ys),sleep:keep('sleep',yl)});
  if(!await save(t,{stats:keep('stats',st),sleep:keep('sleep',sl),readiness:keep('readiness',r0),hrv:keep('hrv',hv),status:keep('status',ts),intensity:keep('intensity',w),bb:q.length?q.filter((v,i)=>i%10===0||i===q.length-1).map(v=>[v[0],v[2]]):undefined}))throw new Error('no data for today')}
/* The next 65 days of each calendar replace what the database holds for them. */
async function calendars(){
  const ids=D?.settings?.calendars;if(!ids)return;const a=iso(now()),z=iso(add(now(),65)),at=x=>x.dateTime||x.date;
  for(const[c,id]of Object.entries({main:'',...ids})){const E=[];let tok;
    do{const q=await call('Google Calendar','list_events',{...(id&&{calendarId:id}),startTime:a+'T00:00:00',endTime:z+'T00:00:00',pageSize:250,...(tok&&{pageToken:tok})});
      if(!q||typeof q!=='object'||q.isError)throw new Error('no answer for '+c);
      E.push(...(q.events||[]).filter(e=>e.status!=='cancelled').map(e=>[at(e.start),at(e.end),e.summary||'']));tok=q.nextPageToken}while(tok);
    await sql(`select ingest_calendar('${c}','${a}','${z}',${lit(E)})`)}}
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
const stamp=()=>{const s=D?.settings?.synced_at;$('statt').textContent=(sb?'Live, data from ':'Synced ')+(s?new Date(s).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'an unknown time')};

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
function dose(x,p,and){
  if(x.k==='top')return `${p.lb} × ${rng(x)}${and}${r5(p.lb*x.back.pct)} × ${rng(x.back)} × ${x.back.n}`;
  if(x.k==='reps')return `${p.reps} max, then ${x.lo} × ${x.sets-1}`;
  if(x.k==='time')return x.sec>=120?`${x.sets>1?x.sets+' × ':''}${x.sec/60} min`:`${x.sets} × ${x.sec} s`;
  if(x.k==='dist')return `${p.lb} lb, ${x.sets} × ${x.m} m`;
  if(x.k==='fixed')return `${x.sets} × ${rng(x)}`;
  return `${p.lb} lb, ${x.sets} × ${rng(x)}`}
function line(x){const p=prescribe(x),l=dose(x,p,'<br>');
  const q=D.last_ex[x.id],s=q&&q.s.map(s=>s[1]!=null?(s[0]?s[0]+'×':'')+s[1]:s[2]?s[2]+' s':s[0]?s[0]+' lb':'').filter(Boolean).join(', ');
  return `<li><b>${esc(x.t)}</b><span class="l num">${l}</span><span class="s">${esc(x.note||p.note||'')}</span><span class="s num">${s?'Last, '+fd(q.d)+': '+esc(s):'New'}</span></li>`}

/* Calendar. Google events and bills both come from the database.
   A bill with an alert follows the alerts calendar: its dates, and its amount when the alert differs by a dollar or more. */
let month=null,pick=null;
const cash=n=>'$'+Math.round(n).toLocaleString('en-CA'),cents=n=>n==null?'Varies':'$'+n.toLocaleString('en-CA',{minimumFractionDigits:2,maximumFractionDigits:2});
const price=t=>{const m=t.match(/(\d[\d., ]*?)\s*\$/)||t.match(/\$\s*(\d[\d., ]*)/);if(!m)return null;const v=parseFloat(m[1].trim().replace(/[ .,](?=\d{3}(\D|$))/g,'').replace(',','.'));return v>=0?v:null};
const EVERY={'2weeks':'Every 2 weeks',month:'Monthly','2months':'Every 2 months',alert:'From your alerts'};
function rule(b,a,z){const o=[],t=dt(b.anchor);for(let i=0;i<999;i++){let d;if(b.every==='2weeks')d=add(t,14*i);else{const m=new Date(t.getFullYear(),t.getMonth()+i*(b.every==='2months'?2:1),1);d=new Date(m.getFullYear(),m.getMonth(),Math.min(t.getDate(),new Date(m.getFullYear(),m.getMonth()+1,0).getDate()))}d=iso(d);if(d>z)break;if(d>=a)o.push(d)}return o}
/* Everything due from day a to day z, both included, oldest first. */
function due(a,z){
  const to=D.settings.calendar_to_alerts,al=(D.calendar||[]).filter(e=>e.c==='alerts'),used=new Set(),o=[];
  for(const b of D.bills||[]){
    if(b.alert&&to){const re=new RegExp(b.alert,'i'),E=al.filter(e=>re.test(e.t));if(!E.length)continue;
      for(const e of E){used.add(e);const p=price(e.t),d=iso(add(dt(e.d),b.alert_offset||0));o.push({d,b,v:p!=null&&(b.amount==null||Math.abs(p-b.amount)>=1)?p:b.amount})}
      const last=iso(add(dt(to),b.alert_offset||0));if(z>=last)for(const d of rule(b,last,z))o.push({d,b,v:b.amount})}
    else for(const d of rule(b,a,z))o.push({d,b,v:b.amount})}
  for(const e of al)if(!used.has(e)){const v=price(e.t);if(v!=null){const n=e.t.replace(/\s*[-|:]?\s*(\$\s*[\d., ]+|[\d., ]+\$)\s*/,' ').trim()||e.t;o.push({d:e.d,v,b:{key:'alert:'+n,name:n,short:n,every:'alert',alert:'.',counts:true}})}}
  return o.filter(x=>x.d>=a&&x.d<=z).sort((x,y)=>x.d<y.d?-1:x.d>y.d?1:0)}
const billed=e=>price(e.t)!=null||(D.bills||[]).some(b=>b.alert&&new RegExp(b.alert,'i').test(e.t));
const hour=t=>{const[h,m]=t.split(':').map(Number);return(h%12||12)+(m?':'+pad(m):'')+(h<12?' AM':' PM')};
/* One day's entries: workout, home session, bill, card payment, other event. */
function entries(d,money){
  const T=iso(now()),E=(D.calendar||[]).filter(e=>e.d<=d&&e.u>=d),W=D.week_sessions.filter(x=>x[0]===d),o=W.map(x=>({k:'w',n:x[2],s:x[2],r:'Done'}));
  for(const e of E.filter(e=>e.c==='gym')){const n=e.t.replace(/^(gym|home)\s*[-|:]\s*/i,''),p=/prehab|mobility/i.test(n);if(p||!W.length)o.push({k:p?'p':'w',n,s:p?'Prehab':n,r:d>=T&&e.at?hour(e.at):''})}
  o.sort((a,b)=>'wp'.indexOf(a.k)-'wp'.indexOf(b.k));
  for(const x of money.filter(x=>x.d===d))o.push(x.b.counts?{k:'b',n:x.b.name,s:x.b.short,r:x.v==null?'varies':cash(x.v),f:cents(x.v)}:{k:'v',n:x.b.name+', about this date',s:x.b.short,r:'about',f:''});
  for(const e of E)if(e.c==='main'||e.c==='alerts'&&!billed(e))o.push({k:'o',n:e.t,s:e.t,r:e.at&&e.d===d?hour(e.at):''});
  return o}
const mstart=d=>new Date(d.getFullYear(),d.getMonth(),1),long=d=>d.toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
/* Months that are fully synced, plus the current one. */
function span(){const t=mstart(add(mon(now()),6)),f=(D.calendar||[])[0],to=['main','gym','alerts'].map(c=>D.settings['calendar_to_'+c]).filter(Boolean).sort()[0];let a=f?mstart(dt(f.d)):t,z=t;if(a>t)a=t;if(to){const e=mstart(dt(to));e.setMonth(e.getMonth()-1);if(e>z)z=e}return{t,a,z}}
function turn(n){const m=month||span().t;month=new Date(m.getFullYear(),m.getMonth()+n,1);grid()}
function grid(){
  const S=span();if(!month||month<S.a||month>S.z)month=S.t;
  const T=iso(now()),a=mon(month),z=add(mon(new Date(month.getFullYear(),month.getMonth()+1,0)),6),M=due(iso(a),iso(z));
  $('cm').textContent=month.toLocaleDateString('en-US',{month:'long',year:'numeric'});$('cprev').disabled=month<=S.a;$('cnext').disabled=month>=S.z;
  let h=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d=>`<div class="wd">${d}</div>`).join('');
  for(let d=a;d<=z;d=add(d,1)){const k=iso(d),E=entries(k,M),t=k===T,n=d.getDate(),out=d.getMonth()!==month.getMonth(),full=t?'Today':+d===+a||n===1?fd(k).replace('.',''):n;
    h+=`<div class="dy${t?' t':''}${k<T?' past':''}${out?' out':''}"><button class="hit" data-d="${k}" aria-label="${long(d)}, ${E.length?E.length+(E.length===1?' entry':' entries'):'nothing'}"></button><span class="n"><span class="wide">${full}</span><span class="tiny">${n}</span></span><div class="ev">${E.map(e=>`<div class="k-${e.k}" title="${esc(e.n+(e.f||e.r?', '+(e.f||e.r):''))}"><span>${esc(e.s)}</span><b>${esc(e.r)}</b></div>`).join('')}</div><div class="dots">${E.filter(e=>'wp'.includes(e.k)).slice(0,1).map(e=>`<i class="k-${e.k}"></i>`).join('')}<span>${E.filter(e=>'bvo'.includes(e.k)).slice(0,4).map(e=>`<i class="k-${e.k}"></i>`).join('')}</span></div></div>`}
  $('cg').innerHTML=h}
/* Phone only: the next 7 days, or the day that was tapped. */
function agenda(){
  const T=now(),D0=pick?[dt(pick)]:Array.from({length:7},(_,i)=>add(T,i+1)),M=due(iso(D0[0]),iso(D0.at(-1)));
  const H=D0.map(d=>[d,entries(iso(d),M)]).filter(x=>x[1].length||pick).map(([d,E])=>`<div class="ag"><div>${d.toLocaleDateString('en-US',{weekday:'short'})}<b>${d.getDate()}</b></div><ul>${E.map(e=>`<li class="k-${e.k}"><i></i><span>${esc(e.n)}</span><b>${esc(e.f??e.r)}</b></li>`).join('')||'<li class="mut">Nothing planned</li>'}</ul></div>`).join('');
  $('cag').innerHTML=head(pick?long(D0[0]):'Next 7 days',pick?'<button id="cback">Next 7 days</button>':'')+(H||'<p class="mut">Nothing planned.</p>')}
function calendar(){
  const T=now(),t=iso(T),e=iso(add(T,30)),sun=iso(add(mon(T),6)),M=due(t,e).filter(x=>x.b.counts),sum=a=>a.reduce((n,x)=>n+(x.v||0),0),wk=sum(due(t,sun).filter(x=>x.b.counts)),A=sum(M);
  $('ch1').textContent=wk?cash(wk)+' in bills left this week':'No bills left this week';$('cdate').textContent=long(T);
  grid();agenda();
  const W=[];for(let w=mon(T);iso(w)<=e;w=add(w,7)){const a=iso(w)<t?t:iso(w),z=iso(add(w,6));W.push([a,sum(M.filter(x=>x.d>=a&&x.d<=z))])}
  const X=Math.max(...W.map(x=>x[1]),1),acc=[['Save','From Save, your savings account'],['Online','On Online, your credit card'],[null,'Account not set']].map(([k,n])=>[n,sum(M.filter(x=>(x.b.account||null)===k))]).filter((x,i)=>i<2||x[1]),vary=M.filter(x=>x.v==null).map(x=>x.b.short.toLowerCase());
  $('cmon').innerHTML=`<h2>Bills, next 30 days</h2><div><span class="fig" style="font-size:72px">${cash(A)}</span><p class="mut">${long(T).split(', ')[1]} to ${long(add(T,30)).split(', ')[1]}. Leaves out ${vary.length?[...new Set(vary)].join(' and ')+', which varies, and ':''}the credit card payment, so nothing counts twice.</p></div>
  <div class="acc">${acc.map(([n,v])=>`<div><div class="sp"><span>${n}</span><b>${cash(v)}</b></div>${me(A?v/A*100:0)}</div>`).join('')}</div>
  <div class="wks"><p class="mut">By week, starting</p><div class="cols">${W.map(([d,v])=>`<div><b>${cash(v)}</b><i style="height:${Math.max(2,v/X*(innerWidth<760?120:210))}px"></i>${fd(d).replace('.','')}</div>`).join('')}</div></div>`;
  const far=due(t,iso(add(T,70))),L=[];for(const x of far)if(x.b.counts&&!L.some(y=>y.b.key===x.b.key))L.push(x);
  const rem=b=>!b.alert?'No':b.alert_offset===1?'Yes, a day before':b.alert_offset?'Yes, '+pl(b.alert_offset,'day')+' before':'Yes';
  $('cbt').innerHTML=L.map(({d,b,v})=>`<tr><th scope="row">${esc(b.name)}</th><td>${fd(d).replace('.','')}</td><td class="r">${cents(v)}</td><td>${EVERY[b.every]}</td><td>${esc(b.account||'Not set')}</td><td class="${b.alert?'':'mut'}">${rem(b)}</td></tr>`).join('');
  $('cbl').innerHTML=L.map(({d,b,v})=>`<li><span>${esc(b.name)}<small>${EVERY[b.every]}${b.account?', '+esc(b.account):''}</small></span><b>${cents(v)}<small>${fd(d).replace('.','')}</small></b></li>`).join('');
}

/* drawing */
function barbell(lb){
  const H={45:150,35:136,25:120,10:96,5:76,2.5:60},side=[];let r=(lb-45)/2;for(const p of[45,35,25,10,5,2.5])while(r>=p-.01){side.push(p);r-=p}
  const wd=p=>p>=25?46:p===10?42:34,out=side.reduce((a,p)=>a+wd(p)+4,0)+60,C=out+130,W=C*2,ink='#0f1f22';
  let o=`<rect x="0" y="75" width="${W}" height="10" rx="5" fill="${ink}" opacity=".45"/>`;
  for(const d of[-1,1]){let x=C+d*118;o+=`<rect x="${d<0?x:x-12}" y="60" width="12" height="40" rx="4" fill="${ink}"/>`;x+=d*4;
    for(const p of side){const h=H[p],w=wd(p),a=d<0?x-w:x;o+=`<rect x="${a}" y="${80-h/2}" width="${w}" height="${h}" rx="9" fill="${ink}"/><text x="${a+w/2}" y="86" fill="#ff7b45" font-family="Archivo,Arial,sans-serif" font-weight="700" font-size="${p===2.5?16:20}" text-anchor="middle">${p}</text>`;x+=d*(w+4)}}
  return`<svg viewBox="0 0 ${W} 160" role="img" aria-label="Barbell at ${lb} lb: ${side.join(', ')||'no plates'} per side">${o}</svg>`}
const perSide=lb=>{const side=[];let r=(lb-45)/2;for(const p of[45,35,25,10,5,2.5])while(r>=p-.01){side.push(p);r-=p}return side.length?side.join(' + ')+' per side':'Empty bar'};
function tip(box,x,y,t){let e=box.querySelector('.tip');if(!t){e?.remove();return}if(!e){e=document.createElement('div');e.className='tip';box.append(e)}e.textContent=t;const w=e.offsetWidth/2;e.style.left=Math.min(box.clientWidth-w,Math.max(w,x))+'px';e.style.top=(y-8)+'px'}
const ticks=m=>{const s=[1,2,5,10,20,25,50,100,200,500,1000,2000,2500,5000].find(s=>m/s<=4.5)||10000;return Array.from({length:Math.ceil(m/s)+1},(_,i)=>i*s)};
function bars(box,data,o){
  const W=box.clientWidth,col=o.color||'var(--train)';if(!W)return;const H=210,l=o.wide?46:34,b=26,t=12,T=ticks(Math.max(o.ref||0,...data.map(d=>d.v),1)),M=T.at(-1),y=v=>t+(H-t-b)*(1-v/M),bw=(W-l)/data.length,w=Math.min(24,bw-3);
  let s=T.map(v=>`<line x1="${l}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${v?'#d5dede':'#94a3a6'}"/><text x="${l-8}" y="${y(v)+4}" text-anchor="end">${v.toLocaleString('en-CA')}</text>`).join('');
  let pm='',lx=-99;data.forEach((d,i)=>{const x=l+i*bw+(bw-w)/2,h=y(0)-y(d.v),r=Math.min(6,h,w/2);if(d.lo!=null&&d.v)s+=`<rect x="${x}" y="${y(d.v)}" width="${w}" height="${Math.max(6,y(d.lo)-y(d.v))}" rx="${Math.min(6,w/2)}" fill="${col}"/>`;else if(d.v)s+=`<path d="M${x},${y(0)}v${-(h-r)}q0,${-r} ${r},${-r}h${w-2*r}q${r},0 ${r},${r}v${h-r}z" fill="${col}"/>`;
    const m=o.days?fd(d.k):dt(d.k).toLocaleDateString('en-CA',{month:'short'});if(m!==pm&&x-lx>(o.days?58:36)&&x<W-(o.days?40:26)){s+=`<text x="${x}" y="${H-6}">${m}</text>`;lx=x}pm=m;s+=`<rect data-i="${i}" x="${l+i*bw}" y="${t}" width="${bw}" height="${H-t-b}" fill="transparent"/>`});
  if(o.ref)s+=`<line x1="${l}" x2="${W}" y1="${y(o.ref)}" y2="${y(o.ref)}" stroke="var(--mut)" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${W}" y="${y(o.ref)-6}" text-anchor="end" style="paint-order:stroke;stroke:var(--card);stroke-width:4px">${o.refn}</text>`;
  box.innerHTML=`<svg height="${H}" role="img" aria-label="${esc(o.label)}">${s}</svg>`;
  box.onpointermove=box.onpointerdown=e=>{const i=e.target.dataset?.i;i!=null?tip(box,l+(+i+.5)*bw,y(data[i].v),data[i].t):tip(box)};box.onpointerleave=()=>tip(box)}
function lineChart(box,pts,o){
  const W=box.clientWidth;if(!W)return;if(!pts.length){box.innerHTML='<p class="mut">Nothing logged yet.</p>';return}
  const col=o.color||'var(--train)',H=o.h||240,l=40,b=26,t=16,r=44,vs=[...pts.map(p=>p.v),...(o.band||[])],lo0=Math.min(...vs),hi0=Math.max(...vs),st=[1,2,5,10,20,25,50].find(s=>(hi0-lo0)/s<=4)||50,B=o.band,lo=Math.floor(lo0/st)*st-(lo0%st?0:st),hi=Math.ceil(hi0/st)*st;
  const a=+dt(pts[0].k),z=+now(),x=d=>l+(W-l-r)*((+dt(d)-a)/((z-a)||1)),y=v=>t+(H-t-b)*(1-(v-lo)/(hi-lo||1));let s=B?`<rect x="${l}" y="${y(B[1])}" width="${W-r-l}" height="${y(B[0])-y(B[1])}" rx="6" fill="#dcebe9"/>`:'';
  for(let v=lo;v<=hi;v+=st)s+=`<line x1="${l}" x2="${W-r}" y1="${y(v)}" y2="${y(v)}" stroke="#d5dede"/><text x="${l-8}" y="${y(v)+4}" text-anchor="end">${v}</text>`;
  let lx=-99;if(o.days){const n=Math.max(1,Math.ceil(gap(new Date(a),now())/Math.max(1,Math.floor((W-l-r)/76))));for(let m=new Date(a);m<=now();m=add(m,n))s+=`<text x="${x(iso(m))}" y="${H-6}">${fd(iso(m))}</text>`}
  else for(let m=new Date(dt(pts[0].k).getFullYear(),dt(pts[0].k).getMonth()+1,1);m<now();m=new Date(m.getFullYear(),m.getMonth()+1,1)){const q=x(iso(m));if(q-lx>48&&q<W-r-10){s+=`<text x="${q}" y="${H-6}">${m.toLocaleDateString('en-CA',{month:'short'})}</text>`;lx=q}}
  s+=`<polyline points="${pts.map(p=>x(p.k)+','+y(p.v)).join(' ')}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`;
  const e=pts.at(-1);s+=`<circle cx="${x(e.k)}" cy="${y(e.v)}" r="5" fill="${col}" stroke="var(--card)" stroke-width="2"/><text x="${Math.min(x(e.k)+9,W-r+6)}" y="${y(e.v)-8}" style="fill:var(--ink);font-weight:700">${e.v}</text><line id="cx" y1="${t}" y2="${H-b}" stroke="#51636a" stroke-width="1" visibility="hidden"/>`;
  box.innerHTML=`<svg height="${H}" role="img" aria-label="${esc(o.label)}">${s}</svg>`;
  box.onpointermove=box.onpointerdown=ev=>{const px=ev.clientX-box.getBoundingClientRect().left,p=pts.reduce((m,q)=>Math.abs(x(q.k)-px)<Math.abs(x(m.k)-px)?q:m),c=box.querySelector('#cx');c.setAttribute('x1',x(p.k));c.setAttribute('x2',x(p.k));c.setAttribute('visibility','visible');tip(box,x(p.k),y(p.v),p.t)};
  box.onpointerleave=()=>{tip(box);box.querySelector('#cx')?.setAttribute('visibility','hidden')}}

const goodRun=()=>{let g=0;for(let w=P0();w<mon(now());w=add(w,7))g=lifts(w,add(w,7)).length>=4?g+1:0;return g};

/* Garmin day details. Each part shows its latest day, dated when that is not today. */
const gd=k=>(D.garmin||[]).filter(g=>g[k]).at(-1),onDay=(d,t)=>d===iso(now())?t:fd(d),low=s=>String(s||'').replace(/_\d+$/,'').replace(/_/g,' ').toLowerCase(),cap=s=>s[0]?s[0].toUpperCase()+s.slice(1):s;
const clock=d=>new Date(d).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}),hm=(s,u='')=>{const m=Math.round(s/60);return m<60?m+' min':Math.floor(m/60)+' h '+pad(m%60)+u};
const me=p=>`<div class="me"><i style="width:${Math.max(0,Math.min(100,p))}%"></i></div>`,head=(a,b)=>`<div class="sp"><h2>${a}</h2>${b}</div>`;
const none=t=>`<h2>${t}</h2><p class="mut">Nothing from Garmin yet. Sync now brings it in.</p>`;

function hero(){
  const R=gd('readiness'),r=R?.readiness,B=(D.garmin||[]).filter(g=>g.bb?.length>1).at(-1);let h='';
  if(r){const f=[['Sleep','sleep_factor'],['HRV','hrv_factor'],['Sleep history','sleep_history_factor'],['Stress history','stress_history_factor'],['Recovery time','recovery_factor'],['Training load','training_load_factor']].map(([n,k])=>[n,r[k+'_percent']]).filter(x=>x[1]!=null);
    h+=`<div class="rd"><div><h2>Training readiness</h2><div class="fr"><span class="fig xl">${esc(r.score)}</span><small><strong>${esc(cap(low(r.level)))}</strong>${R.d===iso(now())?'at '+clock(r.timestamp):fd(R.d)}</small></div></div><div class="fac">${f.map(([n,v])=>`<div><div class="sp"><span>${n}</span><b>${esc(v)}</b></div>${me(v)}</div>`).join('')}</div></div>`}
  if(B){const b=B.bb,a=+dt(B.d),z=b.at(-1)[0],X=t=>(t-a)/(z-a)*100,s=B.sleep,bands=[...D.recent.filter(w=>iso(new Date(w.start))===B.d).map(w=>[+new Date(w.start),+w.min,w.title]),...D.cardio.filter(c=>c.d.slice(0,10)===B.d).map(c=>[+new Date(c.d),+c.min,c.name])].filter(w=>w[0]<z);
    let o='';if(s?.sleep_end>a){const e=Math.min(100,X(s.sleep_end));o+=`<div class="z" style="left:0;width:${e}%"></div><span class="n" style="left:12px">Asleep, ${hm((D.daily.find(x=>x[0]===B.d)?.[1]||0)*3600||secs(s,'deep')+secs(s,'light')+secs(s,'rem'))}</span>`}
    for(const[t,m,n]of bands){const l=X(t),e=Math.min(100,X(t+m*6e4));o+=`<div class="z g" style="left:${l}%;width:${e-l}%"></div><span class="n gn" style="${l>50?`right:calc(${100-l}% + 8px)`:`left:calc(${e}% + 8px)`}">${esc(n)}</span>`}
    const p=b.map(v=>(X(v[0])*10).toFixed(1)+','+(200-v[1]*2)).join(' '),hrs=(z-a)/36e5,st=[1,2,3,4,6].find(n=>hrs/n<=(innerWidth<560?3:5))||6;let tk='';
    for(let t=0;t<=hrs;t+=st){const x=X(a+t*36e5);tk+=`<span style="${x>94?'right:0':`left:${x}%${x>4?';transform:translateX(-50%)':''}`}">${t===12?'Noon':(t%12||12)+(t<12||t===24?' AM':' PM')}</span>`}
    h+=`<div class="bbx"><div class="sp" style="align-items:flex-end"><div><h2>Body Battery</h2><small>Highest ${Math.max(...b.map(v=>v[1]),B.stats?.body_battery_highest||0)}</small></div><div class="un"><span class="fig">${esc(b.at(-1)[1])}</span><small>${B.d===iso(now())?'':fd(B.d)+', '}at ${clock(z)}</small></div></div>
    <div class="curve" id="curve">${o}<svg viewBox="0 0 1000 200" preserveAspectRatio="none" role="img" aria-label="Body Battery from midnight to ${clock(z)}, from ${b[0][1]} to ${b.at(-1)[1]}"><polygon points="${X(b[0][0])*10},200 ${p} 1000,200" fill="#6fdccb" opacity=".12"/><polyline points="${p}" fill="none" stroke="#6fdccb" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg><i class="pt" style="left:100%;top:${100-b.at(-1)[1]}%"></i></div><div class="hx">${tk}</div></div>`}
  $('hero').innerHTML=h||none('Training readiness');
  if(B){const b=B.bb,a=+dt(B.d),z=b.at(-1)[0];scrub($('curve'),b.map(v=>({x:(v[0]-a)/(z-a),y:1-v[1]/100,t:v[1]+' at '+clock(v[0])})))}
}
/* Points as fractions of the box. The dot and the label follow the pointer and go back to the last point. */
function scrub(box,P){const d=box.querySelector('.pt'),put=p=>{d.style.left=p.x*100+'%';d.style.top=p.y*100+'%'};
  box.onpointermove=box.onpointerdown=e=>{const q=box.getBoundingClientRect(),x=(e.clientX-q.left)/q.width,p=P.reduce((m,v)=>Math.abs(v.x-x)<Math.abs(m.x-x)?v:m);put(p);tip(box,p.x*q.width,p.y*q.height-4,p.t)};
  box.onpointerleave=()=>{put(P.at(-1));tip(box)}}
function trend(id,title,i,unit,band,note){
  const v=D.daily.filter(x=>x[i]!=null&&gap(dt(x[0]),now())<=14),e=v.at(-1);if(!e){$(id).innerHTML=none(title);return}
  const n=[...v.map(x=>+x[i]),...(band||[])],a=Math.min(...n),b=Math.max(...n),p=Math.max(2,(b-a)*.12),y=q=>1-(q-a+p)/(b-a+2*p),t0=dt(v[0][0]),w=gap(t0,dt(e[0]))||1,P=v.map(x=>({x:v.length>1?gap(t0,dt(x[0]))/w:1,y:y(x[i]),t:fd(x[0])+': '+x[i]+' '+unit}));
  $(id).innerHTML=`<h2>${title}</h2><div class="un"><span class="fig">${esc(e[i])}</span><small>${unit}${e[0]===iso(now())?'':', '+fd(e[0])}</small></div><div><div class="tr">${band?`<div class="bd" style="top:${y(band[1])*100}%;bottom:${100-y(band[0])*100}%"></div><span class="bn" style="top:${y(band[1])*100}%">Your range, ${band.join('–')}</span>`:''}<svg viewBox="0 0 1000 100" preserveAspectRatio="none" role="img" aria-label="${title}, ${fd(v[0][0])} to ${fd(e[0])}, now ${e[i]} ${unit}"><polyline points="${P.map(q=>q.x*1000+','+q.y*100).join(' ')}" fill="none" stroke="#0b7f78" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg><i class="pt" style="left:100%;top:${P.at(-1).y*100}%"></i></div><div class="ax"><span>${fd(v[0][0])}</span><span>${onDay(e[0],'Today')}</span></div></div>${note?`<p class="mut">${note}</p>`:''}`;
  scrub($(id).querySelector('.tr'),P)}
const STG=[['Deep','deep','--deep'],['REM','rem','--rem'],['Light','light','--light'],['Awake','awake','--awake']],secs=(s,k)=>+s[k==='awake'?'awake_seconds':k+'_sleep_seconds']||0;
const band=()=>{const h=gd('hrv')?.hrv;return h?.baseline_balanced_low_ms&&h.baseline_balanced_upper_ms?[h.baseline_balanced_low_ms,h.baseline_balanced_upper_ms]:null};
const hrvNote=()=>{const h=gd('hrv')?.hrv,b=band(),w=h?.weekly_avg_hrv_ms;return w&&b?`Your 7-day average is ${w}, ${w<b[0]?(b[0]-w<=3?'just under':'under'):w>b[1]?'above':'inside'} your range.`:''};
const rhrNote=()=>{const g=gd('stats'),a=g?.stats.last_7_days_avg_resting_hr,e=D.daily.filter(x=>x[3]!=null).at(-1);if(!a||!e||e[0]!==g.d)return'';const d=e[3]-a;return d?`${Math.abs(d)} ${d<0?'below':'above'} your 7-day average of ${a}.`:`The same as your 7-day average.`};

function home(){
  const s=next(),m=s.exercises.find(x=>['main','top'].includes(x.k))||s.exercises.find(x=>x.start!=null),p=prescribe(m),l=D.last_session[s.key],T0=iso(now()),w0=D.recent[0],bar=['main','top'].includes(m.k),done=w0&&iso(new Date(w0.start))===T0;
  $('hl1').textContent=(done?w0.title+' is done. ':'')+s.title+' is next.';$('hdate').textContent=now().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
  hero();
  $('nxt').innerHTML=`<div class="sp" style="align-items:flex-start"><div><h2>Up next</h2><div class="fig">${esc(s.title)}</div></div><small>${l?'Last done<br>'+fd(l):'Never<br>logged'}</small></div>
  <div>${bar?barbell(p.lb):''}<p class="sp"><b>${esc(m.t)}, ${p.lb} lb${m.k==='dist'?'':' × '+rng(m)}</b>${bar?`<span>${perSide(p.lb)}</span>`:''}</p></div>
  <ul class="mini">${s.exercises.slice(0,6).map(x=>`<li><span>${esc(x.t.replace(/ \(per side\)$/,''))}</span><b>${dose(x,prescribe(x),', then ')}</b></li>`).join('')}</ul>
  ${s.key==='work_capacity'?`<p>${esc(s.note)}</p>`:fuel()?`<p>${fuel()}</p>`:p.fresh?'<p>Finish every set with 2 to 3 reps left.</p>':''}<a class="go" href="#plan">See all ${s.exercises.length} exercises</a>`;

  const N=D.daily.filter(x=>x[1]!=null).slice(-7),e=N.at(-1),g=e&&(D.garmin||[]).find(x=>x.d===e[0])?.sleep;
  if(e){const M=Math.max(...N.map(x=>+x[1])),avg=N.reduce((a,x)=>a+ +x[1],0)/N.length;
    $('hsl').innerHTML=`<div class="sl"><div><h2>Sleep${e[0]===T0?'':', '+fd(e[0])}</h2><div class="fr"><span class="fig" style="font-size:54px">${hm(e[1]*3600)}</span><small>${e[2]!=null?'Score '+e[2]:''}${g?.sleep_score_qualifier?'<br>'+esc(cap(low(g.sleep_score_qualifier))):''}</small></div>${g?`<div class="stg">${STG.map(([,k,c])=>secs(g,k)?`<i style="flex:${secs(g,k)} 1 0;background:var(${c})"></i>`:'').join('')}</div><div class="stk">${STG.map(([n,k,c])=>`<span><i style="background:var(${c})"></i>${n}<b>${hm(secs(g,k))}</b></span>`).join('')}</div>`:''}</div>
    <div><p class="mut">Hours a night, average ${avg.toFixed(1)}</p><div class="cols">${N.map((x,i)=>`<div class="${i===N.length-1?'now':''}" title="${fd(x[0])}">${(+x[1]).toFixed(1)}<i style="height:${x[1]/M*132}px"></i>${dt(x[0]).toLocaleDateString('en-US',{weekday:'short'})}</div>`).join('')}</div></div></div>`}
  else $('hsl').innerHTML=none('Sleep');
  trend('hhrv','Overnight HRV',4,'ms',band(),hrvNote());trend('hrhr','Resting heart rate',3,'bpm',null,rhrNote());

  const a=mon(now()),z=add(a,7),L=lifts(a,z),C=cardio(a,z),T=target(),lv=level(),need=lv?4:2,cs=D.settings.cut_start,ph=phase(),G=goals();
  $('hwk').innerHTML=head('This week',`<span class="ac"><b>${L.length} of ${T}</b> sessions</span>`)+`<div class="days">${[0,1,2,3,4,5,6].map(i=>{const k=iso(add(a,i)),l=L.find(x=>x[0]===k),c=C.find(x=>x.d.slice(0,10)===k);return`<div class="${l?'l':c?'c':''} ${k===T0?'now':''}" title="${esc(l?l[2]:c?c.name:'')}"><i></i>${add(a,i).toLocaleDateString('en-US',{weekday:'short'})}</div>`}).join('')}</div>
  <div class="rows"><div class="sp"><span>Daily target</span><span><b>${th(G.kcal)} kcal</b>, ${G.p} g protein, ${G.f} g fat</span></div><div class="sp"><span>${ph==='cut'?'Phase':'Calories'}</span><span>${ph==='cut'?'Cutting':(ph==='surplus'?'Surplus':'Maintenance')+(cs?', cut starts '+fd(cs):'')}</span></div><div class="sp"><span>Next unlock</span><span>${lv===2?'Everything is unlocked':`<b>${Math.min(goodRun(),need)} of ${need} weeks</b> with 4 sessions`}</span></div></div>`;

  foodCard();
  if(w0){const h=D.last_hr?.id===w0.id?D.last_hr:null,top=(w0.ex||[]).map(x=>{const q=x.s.filter(v=>v[0]!=='w'&&v[1]&&v[2]);const b=q.reduce((m,v)=>v[1]>(m?.[1]||0)||v[1]===m?.[1]&&v[2]>m[2]?v:m,null);return b&&[x.t.replace(/ \(.*\)$/,''),b[1],b[2]]}).filter(Boolean).sort((a,b)=>b[1]-a[1]).slice(0,h?.avg?2:3),c=(a,b)=>`<div><b>${b}</b>${esc(a)}</div>`;
    $('hls').innerHTML=head('Last session',`<span class="ac">${done?'Today, '+clock(w0.start):fd(iso(new Date(w0.start)))}</span>`)+`<div class="fig m">${esc(w0.title)}</div><div class="st">${c('Time',w0.min+' min')}${h?.avg?c('Average heart rate',Math.round(h.avg)+' bpm'):''}${top.map(t=>c(t[0]+', top set',t[1]+' lb × '+t[2])).join('')}</div>`}
  else $('hls').innerHTML='<h2>Last session</h2><p class="mut">No workout logged yet.</p>';

  const S=gd('stats'),x=S?.stats,I=gd('intensity')?.intensity,O=gd('status')?.status,vo=D.daily.filter(x=>x[5]!=null).at(-1),row=(n,v,o,p)=>`<div class="ac"><div class="sp"><span>${n}</span><span><b>${v}</b> ${o}</span></div>${p==null?'':me(p)}</div>`,wk=I?.week_start===iso(a);
  $('hac').innerHTML=S?`<h2>Activity and fitness</h2>${row('Steps '+onDay(S.d,'today'),(x.total_steps??0).toLocaleString('en-CA'),x.daily_step_goal?'of '+x.daily_step_goal.toLocaleString('en-CA'):'',x.daily_step_goal?x.total_steps/x.daily_step_goal*100:null)}${wk?row('Intensity minutes, week',I.total_minutes,'of '+I.weekly_goal,I.total_minutes/I.weekly_goal*100):''}<div class="acl">${x.avg_stress_level>0?row('Stress, day average',x.avg_stress_level,'of 100'):''}${vo||O?.vo2_max?row('VO2 max',Math.round(O?.vo2_max||vo[5]),O?.training_status_feedback?esc(cap(low(O.training_status_feedback))):''):''}</div>`:none('Activity and fitness');

  $('cbox').hidden=!cardioOn();const st=step(),r=cardio(a,z,/run/).length,w=cardio(a,z,/swim/).length;
  $('cst').textContent=`Step ${st.step} of ${D.steps.length}. `+(st.note||'');
  $('todo').innerHTML=st.runs.map((x,i)=>`<li class="${i<r?'done':''}">Run: ${esc(x)}</li>`).join('')+st.swims.map((x,i)=>`<li class="${i<w?'done':''}">Swim: ${esc(x)}</li>`).join('');
}

function body(){
  const G=D.garmin||[],R=gd('readiness'),teal={color:'var(--body)',days:true},n7=D.daily.filter(x=>x[1]!=null).slice(-7),avg=(v,d=0)=>v.length?(v.reduce((a,b)=>a+ +b,0)/v.length).toFixed(d):'–';
  $('bh').textContent=R?`Readiness is ${R.readiness.score}, ${low(R.readiness.level)}`:'Recovery';
  $('bp').textContent=(R&&R.d!==iso(now())?'From '+fd(R.d)+'. ':'')+'Everything here comes from your Garmin watch and is as fresh as the last sync.';
  /* two weeks, or fewer while the record is still short */
  const span=k=>{const f=G.find(g=>g[k]);if(!f)return[];const n=Math.min(14,Math.max(7,gap(dt(f.d),now())+1));return Array.from({length:n},(_,i)=>{const d=iso(add(now(),i-n+1));return[d,G.find(g=>g.d===d)?.[k]]})},
    draw=(id,k,f,o)=>{const v=span(k);if(!v.length){$(id).innerHTML='<p class="mut">Nothing from Garmin yet. Sync now brings it in.</p>';return}bars($(id),v.map(([d,x])=>{const q=x&&f(x);return q?{k:d,...q,t:fd(d)+'\n'+q.t}:{k:d,v:0,t:fd(d)+'\nNo data'}}),{...teal,...o})};
  $('bslp').textContent=n7.length?`Last ${n7.length} nights: ${avg(n7.map(x=>x[1]),1)} hours and a score of ${avg(n7.filter(x=>x[2]!=null).map(x=>x[2]))} on average.`:'';
  stages($('bst'),span('sleep'));
  const month=i=>D.daily.filter(x=>x[i]!=null&&gap(dt(x[0]),now())<=45).map(x=>({k:x[0],v:+x[i],t:fd(x[0])+'\n'+x[i]+(i===4?' ms':' bpm')})),b=band();
  $('bvp').textContent=(b?`The band is your range, ${b.join('–')} ms. `:'')+hrvNote();lineChart($('bv'),month(4),{...teal,band:b,label:'Overnight HRV by night'});
  $('bqp').textContent=rhrNote();lineChart($('bq'),month(3),{...teal,label:'Resting heart rate by day'});
  draw('br','readiness',x=>({v:x.score,t:x.score+', '+low(x.level)}),{label:'Training readiness by day'});
  draw('bb','stats',x=>x.body_battery_highest?{v:x.body_battery_highest,lo:x.body_battery_lowest,t:x.body_battery_lowest+' to '+x.body_battery_highest}:null,{label:'Body Battery range by day'});
  const go=gd('stats')?.stats.daily_step_goal;$('bsp').textContent=go?`Garmin moves your goal with you. The latest is ${go.toLocaleString('en-CA')}.`:'';
  draw('bs','stats',x=>({v:x.total_steps||0,t:(x.total_steps||0).toLocaleString('en-CA')+' steps'+(x.daily_step_goal?'\nGoal '+x.daily_step_goal.toLocaleString('en-CA'):'')}),{wide:true,label:'Steps by day'});
  draw('bx','stats',x=>x.avg_stress_level>0?{v:x.avg_stress_level,t:'Average '+x.avg_stress_level+(x.max_stress_level?'\nHighest '+x.max_stress_level:'')}:null,{label:'Average stress by day'});
  const V=D.daily.filter(x=>x[5]!=null).map(x=>({k:x[0],v:+x[5],t:fd(x[0])+'\n'+x[5]})),O=gd('status')?.status;
  $('bop').textContent=O?.training_status_feedback?`Garmin calls your training status ${low(O.training_status_feedback)}.`:'';lineChart($('bo'),V,{color:'var(--body)',h:210,label:'VO2 max over time'});
}
function stages(box,N){
  const W=box.clientWidth;if(!W)return;if(!N.length){box.innerHTML='<p class="mut">Nothing from Garmin yet. Sync now brings it in.</p>';return}
  const H=230,l=34,b=26,t=12,tot=s=>STG.reduce((a,[,k])=>a+secs(s,k),0)/3600,T=ticks(Math.max(8,...N.map(x=>x[1]?tot(x[1]):0))),M=T.at(-1),y=v=>t+(H-t-b)*(1-v/M),bw=(W-l)/N.length,w=Math.min(36,bw-6);let lx=-99;
  let s=T.map(v=>`<line x1="${l}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="${v?'#d5dede':'#94a3a6'}"/><text x="${l-8}" y="${y(v)+4}" text-anchor="end">${v}</text>`).join('');
  N.forEach(([d,g],i)=>{const x=l+i*bw+(bw-w)/2;let c=0;if(g)for(const[,k,v]of STG){const h=secs(g,k)/3600;if(!h)continue;s+=`<rect x="${x}" y="${y(c+h)+1}" width="${w}" height="${Math.max(1,y(c)-y(c+h)-2)}" rx="2" fill="var(${v})"/>`;c+=h}
    if(x-lx>54&&x+w/2<W-18){s+=`<text x="${x+w/2}" y="${H-6}" text-anchor="middle">${fd(d)}</text>`;lx=x}s+=`<rect data-i="${i}" x="${l+i*bw}" y="${t}" width="${bw}" height="${H-t-b}" fill="transparent"/>`});
  box.innerHTML=`<svg height="${H}" role="img" aria-label="Hours in each sleep stage by night">${s}</svg>`;
  box.onpointermove=box.onpointerdown=e=>{const i=e.target.dataset?.i;if(i==null)return tip(box);const[d,g]=N[i];tip(box,l+(+i+.5)*bw,y(g?tot(g):0),fd(d)+'\n'+(g?STG.map(([n,k])=>n+' '+hm(secs(g,k))).join('\n'):'No data'))};box.onpointerleave=()=>tip(box)}
function progress(){
  const W=[];for(let i=25;i>=0;i--){const k=iso(add(mon(now()),-7*i)),n=(D.weeks.find(w=>w[0]===k)||[0,0])[1];W.push({k,v:n,t:`Week of ${fd(k)}\n${pl(n,'session')}`})}
  const a=W.slice(-14,-1).reduce((s,w)=>s+w.v,0)/13,b=W.slice(0,12).reduce((s,w)=>s+w.v,0)/12;
  $('ph').textContent=`${a.toFixed(1)} sessions a week`;$('pp').textContent=`Average of the last 13 weeks. The 12 weeks before that: ${b.toFixed(1)}. ${pl(D.count,'workout')} on record.`;
  const s0=add(mon(now()),-175),LD={},CD={};for(const x of D.days||D.week_sessions)(LD[x[0]]??=[]).push(x[2]||x[1]);for(const x of D.cardio)(CD[x.d.slice(0,10)]??=[]).push(x.type.replace(/_/g,' '));
  $('cal').innerHTML=Array.from({length:182},(_,i)=>{const d=add(s0,i),k=iso(d),l=LD[k],c=CD[k];return`<i class="${d>now()?'f':l?'l':c?'c':''}" title="${fd(k)}${l||c?': '+esc([...(l||[]),...(c||[])].join(', ')):''}"></i>`}).join('');
  $('lc').innerHTML=LO.map(k=>{const p=D.lifts[k]||[],v=p.slice(-14).map(x=>x[1]),lo=Math.min(...v),hi=Math.max(...v),pt=v.map((y,i)=>`${3+i*94/Math.max(1,v.length-1)},${28-(y-lo)/((hi-lo)||1)*24}`);return`<button data-l="${k}" aria-pressed="${k===lift}"><span>${LIFT[k]}</span><b>${v.at(-1)??'–'}</b><svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polyline points="${pt.join(' ')}" fill="none" stroke="#e8591f" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg></button>`}).join('');
  const bw=/^(1B|29)/.test(lift),pts=(D.lifts[lift]||[]).map(p=>({k:p[0],v:p[1],t:`${fd(p[0])}, ${dt(p[0]).getFullYear()}\n${p[2]?p[2]+' lb × '+p[3]+'\nabout '+p[1]+' lb max':pl(p[3],'rep')}`})),best=pts.reduce((m,p)=>p.v>=(m?.v||0)?p:m,null),e=pts.at(-1);
  $('lt').textContent=LIFT[lift];$('lp').textContent=e?(bw?`Best set per session, in reps. Last ${e.v}, best ${best.v}.`:`Estimated one-rep max in lb. Last ${e.v} on ${fd(e.k)}, best ${best.v} on ${fd(best.k)}.`):'';
  lineChart($('c2'),pts,{label:LIFT[lift]+' over time'});bars($('c1'),W,{ref:4,refn:'Target 4',label:'Lifting sessions per week, last 26 weeks'});
  $('ccard').hidden=!cardioOn();if(cardioOn()){const C=[];for(let i=25;i>=0;i--){const a=add(mon(now()),-7*i),c=cardio(a,add(a,7)),v=c.reduce((s,x)=>s+(+x.min||0),0);C.push({k:iso(a),v,t:`Week of ${fd(iso(a))}\n${v} min`})}$('cp').textContent='From Garmin.';bars($('c3'),C,{label:'Cardio minutes per week, last 26 weeks'})}
}
const MU=['chest','lats','upper_back','shoulders','biceps','triceps','quadriceps','hamstrings','glutes','calves','abdominals'],mn=m=>({upper_back:'Upper back',quadriceps:'Quads',abdominals:'Core'}[m]||m[0].toUpperCase()+m.slice(1));
function mavg(n){const a=add(mon(now()),-7*n),o={};for(const[w,m,s]of D.muscles)if(dt(w)>=a&&dt(w)<mon(now()))o[m]=(o[m]||0)+ +s;return MU.map(m=>({m,v:(o[m]||0)/n}))}
const hb=(n,v,M,k,bad,t)=>`<div class="b"><span>${n}</span><div class="t"><div class="f ${bad?'bad':''}" style="width:${v/M*100}%"></div><div class="k" style="left:${k/M*100}%"></div></div><span class="v">${t}</span></div>`;
function gaps(){
  const N=now(),last=id=>D.last_ex[id]?.d||null,ld=re=>D.cardio.filter(x=>re.test(x.type)).at(-1)?.d||null;
  const S=[['Deadlift',last('C6272009')],['Squat',[last('1E42FD5F'),last('D04AC939')].filter(Boolean).sort().at(-1)||null],['Overhead press',last('7B8D84E8')],['Barbell row',last('55E6546F')],['Bench press',last('79D0BB3A')],['Pull-ups',last('1B2B1E7C')],...(cardioOn()?[['Run',ld(/run/)],...(D.settings.swim_paused?[]:[['Swim',ld(/swim/)]])]:[])].map(([n,d])=>({n,v:d?gap(dt(d),N):null})).sort((a,b)=>(b.v??999)-(a.v??999));
  const late=S.filter(s=>s.v==null||s.v>14),M=Math.max(30,...S.map(s=>s.v||0));
  $('gh').textContent=late.length?(late[0].v==null?`${late[0].n}: never logged`:`${late[0].n}: ${late[0].v} days without it`):'Nothing is being neglected';
  $('since').innerHTML=S.map(s=>hb(s.n,s.v??M,M,14,!(s.v<=14),s.v??'–')).join('')+'<div class="key"><span><i style="background:var(--train)"></i>Neglected</span><span><i style="background:#94a3a6"></i>Current</span></div>';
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
const V={home,calendar,body,food:foodTab,progress(){progress();gaps()},plan,history},OLD={today:'home',gaps:'progress'};
function draw(){if(!D)return;$('wait').hidden=true;const g=location.hash.slice(1),h=OLD[g]||g,v=V[h]?h:'home';for(const k in V)$(k).hidden=k!==v;for(const a of document.querySelectorAll('nav a'))a.hash==='#'+v?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current');V[v]();if(v==='progress')tform()}

/* Food. FatSecret is read live through an edge function and kept in memory only: its terms do not allow storing the diary. */
let F=null,fAt=0,fBusy=false,fErr='';
const th=n=>Math.round(n).toLocaleString('en-CA');
const phase=()=>{const c=D.settings.cut_start;return c&&now()>=dt(c)?'cut':unlocked()?'surplus':'base'};
const GOALS={base:{kcal:2300,p:165,c:270,f:62},surplus:{kcal:2550,p:165,c:332,f:62},cut:{kcal:2000,p:175,c:190,f:60}},goals=()=>(D.settings.food_targets||GOALS)[phase()];
const FSAY={keys:'FatSecret did not accept the keys. Check FATSECRET_KEY and FATSECRET_SECRET in Supabase.',expired:'That FatSecret approval expired. Press Connect FatSecret again.',reconnect:'FatSecret no longer accepts this connection. Connect it again.',fatsecret:'FatSecret did not answer. Try again in a minute.',range:'Enter both weights in kg, between 50 and 120.',database:'The connection could not be saved. Try again.',forbidden:'This account cannot read the food diary.'};
async function fat(body){const{data,error}=await sb.functions.invoke('fatsecret',{method:'POST',body});if(!error)return data;let b={};try{b=await error.context.json()}catch{}const e=new Error(FSAY[b.error]||'FatSecret did not load. Check your connection and try again.');e.code=b.error;throw e}
const redraw=()=>{if(!$('home').hidden)home();else if(!$('food').hidden)foodTab()};
async function food(force){
  const day=iso(now());if(!sb||fBusy||!force&&F?.day===day&&now()-fAt<3e5)return;fBusy=true;
  try{F={...await fat({day}),day};fErr=''}catch(e){fErr=e.message;if(e.code==='reconnect')F={state:'connect',day};else if(F?.day!==day)F=null}
  fAt=+now();fBusy=false;redraw()}
setInterval(()=>{if(D&&!document.hidden)food()},6e4);
const eaten=()=>F.today.reduce((a,x)=>({kcal:a.kcal+x.kcal,p:a.p+x.p,c:a.c+x.c,f:a.f+x.f}),{kcal:0,p:0,c:0,f:0});
/* Days that look fully logged: before today, and at least 1,000 kcal. */
const logged=n=>F.days.filter(x=>x.d<F.day&&x.kcal>=1000&&gap(dt(x.d),dt(F.day))<=n),mean=(v,k)=>v.reduce((a,x)=>a+x[k],0)/v.length;
/* A line on the next session after a day well under target. */
function fuel(){if(F?.state!=='ok')return'';const y=logged(1)[0],G=goals();return y&&y.kcal<G.kcal*.8?`You ate ${th(y.kcal)} kcal yesterday, ${th(G.kcal-y.kcal)} under target. Keep the planned loads and stop 3 reps short.`:''}
/* Maintenance = average intake minus what the weight trend stored or burned, at 7,700 kcal per kg. */
function energy(){
  const v=logged(28),w=F.weights.filter(x=>gap(dt(x.d),dt(F.day))<=28);if(v.length<14||w.length<3||gap(dt(w[0].d),dt(w.at(-1).d))<14)return{need:Math.max(0,14-v.length),w};
  const X=w.map(x=>gap(dt(w[0].d),dt(x.d))),mx=X.reduce((a,b)=>a+b,0)/X.length,my=mean(w,'kg'),s=X.reduce((a,x,i)=>a+(x-mx)*(w[i].kg-my),0)/X.reduce((a,x)=>a+(x-mx)**2,0),kept=mean(v,'kcal')-s*7700;
  /* aim per week, as a share of bodyweight: hold, slow gain, moderate loss */
  const aim={base:0,surplus:.0025,cut:-.006}[phase()]*my;return{rate:s*7,keep:kept,eat:Math.round((kept+aim*1100)/50)*50}}
function advice(){
  const G=goals(),v=logged(7),o=[],kg=F.weights.at(-1)?.kg||D.settings.bodyweight_lb/2.2046226,min=Math.round(kg*1.6/5)*5,f=fuel(),E=energy();
  if(f)o.push(['Low fuel for the next session',f]);
  if(v.length<3)o.push(['Log 3 full days first',`${v.length} of the last 7 days ${v.length===1?'has':'have'} at least 1,000 kcal. Shorter days are treated as not fully logged.`]);
  else{const k=mean(v,'kcal'),p=mean(v,'p'),d=k-G.kcal;
    o.push(p<min?[`Protein is low: ${Math.round(p)} g`,`Below about ${min} g a day, muscle gain is likely held back. Your target is ${G.p} g.`]:[`Protein is ${p>=G.p*.95?'on target':'enough to grow'}: ${Math.round(p)} g`,p>=G.p*.95?`Your target is ${G.p} g.`:`Past the ${min} g that matters most. ${G.p} g is the safer upper end.`]);
    o.push(Math.abs(d)<=G.kcal*.1?[`Calories are on target: ${th(k)}`,'Follow the plan as written.']:d<0?[`${th(-d)} kcal under target`,phase()==='cut'?'That is a steeper cut than planned. Expect strength to slip if it lasts.':'Hold your sets where they are. If a lift stalls, eat more before you change the plan.']:[`${th(d)} kcal over target`,phase()==='cut'?'The cut will stall at this level.':'More than muscle gain needs. The rest is stored as fat.'])}
  if(E.eat)o.push([Math.abs(E.eat-G.kcal)<=100?`${th(G.kcal)} kcal still fits`:`Your data points to ${th(E.eat)} kcal`,`Your weight is moving ${E.rate>=0?'+':'−'}${Math.abs(E.rate).toFixed(2)} kg a week, which puts maintenance near ${th(Math.round(E.keep/50)*50)}.`]);
  else o.push(['Your real maintenance is not known yet',`It needs 14 full days of food${E.need?', '+E.need+' to go,':''} and at least 3 weigh-ins over 2 weeks. You have ${pl(E.w.length,'weigh-in')}.`]);
  return o}
const mrow=(n,v,g,u)=>`<div><div class="sp"><span>${n}</span><b>${th(v)} of ${th(g)}${u}</b></div>${me(v/g*100)}</div>`;
function foodCard(){
  const c=$('hfd');c.hidden=!sb||F?.state!=='ok';if(c.hidden)return;const e=eaten(),G=goals(),left=G.kcal-e.kcal;
  c.innerHTML=head('Food today','<span class="ac"><a href="#food">Details</a></span>')+`<div class="un"><span class="fig">${th(Math.abs(left))}</span><small>kcal ${left>=0?'left':'over'}</small></div><div class="mac">${mrow('Calories',e.kcal,G.kcal,'')}${mrow('Protein',e.p,G.p,' g')}${mrow('Fat',e.f,G.f,' g')}</div>`}
function foodTab(){
  const ok=F?.state==='ok',s=!sb?'site':F?F.state:fErr?'error':'wait',T={site:['Food is on your site','FatSecret connects to the training site only, not to this copy in Claude.'],error:['Food did not load',fErr],wait:['Loading your food diary',''],setup:['FatSecret needs its keys','Add FATSECRET_KEY and FATSECRET_SECRET to the Edge Function secrets in Supabase, then reload.'],connect:['Connect your food diary','You approve it once on FatSecret. This site then shows what you log in the app.']}[s];
  $('fok').hidden=!ok;$('fset').hidden=ok;
  if(!ok){$('fh').textContent='Food';$('fp').textContent='';$('fsh').textContent=T[0];$('fsp').textContent=s==='connect'&&fErr?fErr:T[1];$('fcon').hidden=s!=='connect';return}
  const G=goals(),e=eaten(),left=G.kcal-e.kcal,D30=Array.from({length:30},(_,i)=>{const d=iso(add(dt(F.day),i-29));return{d,x:d===F.day?(F.today.length?e:null):F.days.find(x=>x.d===d)}}),v=logged(7);
  $('fh').textContent=left>=0?`${th(left)} kcal left today`:`${th(-left)} kcal over today`;
  $('fp').textContent=`${{base:'Maintenance',surplus:'Surplus',cut:'Cut'}[phase()]} target: ${th(G.kcal)} kcal, ${G.p} g protein.${fErr?' '+fErr:''}`;
  $('ftd').innerHTML=`<h2>Today</h2><div class="un"><span class="fig xl">${th(e.kcal)}</span><small>of ${th(G.kcal)} kcal</small></div><div class="acc">${mrow('Protein',e.p,G.p,' g')}${mrow('Carbs',e.c,G.c,' g')}${mrow('Fat',e.f,G.f,' g')}</div>`;
  const M=[...new Set(F.today.map(x=>x.m))];
  $('fml').innerHTML='<h2>Logged today</h2>'+(M.map(m=>{const L=F.today.filter(x=>x.m===m);return`<div class="meal"><div class="sp"><b>${esc(m)}</b><b>${th(L.reduce((a,x)=>a+x.kcal,0))} kcal</b></div><ul>${L.map(x=>`<li class="sp"><span>${esc(x.n)}</span><span>${th(x.kcal)}, ${Math.round(x.p)} g protein</span></li>`).join('')}</ul></div>`}).join('')||'<p class="mut">Nothing yet. What you log in the FatSecret app shows up here within 5 minutes.</p>');
  $('ffd').innerHTML=advice().map(([a,b])=>`<li><b>${a}</b>${b}</li>`).join('');
  const ch=(id,k,u,g)=>bars($(id),D30.map(({d,x})=>({k:d,v:x?Math.round(x[k]):0,t:fd(d)+'\n'+(x?th(x[k])+u:'Nothing logged')})),{color:'var(--body)',days:true,wide:true,ref:g,refn:'Target '+th(g),label:(k==='p'?'Protein':'Calories')+' by day, last 30 days'});
  $('fkp').textContent=v.length?`Average ${th(mean(v,'kcal'))} over ${pl(v.length,'full day')} in the last week.`:'No full day logged in the last week.';$('frp').textContent=v.length?`Average ${Math.round(mean(v,'p'))} g over the same days.`:'';
  ch('fk','kcal',' kcal',G.kcal);ch('fr','p',' g',G.p);
  const W=F.weights,l=W.at(-1);$('fwp').textContent=(l?`Last ${l.kg.toFixed(1)} kg on ${fd(l.d)}. `:'')+(F.goal?`Your FatSecret goal is ${F.goal.toFixed(1)} kg.`:'');
  lineChart($('fw'),W.map(x=>({k:x.d,v:+x.kg.toFixed(1),t:fd(x.d)+'\n'+x.kg.toFixed(1)+' kg'})),{color:'var(--body)',h:210,days:true,label:'Weight by day'});
  if(!$('wg').value&&document.activeElement!==$('wg'))$('wg').value=D.settings.goal_weight_kg||F.goal||'';
}
$('fcon').onclick=async()=>{const b=$('fcon');b.disabled=true;try{location.href=(await fat({action:'start'})).url}catch(e){$('fsp').textContent=e.message;b.disabled=false}};
$('wf').onsubmit=async e=>{e.preventDefault();const n=i=>parseFloat($(i).value.replace(',','.')),k=n('wk'),g=n('wg'),m=$('wm');
  if(!(k>=50&&k<=120&&g>=50&&g<=120)){m.textContent=FSAY.range;return}
  m.textContent='Saving';try{const r=await fat({action:'weight',kg:k,goal:g,day:iso(now())});$('wk').value='';await food(true);m.textContent=`Saved. FatSecret now has ${r.kg.toFixed(1)} kg and a goal of ${r.goal.toFixed(1)} kg.`}catch(x){m.textContent='Not saved. '+x.message}};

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
$('cg').onclick=e=>{const b=e.target.closest('[data-d]');if(b){pick=b.dataset.d;agenda();$('cag').scrollIntoView({block:'nearest',behavior:'smooth'})}};$('cag').onclick=e=>{if(e.target.closest('#cback')){pick=null;agenda()}};$('cprev').onclick=()=>turn(-1);$('cnext').onclick=()=>turn(1);
addEventListener('hashchange',()=>{draw();scrollTo(0,0)});
let rt,rw=0;const ro=new ResizeObserver(()=>{if(innerWidth===rw)return;rw=innerWidth;clearTimeout(rt);rt=setTimeout(()=>{if(!D)return;if(!$('progress').hidden)progress();else if(!$('body').hidden)body();else if(!$('food').hidden)foodTab();else if(!$('home').hidden)home()},120)});ro.observe(document.body);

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
/* FatSecret sends the browser back here with a one-time code. It leaves the address bar at once. */
let back=null;{const q=new URLSearchParams(location.search);if(q.get('oauth_token')){back={action:'finish',token:q.get('oauth_token'),verifier:q.get('oauth_verifier')};window.history.replaceState(null,'',location.pathname+'#food')}}
async function portal(){
  await new Promise((ok,no)=>{const s=document.createElement('script');s.src='supabase.js';s.onload=ok;s.onerror=()=>no(new Error('the sign-in library did not load'));document.head.append(s)});
  sb=window.supabase.createClient(URL_,KEY);
  const gate=on=>{$('login').hidden=!on;$('app').hidden=on};
  const enter=async()=>{gate(false);$('out').hidden=false;$('syncb').hidden=false;$('syncb').disabled=false;fromCache();
    if(back){const b=back;back=null;fBusy=true;let m='';try{await fat(b)}catch(e){m=e.message}fBusy=false;if(m)show(m)}
    try{await load();stamp()}catch(e){$('statt').textContent='Not connected';show('Supabase '+why(e)+'.');return}
    const again=e=>{const k=e?.new?.key;clearTimeout(timer);timer=setTimeout(()=>load().then(()=>{const n=D.settings.sync_note;if(waiting){if(D.settings.synced_at!==waiting.at||k==='sync_note')settle(n);return}stamp();show(n)}).catch(e=>show('The update did not load: '+why(e)+'.')),1200)};
    if(chan)sb.removeChannel(chan);chan=sb.channel('training');for(const table of['workouts','activities','daily_metrics','test_results','plan_sessions','settings','bills'])chan.on('postgres_changes',{event:'*',schema:'public',table},again);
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
