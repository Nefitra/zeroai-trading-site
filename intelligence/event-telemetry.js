"use strict";
(() => {
  const el=id=>document.getElementById(id);
  const keys=(o,k)=>o!==null && typeof o==="object" && !Array.isArray(o) && Object.keys(o).length===k.length && k.every(x=>Object.prototype.hasOwnProperty.call(o,x));
  const require=(v)=>{if(!v)throw Error("Invalid telemetry");};
  const time=(s,now)=>{
    require(typeof s==="string");
    const m=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(Z|[+-](\d{2}):(\d{2}))$/.exec(s);
    require(m);
    const [y,mo,d,h,mi,se]=m.slice(1,7).map(Number);
    const leap=y%4===0&&(y%100!==0||y%400===0);
    const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
    require(y>=1&&mo>=1&&mo<=12&&d>=1&&d<=days[mo-1]&&h<=23&&mi<=59&&se<=59);
    require(m[7]==="Z"||(Number(m[8])<=23&&Number(m[9])<=59));
    const t=Date.parse(s);require(Number.isFinite(t)&&t<=now);return t;
  };
  function integrity(a){
    require(keys(a,["expected","reported_verified","reported_unverified","reported_checkpoints_verified","reported_status"]));
    const v=a.reported_verified,u=a.reported_unverified,c=a.reported_checkpoints_verified;
    require(a.expected===32 && [v,u,c].every(Number.isInteger) && v>=0 && v<=32 && u===32-v && c>=Math.max(0,v-2) && c<=Math.min(v,30));
    require(v===32?["COMPLETE_ROOT_VERIFIED","DISTRIBUTED_MATCHES_ONLY"].includes(a.reported_status):a.reported_status==="BLOCKED");
  }
  function validate(s,now=Date.now()){
    require(keys(s,["schema_version","scope","events","scientific_execution_authorized","live_trading_authorized"]));
    require(s.schema_version===1 && s.scope==="LOCAL_EVENT_HISTORY_UNATTESTED" && s.scientific_execution_authorized===false && s.live_trading_authorized===false && Array.isArray(s.events) && s.events.length<=50);
    let prev=Infinity;
    for(const e of s.events){
      require(Number.isSafeInteger(e.id)&&e.id>0&&e.id<prev);prev=e.id;
      const t=time(e.observed_at,now);
      if(e.type==="TELEMETRY_UPDATED"){
        require(keys(e,["id","observed_at","type","integrity","report_as_of_utc"]));integrity(e.integrity);require(time(e.report_as_of_utc,now)<=t);
      }else{require(e.type==="SERVICE_UNAVAILABLE"&&keys(e,["id","observed_at","type"]));}
    }
    return s;
  }
  // Export only pure validation for offline Node.js tests.
  if(typeof module!=="undefined"&&module.exports){module.exports={validate};return;}
  let snapshot=null,selected=null,loaded=null,busy=false;
  const utc=s=>new Date(s).toISOString();
  const statusLabel=s=>({COMPLETE_ROOT_VERIFIED:"Complete root",DISTRIBUTED_MATCHES_ONLY:"Distributed matches",BLOCKED:"Blocked"})[s];
  function detail(){
    const e=snapshot?.events.find(x=>x.id===selected);
    const target=el("event-detail");target.replaceChildren();
    if(!e){target.textContent="No event selected.";return;}
    const lines=["Event #"+e.id+" · "+e.type,"Observed UTC: "+utc(e.observed_at)];
    if(e.type==="TELEMETRY_UPDATED"){
      const a=e.integrity;
      lines.push("Report UTC: "+utc(e.report_as_of_utc),"Reported verified artifacts: "+a.reported_verified+"/32","Reported verified checkpoints: "+a.reported_checkpoints_verified+"/30","Reported recovery status: "+statusLabel(a.reported_status));
    }else{lines.push("A service-unavailable event was recorded. No integrity measurement was reported.");}
    for(const line of lines){const p=document.createElement("p");p.textContent=line;target.append(p);}
    for(const b of el("event-list").querySelectorAll("button"))b.setAttribute("aria-pressed",String(Number(b.dataset.id)===selected));
  }
  function render(){
    const list=el("event-list"),events=snapshot?.events||[];
    const focusId=list.contains(document.activeElement)?document.activeElement?.dataset.id:null;
    el("event-count").textContent=snapshot?String(events.length):"—";
    const latest=events[0];
    const age=latest?Date.now()-Date.parse(latest.observed_at):NaN;
    const recent=age>=0&&age<86400000;
    el("event-state").textContent=!snapshot?"UNAVAILABLE — no valid event snapshot":!latest?"EMPTY — no recorded events":!recent?"STALE — historical event history only":latest.type==="SERVICE_UNAVAILABLE"?"RECENT — service-unavailable event recorded":"RECENT — locally reported, unattested";
    el("event-state").style.color=recent&&latest.type==="TELEMETRY_UPDATED"?"#a4ecff":"#ffc986";
    el("event-last").textContent=latest?utc(latest.observed_at):"—";
    el("event-loaded").textContent=loaded&&snapshot?"Fetched UTC: "+utc(loaded)+" · refresh every 60s while visible · 24h event freshness limit":"No validated data currently displayed.";
    el("event-locks").textContent=snapshot?"Reported authorization: scientific execution BLOCKED · live trading BLOCKED":"Authorization snapshot unavailable; no permission inferred.";
    if(!events.some(e=>e.id===selected))selected=latest?.id??null;
    list.replaceChildren();
    for(const e of events){
      const b=document.createElement("button");b.type="button";b.dataset.id=String(e.id);
      b.textContent="#"+e.id+" · "+(e.type==="TELEMETRY_UPDATED"?"Telemetry updated":"Service unavailable")+" · "+utc(e.observed_at);
      b.addEventListener("click",()=>{selected=e.id;detail();});list.append(b);
      if(b.dataset.id===focusId)b.focus({preventScroll:true});
    }
    detail();
  }
  async function load(){
    if(busy)return;busy=true;el("event-refresh").disabled=true;
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
    try{
      const r=await fetch("./events-snapshot.json",{cache:"no-store",signal:controller.signal});
      require(r.ok);
      const raw=await r.text();require(new TextEncoder().encode(raw).length<=65536);
      snapshot=validate(JSON.parse(raw));loaded=Date.now();
    }catch{snapshot=null;loaded=null;}
    finally{clearTimeout(timer);busy=false;el("event-refresh").disabled=false;render();}
  }
  el("event-refresh").addEventListener("click",load);
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)load();});
  setInterval(()=>{if(!document.hidden)load();},60000);
  load();
})();
