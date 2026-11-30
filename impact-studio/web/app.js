// Portfolio Impact Studio. Runs as a Forge Custom UI resource (jira:globalPage, layout: native)
// and as a standalone preview. In Jira the page is an iframe; standalone it gets a page margin and a theme toggle.
if (window.self === window.top) document.documentElement.classList.add('standalone');
// Inside Jira, load the ADS design tokens and follow the user's Jira theme. The bridge is imported only
// in the iframe, so the standalone preview (served as plain files) never tries to resolve the package;
// the Vite build bundles it. Without this call every --ds-* token falls back to its hex.
else import('@forge/bridge').then(({ view }) => view.theme.enable()).catch(err => console.error('Theme not enabled', err));
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const N=15;                      // month index 0 = Apr 2027 … 14 = Jun 2028
const TODAY=1+14/31;             // 15 May 2027
const H={month:{from:2,to:3,label:'June 2027'},quarter:{from:2,to:5,label:'Jun – Aug 2027'},half:{from:2,to:8,label:'Jun – Nov 2027'}};
// The horizon chosen in step 1 applies to every step: detection, scoring, the timeline band and the trade-offs.
const hz=()=>H[state.horizon];

/* ============================== DATA: Acme Insurance (fictional sample portfolio) ==============================
   Every name, number and date below is invented for the public demo. Replace this block with your own portfolio:
   the engine only needs the shapes (see README, "Bring your own data"). */
const PROGRAMS=[
  {id:'CP',name:'Core platform renewal',p:'t1'},
  {id:'DA',name:'Data and analytics',p:'t1'},
  {id:'DC',name:'Digital claims',p:'t2'},
  {id:'BP',name:'Broker and customer portals',p:'t2'},
  {id:'SS',name:'Shared services automation',p:'t3'},
  {id:'SR',name:'Solvency and financial reporting',p:'t4'},
  {id:'PS',name:'Privacy and security',p:'t4'},
];
// cap: person-days per month left after run and maintain.
const TEAMS=[
  {id:'WEB',name:'Digital channels',cap:64,biz:'IT'},
  {id:'DSN',name:'Experience design',cap:32,biz:'IT'},
  {id:'CYB',name:'Security engineering',cap:32,biz:'IT'},
  {id:'API',name:'Integration platform',cap:44,biz:'IT'},
  {id:'POL',name:'Core policy systems',cap:80,biz:'IT'},
  {id:'ANA',name:'Data and analytics',cap:44,biz:'IT'},
  {id:'CLM',name:'Claims operations',cap:64,biz:'Business'},
  {id:'CMP',name:'Risk and compliance',cap:34,biz:'Business'},
];
// Months: 0 = Apr 2027 … 14 = Jun 2028. start/end = baseline, fcEnd = current forecast end.
// demand.rate = person-days per month; deps.needBy = month the dependent project needs the blocker delivered.
const PROJECTS=[
  {id:'CP11',name:'Policy API gateway',prog:'CP',start:0,end:3,fcEnd:4.2,status:'At risk',
    ms:[{n:'Gateway live for claims',base:3,fc:4.2,board:false}],
    demand:[{team:'API',rate:24},{team:'CYB',rate:5},{team:'POL',rate:10}]},
  {id:'CP12',name:'Core policy migration',prog:'CP',start:0,end:5,fcEnd:6.2,status:'At risk',
    ms:[{n:'Wave 1 cut-over',base:4.2,fc:5.2,board:true}],
    demand:[{team:'POL',rate:44},{team:'API',rate:6},{team:'ANA',rate:4}]},
  {id:'CP13',name:'Identity and access refresh',prog:'CP',start:1,end:6,fcEnd:6,
    ms:[{n:'Single sign-on for brokers',base:5,board:false}],
    demand:[{team:'CYB',rate:8},{team:'API',rate:4}]},
  {id:'DA21',name:'Data platform foundation',prog:'DA',start:0,end:5,fcEnd:6.2,
    ms:[{n:'Lakehouse in production',base:5,fc:6.2,board:false}],
    demand:[{team:'ANA',rate:16},{team:'API',rate:4}]},
  {id:'DA22',name:'Pricing analytics',prog:'DA',start:2,end:8,fcEnd:8,
    ms:[{n:'First pricing model live',base:6.5,board:false}],
    demand:[{team:'ANA',rate:8},{team:'CMP',rate:5}]},
  {id:'DC31',name:'Online claims notification',prog:'DC',start:1,end:9,fcEnd:9,
    deps:[{on:'CP11',needBy:3.2}],
    ms:[{n:'Pilot in one region',base:4.5,board:false},{n:'National launch',base:8,board:true}],
    demand:[{team:'WEB',rate:24},{team:'DSN',rate:10},{team:'CYB',rate:6},{team:'CLM',rate:10}]},
  {id:'DC32',name:'Claims status tracker',prog:'DC',start:2,end:7,fcEnd:7,
    deps:[{on:'CP11',needBy:3.6}],
    ms:[{n:'Beta for 500 customers',base:4,board:false},{n:'General availability',base:6.5,board:false}],
    demand:[{team:'WEB',rate:16},{team:'DSN',rate:8},{team:'CYB',rate:6}]},
  {id:'BP41',name:'Broker quote and bind portal',prog:'BP',start:1,end:8,fcEnd:8,
    deps:[{on:'CP11',needBy:4.4}],
    ms:[{n:'Quote and bind live',base:6,board:true}],
    demand:[{team:'WEB',rate:14},{team:'DSN',rate:7},{team:'API',rate:5}]},
  {id:'BP42',name:'Customer self-service app',prog:'BP',start:2,end:10,fcEnd:10,
    ms:[{n:'App store release',base:8,board:false}],
    demand:[{team:'WEB',rate:12},{team:'DSN',rate:6}]},
  {id:'BP43',name:'Renewal notices redesign',prog:'BP',start:2,end:6,fcEnd:6,
    ms:[{n:'New notices live',base:5.5,board:false}],
    demand:[{team:'WEB',rate:10},{team:'DSN',rate:5}]},
  {id:'SS51',name:'Claims triage automation',prog:'SS',start:1,end:7,fcEnd:7,
    deps:[{on:'CP11',needBy:3.4}],
    ms:[{n:'Auto-triage for motor claims',base:6,board:false}],
    demand:[{team:'CLM',rate:28},{team:'API',rate:6},{team:'ANA',rate:3}]},
  {id:'SS52',name:'Finance close automation',prog:'SS',start:2,end:8,fcEnd:8,
    deps:[{on:'CP12',needBy:5.3}],
    ms:[{n:'Month-end close in five days',base:7,board:false}],
    demand:[{team:'POL',rate:14},{team:'CLM',rate:18}]},
  {id:'SR61',name:'Solvency reporting upgrade',prog:'SR',start:0,end:6,fcEnd:6,
    ms:[{n:'Regulator submission',base:5,board:true}],
    demand:[{team:'CMP',rate:16},{team:'ANA',rate:4},{team:'CYB',rate:6}]},
  {id:'SR62',name:'Insurance contracts data feeds',prog:'SR',start:1,end:9,fcEnd:9,
    deps:[{on:'CP12',needBy:5.5}],
    ms:[{n:'Parallel run starts',base:7,board:false}],
    demand:[{team:'POL',rate:12},{team:'ANA',rate:5},{team:'CMP',rate:7}]},
  {id:'PS71',name:'Customer data inventory',prog:'PS',start:0,end:5,fcEnd:6,
    ms:[{n:'Inventory complete',base:5,fc:6,board:false}],
    demand:[{team:'ANA',rate:6},{team:'CMP',rate:5},{team:'CYB',rate:3}]},
  {id:'PS72',name:'Retention and deletion rules',prog:'PS',start:2,end:9,fcEnd:9,
    deps:[{on:'CP12',needBy:5.8},{on:'PS71',needBy:5.2}],
    ms:[{n:'Deletion engine live',base:8,board:true}],
    demand:[{team:'POL',rate:10},{team:'ANA',rate:5},{team:'CYB',rate:3}]},
];
const P=Object.fromEntries(PROJECTS.map(p=>[p.id,p]));
const progOf=id=>PROGRAMS.find(g=>g.id===P[id].prog);
/* Optional: map a demo code to a Jira work item on your own site. Empty keys render codes as plain text.
   Example: const JIRA={site:'https://your-site.atlassian.net',keys:{CP11:'PORT-12'}}; */
const JIRA={site:'',keys:{}};
// A code as a link to its work item. Standalone it is a normal link in a new tab; in the Jira iframe the click
// handler near the end of this file opens it with router.open. `cls` and `attrs` are kept on the plain-text fallback.
const jira=(code,cls='',attrs='')=>{const k=JIRA.keys[code];
  return k?`<a class="jira ${cls}" href="${JIRA.site}/browse/${k}" target="_blank" rel="noopener" data-jira="${k}"${attrs}>${code}</a>`:cls||attrs?`<span class="${cls}"${attrs}>${code}</span>`:code};
// Links every mapped code in a sentence. Skips derived names such as CP11-R1.
const jiraText=t=>t.replace(/\b(?:CP|DA|DC|BP|SS|SR|PS)\d\d\b(?![-\w])/g,c=>jira(c));
const capAdd=(s,team,months,pd)=>{s.capAdd[team]=s.capAdd[team]||{};months.forEach(m=>s.capAdd[team][m]=(s.capAdd[team][m]||0)+pd)};

/* ============================== OPTIONS ============================== */
// feedback: [stakeholder role, 'agree' | 'concern', what they say]. Roles only, no personal names.
const OPTIONS=[
  {id:'A1',issue:'A',kind:'resequence',label:'Release the claims endpoints of CP11 first',
    desc:'Ship the three claims APIs of CP11 in July as a first drop. DC31, DC32 and SS51 start on them; the rest of the gateway follows.',
    cost:0,owner:'Head of Integration',cross:true,
    apply:s=>{s.deliver['DC31<CP11']=3.1;s.deliver['DC32<CP11']=3.5;s.deliver['SS51<CP11']=3.3},
    decision:'Split CP11 into a claims drop in July and the full gateway later',
    writes:['Jira · CP11 split into CP11-R1 (claims endpoints) and CP11-R2','Jira Plans · DC31, DC32 and SS51 now depend on CP11-R1','Jira Plans · CP11-R2 keeps its forecast end'],
    feedback:[['Head of Integration','agree','Doable if we freeze the claims API contract this week.'],['Product owner Claims','agree','This keeps the regional pilot on track.'],['Head of Security','concern','The first drop still needs a penetration test before go-live.']]},
  {id:'A2',issue:'A',kind:'reallocate',label:'Add two integration contractors to CP11',
    desc:'Bring in two contractors for three months to pull the CP11 forecast back to mid-July.',
    cost:90000,owner:'CIO',cross:false,
    apply:s=>{s.fcEnd.CP11=3.4;capAdd(s,'API',[2,3,4],30)},
    decision:'Fund two integration contractors for CP11 from June to August',
    writes:['Jira · CP11 forecast end moved to 13 Jul 2027','Talent · two contractor positions opened for Integration platform','Focus · €90k added to the CP11 funding'],
    feedback:[['CIO','agree','Worth it: four projects wait on this gateway.'],['CFO','concern','Comes from contingency, which is already half used.'],['Head of Integration','agree','Onboarding takes two weeks, so start now.']]},
  {id:'A3',issue:'A',kind:'postpone',label:'Start SS51 one month later',
    desc:'Claims triage automation starts a month later, closer to when the gateway is forecast to be live.',
    cost:0,owner:'Head of Claims',cross:false,
    apply:s=>{s.shift.SS51=1},
    decision:'Postpone SS51 by one month',
    writes:['Jira · SS51 start and due dates moved by one month','Jira Plans · SS51 milestone "Auto-triage for motor claims" moved','Focus · SS51 status update posted'],
    feedback:[['Head of Claims','concern','Manual triage through the summer storm season.'],['Portfolio office','agree','Removes one blocked start for little effort.'],['Head of Integration','agree','One less team waiting on us.']]},
  {id:'B1',issue:'B',kind:'postpone',label:'Move CP13 to after the regulator submission',
    desc:'Pause the identity refresh until SR61 is submitted, freeing security engineers for the reporting deadline.',
    cost:0,owner:'Head of Security',cross:false,
    apply:s=>{s.shift.CP13=4},
    decision:'Postpone CP13 by four months',
    writes:['Jira · CP13 dates moved by four months','Jira Plans · Security engineering demand recalculated','Focus · CP13 status set to paused'],
    feedback:[['Head of Security','agree','Sensible, the regulator date cannot move.'],['Product owner Brokers','concern','Broker single sign-on slips to next year.'],['CIO','agree','Fine as long as CP13 restarts in September.']]},
  {id:'B2',issue:'B',kind:'reallocate',label:'Use the shared secure-coding pipeline for claims work',
    desc:'DC31 and DC32 use the automated security checks instead of manual reviews, so they need no security engineers this quarter.',
    cost:0,owner:'Portfolio office',cross:true,
    apply:s=>{s.remove['DC31|CYB']=true;s.remove['DC32|CYB']=true},
    decision:'Move DC31 and DC32 security reviews to the automated pipeline',
    writes:['Jira · security review tasks on DC31 and DC32 closed as replaced','Jira Plans · Security engineering demand removed from DC31 and DC32','Confluence · secure-coding pipeline added to the claims playbook'],
    feedback:[['Head of Security','concern','Automated checks miss design flaws; keep one manual review before launch.'],['Product owner Claims','agree','Faster for us too.'],['Portfolio office','agree','Frees capacity without spend.']]},
  {id:'B3',issue:'B',kind:'reallocate',label:'Hire a security contractor for three months',
    desc:'One contractor covers the peak from June to August.',
    cost:60000,owner:'CIO',cross:false,
    apply:s=>{capAdd(s,'CYB',[2,3,4],20)},
    decision:'Fund one security contractor from June to August',
    writes:['Talent · contractor position opened for Security engineering','Jira Plans · Security engineering capacity raised for three months','Focus · €60k added to the Privacy and security program'],
    feedback:[['CIO','agree','Quickest fix.'],['CFO','concern','Spend from contingency again.'],['Head of Security','agree','We have a vetted supplier ready.']]},
  {id:'C1',issue:'C',kind:'postpone',label:'Start PS72 two months later',
    desc:'The deletion rules wait for wave 1 of the policy migration instead of building on the old system.',
    cost:0,owner:'Chief Risk Officer',cross:false,
    apply:s=>{s.shift.PS72=2},
    decision:'Postpone PS72 by two months',
    writes:['Jira · PS72 dates moved by two months','Jira Plans · PS72 milestone "Deletion engine live" moved','Focus · PS72 status update posted'],
    feedback:[['Chief Risk Officer','concern','The deletion engine is a board commitment; tell the board now.'],['Head of Core Systems','agree','Building on the old system would be thrown away anyway.'],['Data protection officer','concern','We keep manual deletions for two more months.']]},
  {id:'C2',issue:'C',kind:'reallocate',label:'Add a migration squad to CP12',
    desc:'A partner squad of four joins the policy migration to bring wave 1 back to plan.',
    cost:120000,owner:'CIO',cross:false,
    apply:s=>{s.fcEnd.CP12=5.2;capAdd(s,'POL',[2,3,4],16)},
    decision:'Fund a partner migration squad for CP12',
    writes:['Jira · CP12 forecast end moved to 6 Sep 2027','Talent · partner squad added to Core policy systems','Focus · €120k added to the Core platform renewal program'],
    feedback:[['CIO','agree','Wave 1 unblocks three other projects.'],['CFO','concern','Above €100k, so this goes to the executive committee.'],['Head of Core Systems','agree','The partner knows our policy system.']]},
  {id:'D1',issue:'D',kind:'resequence',label:'Do the renewal notices after the claims pilot',
    desc:'BP43 starts in September, after the DC31 pilot, so the digital team works on one launch at a time.',
    cost:0,owner:'Head of Digital',cross:false,
    apply:s=>{s.shift.BP43=3},
    decision:'Move BP43 to start in September 2027',
    writes:['Jira · BP43 dates moved by three months','Jira Plans · Digital channels demand recalculated','Focus · BP43 status update posted'],
    feedback:[['Head of Digital','agree','One launch at a time is what the team asked for.'],['Head of Customer Service','concern','Old renewal notices cause most of our calls.'],['Portfolio office','agree','No cost and no board milestone moves.']]},
  {id:'D2',issue:'D',kind:'postpone',label:'Stretch the self-service app over three more months',
    desc:'BP42 keeps its start but runs with a smaller team until May 2028.',
    cost:0,owner:'Product owner Self-service',cross:false,
    apply:s=>{s.extend.BP42=3},
    decision:'Extend BP42 by three months at a lower burn rate',
    writes:['Jira · BP42 due date moved by three months','Jira Plans · BP42 demand spread over a longer period','Focus · BP42 status update posted'],
    feedback:[['Product owner Self-service','concern','The app release moves into 2028.'],['Head of Digital','agree','Frees two developers for claims.'],['Portfolio office','agree','Low risk.']]},
  {id:'E1',issue:'E',kind:'postpone',label:'Start pricing analytics three months later',
    desc:'DA22 waits for the data platform, so the data team finishes DA21 and PS71 first.',
    cost:0,owner:'Head of Data',cross:false,
    apply:s=>{s.shift.DA22=3},
    decision:'Postpone DA22 by three months',
    writes:['Jira · DA22 dates moved by three months','Jira Plans · Data and analytics demand recalculated','Focus · DA22 status update posted'],
    feedback:[['Head of Data','agree','Building pricing models before the platform is live is wasted work.'],['Chief Actuary','concern','The new pricing model was planned for the autumn rate review.'],['Portfolio office','agree','Clears the data team overload.']]},
  {id:'E2',issue:'E',kind:'reallocate',label:'Lend two analysts from Claims operations to the data team',
    desc:'Two claims analysts join the data team for four months to finish the customer data inventory.',
    cost:0,owner:'Head of Claims',cross:true,
    apply:s=>{capAdd(s,'ANA',[2,3,4,5],20);capAdd(s,'CLM',[2,3,4,5],-20)},
    decision:'Second two claims analysts to the data team from June to September',
    writes:['Talent · two analysts temporarily assigned to Data and analytics','Jira Plans · capacity moved from Claims operations to Data and analytics','Focus · PS71 status update posted'],
    feedback:[['Head of Claims','concern','Claims operations is busy with the summer storm season.'],['Head of Data','agree','They know the claims data better than anyone.'],['Data protection officer','agree','Speeds up the inventory.']]},
];
const OPT=Object.fromEntries(OPTIONS.map(o=>[o.id,o]));
const KIND={postpone:{ic:'i-pause',t:'Postpone',loz:'moved'},resequence:{ic:'i-reorder',t:'Resequence',loz:'inprogress'},reallocate:{ic:'i-swap',t:'Reallocate',loz:'success'}};

/* ============================== MODEL ============================== */
function scenarioFrom(choices){
  const s={shift:{},fcEnd:{},deliver:{},extend:{},remove:{},capAdd:{},cost:0};
  for(const k in choices){const o=choices[k]&&OPT[choices[k]]; if(o){o.apply(s); s.cost+=o.cost}}
  return s;
}
function compute(choices){
  const s=scenarioFrom(choices), out={}, links=[];
  for(const p of PROJECTS){
    const sh=s.shift[p.id]||0, fc=s.fcEnd[p.id]??p.fcEnd, slip=fc-p.fcEnd;
    const ext=s.extend[p.id]||0, k=(fc-p.start+ext)/(fc-p.start);
    const st=x=>p.start+(x-p.start)*k;
    let delay=0,gate=Infinity;
    for(const d of p.deps||[]){
      const b=out[d.on], deliver=s.deliver[p.id+'<'+d.on]??b.end, need=st(d.needBy)+sh, gap=deliver-need;
      links.push({from:d.on,to:p.id,deliver,need,gap});
      if(gap>0.02){delay=Math.max(delay,gap);gate=Math.min(gate,need)}
    }
    const place=x=>{let y=st(x)+sh; if(y>=gate-1e-6) y+=delay; return y};
    const ms=p.ms.map(m=>({...m,fc:place(m.fc!=null?m.fc+slip:m.base)}));
    const demand=[];
    for(const it of p.demand){
      if(s.remove[p.id+'|'+it.team]) continue;
      const from0=it.from??p.start, to0=it.to??fc;
      let rate=it.rate; if(it.to==null&&slip) rate=it.rate*(p.fcEnd-from0)/(fc-from0);
      let f=st(from0)+sh, t=st(to0)+sh; rate=rate/k;
      if(f>=gate-1e-6){f+=delay;t+=delay} else if(t>gate){const nt=t+delay; rate*=(t-f)/(nt-f); t=nt}
      demand.push({pid:p.id,team:it.team,rate,from:f,to:t,label:it.label});
    }
    out[p.id]={id:p.id,start:p.start+sh,end:st(fc)+sh+delay,ms,demand,delay,shift:sh};
  }
  const load={},cap={};
  for(const t of TEAMS){load[t.id]=Array(N).fill(0);cap[t.id]=Array.from({length:N},(_,i)=>t.cap+((s.capAdd[t.id]||{})[i]||0))}
  for(const id in out) for(const d of out[id].demand) for(let m=0;m<N;m++){const ov=Math.max(0,Math.min(d.to,m+1)-Math.max(d.from,m)); if(ov>0) load[d.team][m]+=d.rate*ov}
  return {s,out,links,load,cap};
}
function drivers(res,team,m){
  const r={}; for(const id in res.out) for(const d of res.out[id].demand){ if(d.team!==team) continue; const ov=Math.max(0,Math.min(d.to,m+1)-Math.max(d.from,m)); if(ov>0) r[id]=(r[id]||0)+d.rate*ov }
  return Object.entries(r).sort((a,b)=>b[1]-a[1]);
}
function kpis(res,h=hz()){
  let overloads=0,overPd=0,peak={v:0,team:'',m:0};
  for(const t of TEAMS) for(let m=h.from;m<h.to;m++){const v=res.load[t.id][m]/res.cap[t.id][m]; if(v>1.005){overloads++;overPd+=res.load[t.id][m]-res.cap[t.id][m]} if(v>peak.v) peak={v,team:t.id,m}}
  let msMissed=0,boardMissed=0,slipDays=0;
  for(const id in res.out) for(const m of res.out[id].ms){const d=m.fc-m.base; if(d>0.04){msMissed++; if(m.board) boardMissed++; slipDays+=d*30.4}}
  const conflicts=res.links.filter(l=>l.gap>0.02).length, cost=res.s.cost;
  const score=overloads*6+overPd/8+msMissed*4+boardMissed*10+conflicts*5+slipDays/12+cost/20000;
  return {overloads,overPd,peak,msMissed,boardMissed,slipDays,conflicts,cost,score};
}

/* ============================== ISSUES ============================== */
const inH=(months,h)=>months.some(m=>m>=h.from&&m<h.to);
function resEval(res,team,h){
  const over=[]; let excess=0,peak=0,pm=0;
  for(let m=h.from;m<h.to;m++){const v=res.load[team][m]/res.cap[team][m]; if(v>1.005){over.push(m); excess+=res.load[team][m]-res.cap[team][m]} if(v>peak){peak=v;pm=m}}
  const sev=excess>0?Math.min(100,25+excess*0.7+(peak-1)*110):0;
  const name=TEAMS.find(t=>t.id===team).name;
  const calc=excess>0?[`<b>${name} load</b>: base 25`,`+ 0.7 × ${f1(excess)} person-days short = ${f1(excess*0.7)}`,`+ 110 × ${pct(peak-1)} over capacity in ${mL(pm)} = ${f1((peak-1)*110)}`,`= ${f1(sev)}${sev>=100?' (capped at 100)':''}`]:[`<b>${name} load</b>: within capacity, 0`];
  return {sev,over,excess,peak,pm,months:over,calc};
}
function depEval(res,blocker,refs){
  const ls=res.links.filter(l=>l.from===blocker&&l.gap>0.02); let sev=ls.length*12; const missed=[], months=ls.map(l=>Math.floor(l.need));
  const calc=[`<b>${blocker} dependency</b>: ${plural(ls.length,'blocked start')} × 12 = ${ls.length*12}`];
  for(const [pid,i] of refs){const m=res.out[pid].ms[i], d=m.fc-m.base; if(d>0.04){missed.push({pid,m,d}); const pts=(m.board?18:8)+d*30.4/6; sev+=pts; months.push(Math.floor(m.base-0.001));
    calc.push(`+ ${pid} ${m.board?'board milestone 18':'milestone 8'} + ${Math.round(d*30.4)} days late ÷ 6 = ${f1(pts)}`)}}
  calc.push(`= ${f1(Math.min(100,sev))}${sev>100?' (capped at 100)':''}`);
  return {sev:Math.min(100,sev),links:ls,missed,months,calc};
}
// One decimal for the score breakdown; the card shows the rounded total.
function f1(v){return (Math.round(v*10)/10).toFixed(1)}
// Board-relevant only when the issue puts a board milestone due in the period at risk: a dependency issue makes
// it late, or a resource issue overloads a team in a month before it and that project drives at least 20% of the load.
const boardDep=(e,h)=>e.missed.some(x=>x.m.board&&x.m.base<h.to);
const boardRes=(res,team,e,h)=>e.over.some(m=>drivers(res,team,m).some(([id,v])=>v>=0.2*res.load[team][m]&&P[id].ms.some(x=>x.board&&x.base>m&&x.base<h.to)));
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const ISSUES=[
  {id:'A',type:'dependency',title:'Policy API gateway (CP11) blocks three starts',short:'Gateway blocks starts',projects:['CP11','DC31','DC32','SS51'],teams:['API'],
    eval(res,h){const e=depEval(res,'CP11',[['DC31',1],['DC32',1],['SS51',0]]); const tm=res.out.CP11.ms[0], bm=e.missed.filter(x=>x.m.board).length;
      return {...e,board:boardDep(e,h),sev:Math.round(e.sev),facts:[`CP11 forecast ${dS(tm.fc)}, ${Math.round((tm.fc-tm.base)*30.4)} days late`,`${plural(e.links.length,'project')} cannot start on time`,plural(bm,'board milestone')+' at risk']}}},
  {id:'B',type:'resource',title:'Security engineering over capacity',short:'Security overload',projects:['DC31','DC32','SR61','CP13'],teams:['CYB'],
    eval(res,h){const e=resEval(res,'CYB',h); return {...e,board:boardRes(res,'CYB',e,h),sev:Math.round(e.sev),title:e.peak>1?`Security engineering at ${pct(e.peak)} in ${mL(e.pm)}`:null,facts:resFacts(res,'CYB',e)}}},
  {id:'C',type:'dependency',title:'Core policy migration (CP12) late and Core systems overloaded',short:'Migration late',projects:['CP12','SS52','SR62','PS72'],teams:['POL'],
    eval(res,h){const e=depEval(res,'CP12',[['SS52',0],['PS72',0]]); const r=resEval(res,'POL',h); const tm=res.out.CP12.ms[0];
      return {...e,board:boardDep(e,h)||boardRes(res,'POL',r,h),sev:Math.round(Math.min(100,e.sev+r.sev*0.5)),calc:[...e.calc,...r.calc.map(x=>'+ half of '+x),`Combined, capped at 100`],months:[...e.months,...r.months],facts:[`Wave 1 cut-over forecast ${dS(tm.fc)}${tm.board?' (board milestone)':''}`,`${plural(e.links.length,'dependent start')} blocked`,r.excess>0?`Core policy systems ${Math.round(r.excess)} person-days short`:'Core policy systems within capacity']}}},
  {id:'D',type:'resource',title:'Digital channels over capacity',short:'Digital overload',projects:['DC31','DC32','BP41','BP42','BP43'],teams:['WEB','DSN'],
    eval(res,h){const e=resEval(res,'WEB',h); return {...e,board:boardRes(res,'WEB',e,h),sev:Math.round(e.sev),title:e.peak>1?`Digital channels at ${pct(e.peak)} in ${mL(e.pm)}`:null,facts:resFacts(res,'WEB',e)}}},
  {id:'E',type:'resource',title:'Data and analytics over capacity',short:'Data overload',projects:['DA21','DA22','PS71','PS72'],teams:['ANA'],
    eval(res,h){const e=resEval(res,'ANA',h); const d=depEval(res,'PS71',[['PS72',0]]);
      return {...e,board:boardRes(res,'ANA',e,h)||boardDep(d,h),sev:Math.round(Math.min(100,e.sev+d.sev*0.4)),calc:[...e.calc,...d.calc.map(x=>'+ 0.4 × '+x),`Combined, capped at 100`],months:[...e.months,...d.months],title:e.peak>1?`Data and analytics at ${pct(e.peak)} in ${mL(e.pm)}`:null,facts:[...resFacts(res,'ANA',e).slice(0,2),d.links.length?`PS71 late for ${plural(d.links.length,'dependent start')}`:'PS71 on time for PS72']}}},
];
function resFacts(res,team,e){
  if(!e.excess) return ['Within capacity in this period'];
  const dr=drivers(res,team,e.pm).slice(0,3).map(([id,v])=>`${id} ${Math.round(v)}`).join(', ');
  return [`${plural(e.over.length,'month')} over capacity, ${Math.round(e.excess)} person-days short`,`Demand in ${mL(e.pm)}: ${dr} person-days`,`Capacity ${Math.round(res.cap[team][e.pm])} person-days after run and maintain`];
}
// Hover text for the info icon next to a card's score.
const calcTip=e=>`<b>How ${e.sev} is calculated</b><br>${e.calc.join('<br>')}<br><b>Score ${e.sev}</b>, capped at 100. Critical from 75, High from 50.`;
const sevClass=v=>v>=75?'crit':v>=50?'high':'med';
const sevLabel=v=>v>=75?'Critical':v>=50?'High':v>0?'Medium':'Clear';
const sevLoz=v=>v>=75?'loz bold removed':v>=50?'loz removed':'loz moved';

/* ============================== HELPERS ============================== */
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const ic=(id,cls='i')=>`<svg class="${cls}"><use href="#${id}"/></svg>`;
const mI=i=>({m:(3+i)%12,y:2027+Math.floor((3+i)/12)});
const mL=i=>MONTHS[mI(i).m]; const mLY=i=>`${MONTHS[mI(i).m]} ${mI(i).y}`;
function dS(x,yr=true){const mi=Math.floor(x+1e-9);const {m,y}=mI(mi);const dim=new Date(y,m+1,0).getDate();const d=Math.round((x-mi)*dim);
  if(d<1){const p=mI(mi-1);return `${new Date(p.y,p.m+1,0).getDate()} ${MONTHS[p.m]}${yr?' '+p.y:''}`} return `${Math.min(d,dim)} ${MONTHS[m]}${yr?' '+y:''}`}
const pct=v=>Math.round(v*100)+'%';
const eur=v=>v?`€${Math.round(v/1000)}k`:'€0';
const ease=t=>1-Math.pow(1-t,3);
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const heatClass=v=>v<=0.001?'h0':v<0.9?'h1':v<=1.005?'h2':v<=1.15?'h3':'h4';
function countTo(el,to,fmt=v=>Math.round(v),dur=600){
  const from=parseFloat(el.dataset.v||0); el.dataset.v=to; const t0=performance.now();
  const step=now=>{const t=Math.min(1,(now-t0)/dur); el.textContent=fmt(from+(to-from)*ease(t)); if(t<1) requestAnimationFrame(step)}; requestAnimationFrame(step);
}
const FLAGIC={success:'i-check',info:'i-info',warning:'i-warn',discovery:'i-ai'};
function flag(title,desc='',type='success'){
  const f=document.createElement('div'); f.className='flag';
  f.innerHTML=`<span class="ic ${type}">${ic(FLAGIC[type])}</span><div><div class="t">${title}</div>${desc?`<div class="d">${desc}</div>`:''}</div>`;
  const box=$('#flags'); box.appendChild(f); while(box.children.length>3) box.firstChild.remove();
  setTimeout(()=>{f.classList.add('out');setTimeout(()=>f.remove(),250)},3600);
}
const AVC=Object.entries({blue:'#1868db',purple:'#964ac0',teal:'#2898bd',orange:'#e06c00',green:'#22a06b',red:'#c9372c',magenta:'#ae4787',gray:'#6b6e76'})
  .map(([h,f])=>`var(--ds-background-accent-${h}-bolder,${f})`);
const avColor=n=>AVC[[...n].reduce((a,c)=>a+c.charCodeAt(0),0)%AVC.length];
const ini=n=>n.startsWith('Program owner')?'PO':n.startsWith('Portfolio')?'PMO':n.replace('Head of','H').replace('office','').split(/[\s-]+/).filter(Boolean).map(w=>w[0]).join('').slice(0,3).toUpperCase();

/* ============================== STATE ============================== */
const NONE={A:null,B:null,C:null,D:null,E:null};
let state={step:1,horizon:'quarter',issue:'A',choices:{...NONE},feedback:{},approved:false,applied:false};
let CUR=compute(NONE), SCN=compute(state.choices), shown=null;

/* ============================== TRACKER ============================== */
const STEPS=[
  {t:'Report key issues',a:'PMO'},
  {t:'Simulate options',a:'PMO, Project or Program Manager'},
  {t:'Discuss with stakeholders',a:'PMO, Business and IT'},
  {t:'Agree on next steps',a:'PMO, Business and IT, Sponsor'},
];
function renderTracker(){
  $('#tracker').innerHTML=STEPS.map((s,i)=>`<li class="${state.step===i+1?'on':''} ${state.step>i+1?'done':''}" data-go="${i+1}"><span class="fill"></span><span class="dot"></span><div class="lbl">${i+1}. ${s.t}</div><div class="who">${s.a}</div></li>`).join('');
}
function go(n){
  n=Math.max(1,Math.min(4,n)); state.step=n; renderTracker();
  $$('.view').forEach(v=>v.classList.toggle('on',v.id==='v'+n));
  if(n===1) renderDetect(); if(n===2) renderSim(true); if(n===3) renderAlign(); if(n===4) renderDecide();
  window.scrollTo({top:0,behavior:'smooth'});
}
document.addEventListener('click',e=>{const g=e.target.closest('[data-go]'); if(g){e.preventDefault(); go(+g.dataset.go)}});
document.addEventListener('keydown',e=>{if(e.target.tagName==='INPUT')return; if(e.key==='ArrowRight') go(state.step+1); if(e.key==='ArrowLeft') go(state.step-1)});

/* ============================== STEP 1 ============================== */
function evalIssues(res,h){return ISSUES.map(i=>({i,e:i.eval(res,h)})).filter(x=>x.e.sev>0&&inH(x.e.months,h)).sort((a,b)=>b.e.sev-a.e.sev)}
function renderDetect(){
  const h=H[state.horizon]; $('#hzLabel').textContent=h.label;
  const list=evalIssues(CUR,h);
  $('#issueCount').textContent=list.length;
  $('#issueList').innerHTML=list.length?list.map(({i,e},k)=>`
    <div class="issue ${sevClass(e.sev)} ${state.issue===i.id?'sel':''}" data-issue="${i.id}" style="animation-delay:${k*50}ms">
      <div class="rank">${k+1}</div>
      <div><div class="ttl">${e.title||i.title}</div>
        <div class="facts">${e.facts.join(' · ')}</div>
        <div class="meta">${i.type==='dependency'?`<span class="loz removed">${ic('i-chain','i s')}Dependency</span>`:`<span class="loz moved">${ic('i-gauge','i s')}Resource</span>`}
          ${i.projects.map(p=>jira(p,`prog ${progOf(p).p}`,` data-tip="<b>${p} ${P[p].name}</b><br>${progOf(p).id} ${progOf(p).name}"`)).join('')}
          ${e.board?`<span class="loz moved">${ic('i-diamond','i s')}Board-relevant</span>`:''}</div></div>
      <div class="sev"><span class="${sevLoz(e.sev)}">${sevLabel(e.sev)}</span><div class="num"><button type="button" class="calc" aria-label="How this score is calculated" data-tip="${calcTip(e)}">${ic('i-info')}</button>${e.sev}</div><div class="meter"><i style="background:${e.sev>=50?'var(--danger)':'var(--warning)'}" data-w="${e.sev}"></i></div>
        <button class="btn small" data-sim="${i.id}">Simulate</button></div>
    </div>`).join(''):`<div class="empty">No key issues in ${h.label}. Try a longer period.</div>`;
  requestAnimationFrame(()=>$$('#issueList .meter i').forEach(b=>b.style.width=b.dataset.w+'%'));
  renderKpis('#kpiDetect',kpis(CUR,h),null);
  renderHeat('#heatDetect',CUR,null,h);
  rovoBrief(list,h);
}
$('#issueList').addEventListener('click',e=>{
  const s=e.target.closest('[data-sim]'); if(s){state.issue=s.dataset.sim;go(2);return}
  const c=e.target.closest('[data-issue]'); if(c){state.issue=c.dataset.issue;$$('.issue').forEach(x=>x.classList.toggle('sel',x===c))}
});
$('#horizonSeg').addEventListener('click',e=>{const b=e.target.closest('button'); if(!b)return; state.horizon=b.dataset.h; $$('#horizonSeg button').forEach(x=>x.classList.toggle('on',x===b)); renderDetect()});

const typeTimers={};
function typewrite(el,html,speed=10){
  clearInterval(typeTimers[el.id]); el.innerHTML=''; let i=0;
  typeTimers[el.id]=setInterval(()=>{ i+=3; if(html.lastIndexOf('<',i)>html.lastIndexOf('>',i)){const j=html.indexOf('>',i); if(j>0)i=j+1}
    el.innerHTML=html.slice(0,i)+'<span class="caret"></span>'; if(i>=html.length){clearInterval(typeTimers[el.id]);el.innerHTML=html}},speed);
}
function rovoBrief(list,h){
  if(!list.length){typewrite($('#rovoTxt'),`Nothing needs attention in ${h.label}. All teams are within capacity and no dependency is forecast to block a start.`);return}
  const top=list[0], bm=list.filter(x=>x.e.board).length, fundingGate=list.some(x=>x.e.board&&x.i.projects.includes('DC31')), k=kpis(CUR,h);
  const txt=`For <b>${h.label}</b> I found <b>${plural(list.length,'key issue')}</b> across ${new Set(list.flatMap(x=>x.i.projects.map(p=>P[p].prog))).size} programs. `+
    `The most critical is <b>${top.e.title||top.i.title}</b>: ${top.e.facts[0].replace(/<\/?b>/g,'')}. `+
    `${plural(k.overloads,'team-month')} ${k.overloads===1?'is':'are'} over capacity (${Math.round(k.overPd)} person-days short) and ${k.conflicts} ${k.conflicts===1?'dependency is':'dependencies are'} forecast to block a start. `+
    (bm?`${bm} ${bm===1?'issue puts':'issues put'} a board-relevant milestone at risk${fundingGate?', including the funding gate for Digital claims':''}.`:'No issue puts a board-relevant milestone at risk in this period.');
  typewrite($('#rovoTxt'),txt);
}

/* ============================== KPIs + HEAT ============================== */
function renderKpis(sel,k,base){
  const items=[
    ['Overloaded team-months',k.overloads,base?.overloads,v=>Math.round(v),''],
    ['Person-days short',k.overPd,base?.overPd,v=>Math.round(v),''],
    ['Dependency conflicts',k.conflicts,base?.conflicts,v=>Math.round(v),''],
    ['Milestones off baseline',k.msMissed,base?.msMissed,v=>Math.round(v),`<small>${k.boardMissed} board-relevant</small>`],
    ['Milestone slip',k.slipDays,base?.slipDays,v=>Math.round(v),'<small>days</small>'],
    ['Extra cost',k.cost,base?.cost,v=>eur(v),''],
  ];
  const el=$(sel);
  if(!el.children.length) el.innerHTML=items.map((it,i)=>`<div class="kpi"><div class="l">${it[0]}</div><div class="v"><span data-k="${i}"></span><span class="suf"></span></div><div class="delta"></div></div>`).join('');
  items.forEach((it,i)=>{
    const card=el.children[i], [l,v,b,fmt,suf]=it, isCost=i===5;
    countTo(card.querySelector('[data-k]'),v,fmt); card.querySelector('.suf').innerHTML=suf;
    card.className='kpi '+(isCost?(v>0?'warn':''):(v>0?(i<3?'bad':'warn'):'ok'));
    const d=card.querySelector('.delta');
    if(b==null){d.innerHTML='<span class="subtlest">current forecast</span>';return}
    const diff=v-b; if(Math.abs(diff)<0.5){d.innerHTML='<span class="subtlest">no change</span>';return}
    d.innerHTML=`<span class="${diff<0?'down':'up'}">${diff<0?'▼':'▲'} ${isCost?eur(Math.abs(diff)):Math.round(Math.abs(diff))}</span><span class="subtlest">against current</span>`;
  });
}
function renderHeat(sel,res,base,h){
  const months=[2,3,4,5,6,7,8,9], el=$(sel);
  if(!el.querySelector('table')){
    el.innerHTML=`<table class="heat"><thead><tr><th></th>${months.map(m=>`<th data-m="${m}">${mL(m)}<br><span style="font-weight:400">${mI(m).y}</span></th>`).join('')}</tr></thead><tbody>${TEAMS.map(t=>`<tr><td class="tn">${t.name}${t.biz==='Business'?' <span class="subtlest">(Business)</span>':''}</td>${months.map(m=>`<td><div class="cell" data-t="${t.id}" data-m="${m}"></div></td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  $$('th[data-m]',el).forEach(th=>th.classList.toggle('hz',+th.dataset.m>=h.from&&+th.dataset.m<h.to));
  $$('.cell',el).forEach(c=>{
    const t=c.dataset.t,m=+c.dataset.m,v=res.load[t][m]/res.cap[t][m], team=TEAMS.find(x=>x.id===t);
    const prev=c.dataset.v; c.dataset.v=v.toFixed(3);
    c.className='cell '+heatClass(v);
    let dl=''; if(base){const b=base.load[t][m]/base.cap[t][m], d=Math.round((v-b)*100); if(Math.abs(d)>=1) dl=`<span class="dl">${d<0?'▼':'▲'}</span>`}
    c.innerHTML=(v>0.001?Math.round(v*100)+'%':'–')+dl;
    if(prev&&Math.abs(prev-v)>0.005){void c.offsetWidth;c.classList.add('flash')}
    const dr=drivers(res,t,m).slice(0,4).map(([id,x])=>`${id} ${P[id].name}: <b>${Math.round(x)}</b>`).join('<br>');
    c.dataset.tip=`<b>${team.name}, ${mLY(m)}</b><br>${Math.round(res.load[t][m])} of ${Math.round(res.cap[t][m])} person-days (${pct(v)})${res.cap[t][m]>team.cap?' <span style="color:var(--success-text)">incl. added capacity</span>':''}<br><span style="color:var(--text-subtle)">${dr||'No demand'}</span>`;
  });
}

/* ============================== STEP 2 ============================== */
function issueStatus(id){
  const h=hz(), iss=ISSUES.find(i=>i.id===id), c=iss.eval(CUR,h).sev, s=iss.eval(SCN,h).sev;
  if(c<12) return {k:'ok',t:'Not in period',loz:'loz'};
  if(s<12) return {k:'ok',t:'Resolved',loz:'loz success'}; if(s<c*0.8) return {k:'mit',t:'Mitigated',loz:'loz inprogress'}; return {k:'open',t:'Open',loz:c>=50?'loz removed':'loz moved'};
}
function renderSim(fromBaseline){
  SCN=compute(state.choices);
  $('#issueTabs').innerHTML=ISSUES.map(i=>{const st=issueStatus(i.id);return `<button class="tab ${state.issue===i.id?'on':''}" data-it="${i.id}">${i.id}. ${i.short}<span class="${st.loz}">${st.t}</span></button>`}).join('');
  const iss=ISSUES.find(i=>i.id===state.issue), opts=[{id:null,label:'Do nothing',desc:'Keep the current forecast and accept the impact.'},...OPTIONS.filter(o=>o.issue===iss.id)];
  const base=kpis(compute({...state.choices,[iss.id]:null}));
  const rows=opts.map(o=>{const r=compute({...state.choices,[iss.id]:o.id});return {o,k:kpis(r),sev:iss.eval(r,hz()).sev}});
  const best=rows.reduce((a,b)=>b.k.score<a.k.score?b:a);
  const chip=(v,b,lbl)=>{const d=v-b; if(Math.abs(d)<0.5) return ''; return `<span class="loz ${d<0?'success':'removed'}">${d<0?'−':'+'}${Math.round(Math.abs(d))} ${lbl}</span>`};
  $('#optList').innerHTML=rows.map(({o,k,sev})=>{const sel=state.choices[iss.id]===o.id, kd=KIND[o.kind];
    return `<div class="opt ${sel?'sel':''}" data-opt="${o.id??''}" role="radio" aria-checked="${sel}">
      <div class="top"><span class="radio"></span><div style="flex:1"><div class="ttl">${jiraText(o.label)}</div><div class="desc">${jiraText(o.desc)}</div></div>${best.o===o&&o.id?`<span class="loz new reco">${ic('i-ai','i s')}Best trade-off</span>`:''}</div>
      <div class="eff">${kd?`<span class="loz ${kd.loz}">${ic(kd.ic,'i s')}${kd.t}</span>`:''}${chip(k.overloads,base.overloads,'overloads')}${chip(k.conflicts,base.conflicts,'conflicts')}${chip(k.msMissed,base.msMissed,'milestones')}${chip(k.slipDays,base.slipDays,'slip days')}${o.cost?`<span class="loz moved">${eur(o.cost)}</span>`:''}${o.id&&sev<12?`<span class="loz success">${ic('i-check','i s')}Resolves issue</span>`:''}</div>
    </div>`}).join('');
  $('#cmpTable').innerHTML=`<thead><tr><th>Option for issue ${iss.id}</th><th>Overloads</th><th>Conflicts</th><th>Milestones</th><th>Slip days</th><th>Cost</th></tr></thead><tbody>${rows.map(({o,k})=>`<tr class="${state.choices[iss.id]===o.id?'sel':''}" data-opt="${o.id??''}"><td>${o.id?o.id+' ':''}${o.label.length>36?o.label.slice(0,34)+'…':o.label}</td><td>${k.overloads}</td><td>${k.conflicts}</td><td>${k.msMissed}</td><td>${Math.round(k.slipDays)}</td><td>${eur(k.cost)}</td></tr>`).join('')}</tbody>`;
  const chosen=Object.values(state.choices).filter(Boolean);
  $('#scnName').textContent=chosen.length?`Scenario: ${chosen.join(' + ')}`:'Current forecast';
  $('#scnName').className='loz '+(chosen.length?'inprogress':'');
  renderKpis('#kpiSim',kpis(SCN),kpis(CUR));
  renderHeat('#heatSim',SCN,CUR,hz()); $('#simPeriod').textContent='impact '+hz().label;
  animate(SCN,fromBaseline);
}
$('#issueTabs').addEventListener('click',e=>{const t=e.target.closest('[data-it]'); if(t){state.issue=t.dataset.it; renderSim(false)}});
function pick(e){const o=e.target.closest('[data-opt]'); if(!o) return; const id=o.dataset.opt||null; if(state.choices[state.issue]===id) return;
  state.choices[state.issue]=id; state.approved=false; state.applied=false; renderSim(false);
  if(id){const st=issueStatus(state.issue); flag(`Issue ${state.issue}: ${st.t.toLowerCase()}`,`${OPT[id].label}. The scenario is updated; the baseline is unchanged.`,st.k==='ok'?'success':'info')}}
$('#optList').addEventListener('click',pick); $('#cmpTable').addEventListener('click',pick);
$('#bestBtn').addEventListener('click',()=>{
  for(let pass=0;pass<2;pass++) for(const iss of ISSUES){let best=null,bs=Infinity; for(const id of [null,...OPTIONS.filter(o=>o.issue===iss.id).map(o=>o.id)]){const s=kpis(compute({...state.choices,[iss.id]:id})).score; if(s<bs-0.01){bs=s;best=id}} state.choices[iss.id]=best}
  state.approved=false; state.applied=false; renderSim(false);
  flag('Best option applied to every issue',`Scenario: ${Object.values(state.choices).filter(Boolean).join(' + ')}`,'discovery');
});

/* ---------- timeline ---------- */
let animRaf=null;
function snap(res){const o={}; for(const id in res.out){const x=res.out[id]; o[id]={start:x.start,end:x.end,ms:x.ms.map(m=>m.fc)}} return {o,links:res.links.map(l=>({...l}))}}
function snapFromBaseline(){const o={}; for(const p of PROJECTS) o[p.id]={start:p.start,end:p.end,ms:p.ms.map(m=>m.base)}; return {o,links:CUR.links.map(l=>({...l,deliver:P[l.from].end,gap:P[l.from].end-l.need}))}}
function lerpSnap(a,b,t){const o={}; for(const id in b.o){const A=a.o[id],B=b.o[id]; o[id]={start:A.start+(B.start-A.start)*t,end:A.end+(B.end-A.end)*t,ms:B.ms.map((v,i)=>A.ms[i]+(v-A.ms[i])*t)}}
  return {o,links:b.links.map((l,i)=>{const A=a.links[i];return {...l,deliver:A.deliver+(l.deliver-A.deliver)*t,need:A.need+(l.need-A.need)*t,gap:A.gap+(l.gap-A.gap)*t}})}}
function animate(res,fromBaseline){
  const target=snap(res), from=fromBaseline?snapFromBaseline():(shown||target); cancelAnimationFrame(animRaf);
  const t0=performance.now(), dur=fromBaseline?900:600;
  const step=now=>{const t=Math.min(1,(now-t0)/dur); shown=lerpSnap(from,target,ease(t)); drawGantt(shown); if(t<1) animRaf=requestAnimationFrame(step)};
  animRaf=requestAnimationFrame(step);
}
function drawGantt(v){
  const svg=$('#gantt'), W=svg.parentElement.clientWidth||900, LW=250, M0=0, M1=13, RH=32, GH=28, TOP=36;
  const X=m=>LW+(m-M0)/(M1-M0)*(W-LW-12);
  const C={text:css('--text'),sub:css('--text-subtle'),subtlest:css('--text-subtlest'),border:css('--border'),bold:css('--border-bold'),grid:css('--grid'),danger:css('--danger'),dangerT:css('--danger-text'),warn:css('--warning'),warnT:css('--warning-text'),brand:css('--brand'),sunken:css('--surface-sunken'),surface:css('--surface-raised'),sel:css('--selected-bg')};
  const iss=ISSUES.find(i=>i.id===state.issue), rel=new Set(iss.projects);
  const rows=[]; let y=TOP;
  for(const g of PROGRAMS){rows.push({g,y}); y+=GH; for(const p of PROJECTS.filter(p=>p.prog===g.id)){rows.push({p,y}); y+=RH}}
  const HT=y+4; svg.setAttribute('height',HT); svg.setAttribute('viewBox',`0 0 ${W} ${HT}`);
  const yOf={}; rows.forEach(r=>{if(r.p) yOf[r.p.id]=r.y+RH/2});
  let s=`<defs><pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="${C.surface}"/><line x1="0" y1="0" x2="0" y2="4" stroke="${C.danger}" stroke-width="2"/></pattern>
    <marker id="arR" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${C.danger}"/></marker>
    <marker id="arN" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="${C.bold}"/></marker></defs>`;
  s+=`<rect x="0" y="0" width="${W}" height="${TOP}" fill="${C.sunken}"/><line x1="0" x2="${W}" y1="${TOP}" y2="${TOP}" stroke="${C.border}"/>`;
  const h=hz(); s+=`<rect x="${X(h.from)}" y="${TOP}" width="${X(h.to)-X(h.from)}" height="${HT-TOP}" fill="${C.sel}" opacity=".55"/>`;
  s+=`<text x="12" y="22" font-size="12" font-weight="653" fill="${C.sub}">Program and project</text><line x1="${LW}" x2="${LW}" y1="0" y2="${HT}" stroke="${C.border}"/>`;
  for(let m=M0;m<M1;m++){const inP=m>=h.from&&m<h.to; s+=`<line x1="${X(m)}" x2="${X(m)}" y1="${m?0:TOP}" y2="${HT}" stroke="${C.grid}"/><text x="${(X(m)+X(m+1))/2}" y="16" text-anchor="middle" font-size="12" fill="${inP?C.text:C.subtlest}" font-weight="${inP?653:400}">${mL(m)}</text>${mI(m).m===0||m===0?`<text x="${(X(m)+X(m+1))/2}" y="30" text-anchor="middle" font-size="11" fill="${C.subtlest}">${mI(m).y}</text>`:''}`}
  for(const r of rows){
    if(r.g){s+=`<rect x="0" y="${r.y}" width="${W}" height="${GH}" fill="${C.sunken}"/><text x="12" y="${r.y+18}" font-size="12" font-weight="653" fill="${css('--'+r.g.p+'-text')}">${r.g.id}</text><text x="70" y="${r.y+18}" font-size="12" fill="${C.sub}">${r.g.name}</text>`;continue}
    const p=r.p, d=v.o[p.id], yc=r.y+RH/2, op=rel.has(p.id)?1:.35, col=css('--'+progOf(p.id).p);
    s+=`<g opacity="${op}"><line x1="0" x2="${W}" y1="${r.y+RH}" y2="${r.y+RH}" stroke="${C.grid}"/>`;
    const nm=p.name.length>(p.status?14:24)?p.name.slice(0,p.status?13:23)+'…':p.name;
    s+=`<text x="24" y="${yc+4}" font-size="14" fill="${C.text}">${JIRA.keys[p.id]?`<a class="jira" href="${JIRA.site}/browse/${JIRA.keys[p.id]}" target="_blank" rel="noopener" data-jira="${JIRA.keys[p.id]}"><tspan font-weight="653" fill="${css('--link')}">${p.id}</tspan></a>`:`<tspan font-weight="653">${p.id}</tspan>`}<tspan fill="${C.sub}"> ${nm}</tspan></text>`;
    if(p.status){const w=p.status.length*6.6+12; s+=`<rect x="${LW-12-w}" y="${yc-10}" width="${w}" height="20" rx="3" fill="${p.status==='Paused'?css('--warning-bg'):css('--danger-bg')}"/><text x="${LW-12-w/2}" y="${yc+4}" font-size="12" font-weight="653" text-anchor="middle" fill="${p.status==='Paused'?C.warnT:C.dangerT}">${p.status}</text>`}
    s+=`<rect x="${X(p.start)}" y="${yc-10}" width="${Math.max(2,X(p.end)-X(p.start))}" height="20" rx="4" fill="none" stroke="${C.bold}" stroke-dasharray="3 3"/>`;
    const bx=X(d.start), bw=Math.max(3,X(d.end)-bx), be=X(p.end);
    s+=`<rect x="${bx}" y="${yc-6}" width="${bw}" height="12" rx="3" fill="${col}" data-tip="<b>${p.id} ${p.name}</b><br>Baseline ${dS(p.start)} – ${dS(p.end)}<br>Scenario ${dS(d.start)} – ${dS(d.end)}${d.end-p.end>0.04?`<br><span style='color:var(--danger-text)'>${Math.round((d.end-p.end)*30.4)} days later than baseline</span>`:''}"/>`;
    if(d.end>p.end+0.04){const sx=Math.max(be,bx); s+=`<rect x="${sx}" y="${yc-6}" width="${Math.max(0,X(d.end)-sx)}" height="12" rx="2" fill="url(#hatch)" stroke="${C.danger}" stroke-width="1"/>`}
    p.ms.forEach((m,i)=>{const fx=X(d.ms[i]), bxm=X(m.base), late=d.ms[i]-m.base>0.04, fill=late?C.danger:(m.board?C.warn:C.text);
      if(late) s+=`<line x1="${bxm}" x2="${fx}" y1="${yc}" y2="${yc}" stroke="${C.danger}" stroke-width="1.5" stroke-dasharray="2 2"/><path d="M${bxm} ${yc-6}l6 6-6 6-6-6z" fill="${C.surface}" stroke="${m.board?C.warn:C.bold}" stroke-width="1.5"/>`;
      s+=`<path d="M${fx} ${yc-7}l7 7-7 7-7-7z" fill="${fill}" stroke="${m.board?C.warn:C.surface}" stroke-width="${m.board?2:1.5}" data-tip="<b>${m.n}</b>${m.board?" <span style='color:var(--warning-text)'>· board-relevant</span>":''}<br>Baseline ${dS(m.base)}<br>Scenario ${dS(d.ms[i])}${late?` <span style='color:var(--danger-text)'>(${Math.round((d.ms[i]-m.base)*30.4)} days late)</span>`:" <span style='color:var(--success-text)'>(on time)</span>"}"/>`;
    });
    s+=`</g>`;
  }
  for(const l of v.links){
    const y1=yOf[l.from], y2=yOf[l.to], x1=X(l.deliver), x2=X(l.need), bad=l.gap>0.02, focus=rel.has(l.from)&&rel.has(l.to);
    const mx=Math.max(x1,x2)+20, path=`M${x1} ${y1} C ${mx} ${y1}, ${x2-28} ${y2}, ${x2} ${y2}`;
    s+=`<path d="${path}" fill="none" stroke="${bad?C.danger:C.bold}" stroke-width="${bad&&focus?2:1.25}" opacity="${focus?1:.3}" class="${bad?'flow':''}" ${bad?'':'stroke-dasharray="2 3"'} marker-end="url(#${bad?'arR':'arN'})"/>`;
    s+=`<path d="${path}" fill="none" stroke="transparent" stroke-width="10" data-tip="<b>${l.from} blocks ${l.to}</b><br>${l.from} delivers ${dS(l.deliver)}<br>${l.to} needs it by ${dS(l.need)}<br>${bad?`<span style='color:var(--danger-text)'>Conflict: ${Math.round(l.gap*30.4)} days late</span>`:`<span style='color:var(--success-text)'>${Math.round(-l.gap*30.4)} days of slack</span>`}"/>`;
    if(bad&&focus) s+=`<circle r="3" fill="${C.danger}"><animateMotion dur="2s" repeatCount="indefinite" path="${path}"/></circle>`;
  }
  const tx=X(TODAY); s+=`<line x1="${tx}" x2="${tx}" y1="${TOP}" y2="${HT}" stroke="${C.brand}" stroke-width="2"/><rect x="${tx-24}" y="${TOP+2}" width="48" height="18" rx="3" fill="${C.brand}"/><text x="${tx}" y="${TOP+15}" text-anchor="middle" font-size="11" fill="${css('--text-inverse')}" font-weight="653">Today</text>`;
  svg.innerHTML=s;
}
addEventListener('resize',()=>{if(state.step===2&&shown) drawGantt(shown)});

/* ============================== STEP 3 ============================== */
function renderAlign(){
  SCN=compute(state.choices);
  const chosen=ISSUES.map(i=>({i,o:state.choices[i.id]&&OPT[state.choices[i.id]]}));
  $('#propCount').textContent=`${chosen.filter(c=>c.o).length} of ${ISSUES.length} issues have a preferred option`;
  $('#propList').innerHTML=chosen.map(({i,o},k)=>{const st=issueStatus(i.id);
    return `<div class="prop" style="animation-delay:${k*50}ms"><div class="row"><span class="loz ${i.type==='dependency'?'removed':'moved'}">${i.id}</span><h3>${i.title}</h3><span class="${st.loz}" style="margin-left:auto">${st.t}</span></div>
      <div class="row" style="margin-top:8px">${o?`${ic(KIND[o.kind].ic)}<span><b>${o.id}</b> ${o.label}</span>${o.cost?`<span class="loz moved">${eur(o.cost)}</span>`:''}`:`<span class="subtle">No option chosen. The issue stays as forecast.</span><button class="btn small" data-goissue="${i.id}">Choose an option</button>`}</div>
      ${o?`<div class="people">${o.feedback.map((f,j)=>{const key=o.id+j, fb=state.feedback[key]; return `<div class="person"><span class="avatar" style="background:${avColor(f[0])}">${ini(f[0])}</span><div><div class="nm">${f[0]}</div><div class="cm" id="cm-${key}">${fb?f[2]:'<span class="subtlest">No feedback yet</span>'}</div></div><span class="stance ${fb==='agree'?'loz success':fb==='concern'?'loz moved':'loz'}" data-st="${key}" data-tip="Select to change">${fb==='agree'?'Agrees':fb==='concern'?'Has concerns':'Pending'}</span></div>`}).join('')}</div>`:''}
    </div>`}).join('');
  renderCbars(); renderTrades();
}
$('#propList').addEventListener('click',e=>{
  const g=e.target.closest('[data-goissue]'); if(g){state.issue=g.dataset.goissue;go(2);return}
  const s=e.target.closest('[data-st]'); if(s){const k=s.dataset.st, cur=state.feedback[k]; state.feedback[k]=cur==='agree'?'concern':cur==='concern'?undefined:'agree'; renderAlign()}
});
$('#collectBtn').addEventListener('click',async()=>{
  const items=[]; for(const i of ISSUES){const o=state.choices[i.id]&&OPT[state.choices[i.id]]; if(o) o.feedback.forEach((f,j)=>{if(!state.feedback[o.id+j]) items.push([o.id+j,f])})}
  if(!items.length){flag(Object.values(state.choices).some(Boolean)?'All feedback is in':'Choose options in step 2 first','','info');return}
  $('#collectBtn').disabled=true;
  for(const [k,f] of items){const cm=$('#cm-'+k); if(cm){cm.innerHTML='<span class="typing"><i></i><i></i><i></i></span>'; cm.closest('.person').scrollIntoView({block:'nearest',behavior:'smooth'})}
    await new Promise(r=>setTimeout(r,480)); state.feedback[k]=f[1];
    if(cm){cm.textContent=f[2]; const st=$(`[data-st="${k}"]`); st.className='stance loz '+(f[1]==='agree'?'success':'moved'); st.textContent=f[1]==='agree'?'Agrees':'Has concerns'}}
  $('#collectBtn').disabled=false; renderTrades(); flag('Feedback received',`${plural(items.length,'stakeholder')} responded. Concerns are listed as trade-offs.`,'success');
});
function renderCbars(){
  const c=kpis(CUR), s=kpis(SCN);
  const rows=[['Overloaded team-months',c.overloads,s.overloads],['Person-days short',c.overPd,s.overPd],['Dependency conflicts',c.conflicts,s.conflicts],['Milestones off baseline',c.msMissed,s.msMissed],['Milestone slip in days',c.slipDays,s.slipDays]];
  $('#cbars').innerHTML=rows.map(([l,a,b])=>{const mx=Math.max(a,b,1);return `<div class="cbar"><div class="lbl"><span>${l}</span><span>${Math.round(a)} → <b style="color:${b<a?'var(--success-text)':b>a?'var(--danger-text)':'var(--text)'}">${Math.round(b)}</b></span></div><div class="track"><i class="cur" style="width:0" data-w="${a/mx*100}"></i><i class="scn" style="width:0" data-w="${b/mx*100}"></i></div></div>`}).join('')+
    `<div class="small subtle">Extra cost in the scenario: <b>${eur(s.cost)}</b>. Period: ${hz().label}.</div>`;
  requestAnimationFrame(()=>setTimeout(()=>$$('#cbars i').forEach(i=>i.style.width=i.dataset.w+'%'),50));
}
function renderTrades(){
  const t=[], s=kpis(SCN);
  for(const id in SCN.out){SCN.out[id].ms.forEach(m=>{const d=m.fc-m.base; if(d>0.04&&(m.board||d>0.9)) t.push(['i-diamond',`<b>${jira(id)} ${m.n}</b> moves ${Math.round(d*30.4)} days to ${dS(m.fc)}${m.board?' <span class="loz moved">Board-relevant</span>':''}`,m.board?'ExCo':'Program steering'])})}
  for(const team of TEAMS) for(let m=hz().from;m<hz().to;m++){const v=SCN.load[team.id][m]/SCN.cap[team.id][m]; if(v>1.005) t.push(['i-gauge',`<b>${team.name}</b> still at ${pct(v)} in ${mLY(m)}`,'PMO'])}
  SCN.links.filter(l=>l.gap>0.02).forEach(l=>t.push(['i-chain',`<b>${jira(l.to)}</b> still waits ${Math.round(l.gap*30.4)} days for ${jira(l.from)}`,'PMO']));
  if(s.cost) t.push(['i-money',`<b>${eur(s.cost)}</b> of spend not in the budget`,s.cost>=100000?'ExCo':'Portfolio board']);
  for(const i of ISSUES){const o=state.choices[i.id]&&OPT[state.choices[i.id]]; if(o) o.feedback.forEach((f,j)=>{if(state.feedback[o.id+j]==='concern') t.push(['i-msg',`<b>${f[0]}</b> on ${o.id}: ${f[2]}`,'Discuss'])})}
  $('#trades').innerHTML=t.length?t.slice(0,9).map(x=>`<div class="trade"><span class="ic">${ic(x[0])}</span><div style="flex:1">${x[1]}</div><span class="loz">${x[2]}</span></div>`).join(''):`<div class="empty">No trade-offs left.</div>`;
  const n=Object.values(state.choices).filter(Boolean).length, c=kpis(CUR);
  typewrite($('#rovoAlign'),n?`This scenario cuts overloaded team-months from <b>${c.overloads}</b> to <b>${s.overloads}</b> and dependency conflicts from <b>${c.conflicts}</b> to <b>${s.conflicts}</b>. Connected work with new dates in Jira Plans: ${[...new Set(Object.values(state.choices).filter(Boolean).flatMap(id=>ISSUES.find(i=>i.id===OPT[id].issue).projects))].join(', ')}. ${s.boardMissed?`<b>${plural(s.boardMissed,'board-relevant milestone')}</b> still ${s.boardMissed>1?'move':'moves'}, so the board investment review on 26 Jul 2027 needs to see this.`:'No board-relevant milestone moves.'} ${t.length?`${plural(t.length,'trade-off')} ${t.length>1?'remain':'remains'} for a decision.`:''}`:'Choose a preferred option per issue in step 2. Then I can explain the consequences for connected initiatives.');
}

/* ============================== STEP 4 ============================== */
function govLevel(o){
  const without=compute({...state.choices,[o.issue]:null});
  const boardMoved=Object.keys(SCN.out).some(id=>SCN.out[id].ms.some((m,i)=>m.board&&m.fc-without.out[id].ms[i].fc>0.04));
  if(o.cost>=100000||boardMoved) return {l:3,t:'ExCo',d:'15 Jun 2027',why:o.cost>=100000?'Spend of €100k or more':'A board-relevant milestone moves'};
  if(o.cross||o.cost>0) return {l:2,t:'Portfolio board (PMO)',d:'10 Jun 2027',why:o.cross?'Moves capacity across programs':'Spend from contingency'};
  return {l:1,t:'Program steering',d:'5 Jun 2027',why:'Within one program'};
}
function renderDecide(){
  SCN=compute(state.choices);
  const ds=ISSUES.map(i=>state.choices[i.id]&&OPT[state.choices[i.id]]).filter(Boolean);
  $('#decCount').textContent=plural(ds.length,'decision');
  if(!ds.length){$('#regTable').innerHTML='<tr><td class="empty">No options chosen yet. Choose one per issue in step 2, or apply the best option to every issue.</td></tr>';$('#approveBtn').disabled=true;$('#applyBtn').disabled=true;$('#chain').innerHTML='';return}
  $('#approveBtn').disabled=state.approved; $('#applyBtn').disabled=!state.approved||state.applied;
  $('#regTable').innerHTML=`<thead><tr><th>ID</th><th>Decision</th><th>Owner</th><th>Deadline</th><th>Governance level</th><th>Status</th></tr></thead><tbody>${ds.map((o,k)=>{const g=govLevel(o);
    const stt=state.applied?'<span class="loz success">Applied</span>':state.approved?(g.l===3?'<span class="loz moved">Approved, on ExCo agenda</span>':'<span class="loz success">Approved</span>'):'<span class="loz">Draft</span>';
    return `<tr style="animation-delay:${k*50}ms"><td><a href="#" style="color:var(--link);text-decoration:none;font-weight:500">DEC-${String(1+k).padStart(3,'0')}</a><div class="small subtlest">Issue ${o.issue}</div></td><td>${jiraText(o.decision)}<div class="small subtlest">${KIND[o.kind].t}${o.cost?', '+eur(o.cost):''}</div></td><td><div style="display:flex;gap:8px;align-items:center"><span class="avatar" style="background:${avColor(o.owner)}">${ini(o.owner)}</span>${o.owner}</div></td><td>${g.d}</td><td><span class="loz ${g.l===3?'moved':g.l===2?'inprogress':''}">L${g.l} ${g.t}</span><div class="small subtlest" style="margin-top:4px">${g.why}</div></td><td>${stt}</td></tr>`}).join('')}</tbody>`;
  const lv=Math.max(...ds.map(o=>govLevel(o).l));
  const nodes=[['i-people','Decision owners','Sign off'],['i-shield','PMO','Consistency check'],...(lv>=2?[['i-people','Portfolio board','10 Jun 2027']]:[]),...(lv>=3?[['i-star','ExCo','15 Jun 2027']]:[])];
  $('#chain').innerHTML=`<div class="chain">${nodes.map((n,i)=>`${i?`<div class="link"><i></i></div>`:''}<div class="node"><div class="c ${state.approved?(i===nodes.length-1&&lv>=3?'sch':'yes'):''}">${state.approved?ic(i===nodes.length-1&&lv>=3?'i-clock':'i-check'):ic(n[0])}</div><div class="nl">${n[1]}</div><div class="ns">${n[2]}</div></div>`).join('')}</div><div class="small subtlest">The level follows configured rules: L1 within one program, L2 across programs or with contingency spend, L3 for €100k or more or when a board-relevant milestone moves.</div>`;
  if(state.approved) $$('#chain .link i').forEach(i=>i.style.width='100%');
}
$('#approveBtn').addEventListener('click',async()=>{
  $('#approveBtn').disabled=true; const cs=$$('#chain .c'), ls=$$('#chain .link i');
  for(let i=0;i<cs.length;i++){cs[i].classList.add('go'); await new Promise(r=>setTimeout(r,650)); cs[i].classList.remove('go');
    const last=i===cs.length-1&&cs.length>=4; cs[i].classList.add(last?'sch':'yes'); cs[i].innerHTML=ic(last?'i-clock':'i-check'); if(ls[i]) ls[i].style.width='100%'; await new Promise(r=>setTimeout(r,200))}
  state.approved=true; renderDecide(); $('#syncState').textContent='Ready to apply'; $('#syncState').className='sp loz inprogress';
  flag('Approved at the right level','ExCo decisions are on the agenda for 15 Jun 2027.','success');
});
$('#applyBtn').addEventListener('click',async()=>{
  $('#applyBtn').disabled=true; const log=$('#syncLog'); log.innerHTML=''; $('#syncState').textContent='Writing'; $('#syncState').className='sp loz inprogress';
  const ds=ISSUES.map(i=>state.choices[i.id]&&OPT[state.choices[i.id]]).filter(Boolean);
  const lines=[['sys','Jira Plans · merge scenario "June 2027 portfolio review" into the Acme Insurance portfolio plan'],...ds.flatMap(o=>o.writes.map(w=>['w',w])),['w','Jira · decisions DEC-001 onwards linked to each affected work item'],['w','Confluence · "Portfolio board 10 Jun 2027" decision page updated'],['sys','Focus · portfolio dashboard refreshed; baseline v2027.2 proposed']];
  for(const [k,t] of lines){const d=document.createElement('div'); d.innerHTML=`<span class="spinner"></span><span class="${k==='sys'?'sys':''}">${k==='w'?jiraText(t):t}</span>`; log.appendChild(d); log.scrollTop=log.scrollHeight;
    await new Promise(r=>setTimeout(r,320+Math.random()*220)); d.firstChild.outerHTML=`<span class="ok">✓</span>`}
  state.applied=true; renderDecide(); $('#syncState').textContent='Plans updated'; $('#syncState').className='sp loz success';
  flag('Plans and portfolio tracking updated',`${plural(lines.length,'change')} written to Jira Plans, Jira, Focus, Talent and Confluence.`,'success');
});

/* ============================== POPUP, THEME, RESET ============================== */
// Project codes link to their Jira work item. Capture phase, so the click never reaches the card, option or row
// handlers underneath (a code click must not select the card). Standalone the browser follows the link to a new
// tab. The Forge iframe is sandboxed, so there the bridge opens a relative URL in a new tab: no prompt, no egress.
document.addEventListener('click',e=>{const a=e.target.closest('a[data-jira]'); if(!a) return; e.stopPropagation();
  if(window.self===window.top) return; e.preventDefault();
  import('@forge/bridge').then(({router})=>router.open('/browse/'+a.dataset.jira)).catch(err=>console.error('Could not open '+a.dataset.jira,err));
},true);
const tip=$('#tip');
// Keyboard: a focused control with a tip shows it below itself, as an ADS tooltip does.
document.addEventListener('focusin',e=>{const t=e.target.closest('button[data-tip]'); if(!t) return; tip.innerHTML=t.dataset.tip; tip.classList.add('on');
  const b=t.getBoundingClientRect(), r=tip.getBoundingClientRect(); tip.style.left=Math.max(8,Math.min(b.right-r.width,innerWidth-r.width-8))+'px'; tip.style.top=(b.bottom+8+r.height>innerHeight?b.top-r.height-8:b.bottom+8)+'px'});
document.addEventListener('focusout',e=>{if(e.target.closest('button[data-tip]')) tip.classList.remove('on')});
document.addEventListener('mousemove',e=>{const t=e.target.closest('[data-tip]'); if(!t){tip.classList.remove('on');return}
  tip.innerHTML=t.dataset.tip; tip.classList.add('on'); const r=tip.getBoundingClientRect(); let x=e.clientX+12,y=e.clientY+16; if(x+r.width>innerWidth-8) x=e.clientX-r.width-12; if(y+r.height>innerHeight-8) y=e.clientY-r.height-12; tip.style.left=x+'px'; tip.style.top=y+'px'});
$('#themeBtn').addEventListener('click',()=>{const h=document.documentElement; h.dataset.colorMode=h.dataset.colorMode==='dark'?'light':'dark'});
// The timeline SVG bakes resolved colours in, so redraw it whenever the theme changes: the preview toggle
// above, or Jira switching theme after view.theme.enable() (which sets data-color-mode on <html>).
new MutationObserver(()=>{if(state.step===2&&shown) drawGantt(shown)}).observe(document.documentElement,{attributes:true,attributeFilter:['data-color-mode','data-theme']});
$('#resetBtn').addEventListener('click',()=>{state={step:1,horizon:'quarter',issue:'A',choices:{...NONE},feedback:{},approved:false,applied:false}; SCN=compute(NONE); shown=null; $$('#horizonSeg button').forEach(x=>x.classList.toggle('on',x.dataset.h==='quarter')); $('#syncLog').innerHTML='<div class="subtlest">Approved changes are written to Jira Plans, Jira work items, Focus and Talent. Nothing is written before approval.</div>'; $('#syncState').textContent='Waiting for approval'; $('#syncState').className='sp loz'; go(1); flag('Demo reset','','info')});
let ago=0; setInterval(()=>{ago++; $('#syncAgo').textContent=ago+' min ago'},60000);
go(1);
