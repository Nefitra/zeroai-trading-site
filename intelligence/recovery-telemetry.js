"use strict";
(() => {
  const el = id => document.getElementById(id);
  const maxAge = 24 * 3600000;
  let snapshot = null;
  function validate(s) {
    const a = s?.artifact_integrity;
    if (s?.schema_version !== 1 || s.source !== "LOCAL_RECOVERY_REPORT_UNATTESTED" ||
        s.scientific_execution_authorized !== false || s.live_trading_authorized !== false ||
        typeof s.as_of_utc !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(s.as_of_utc) ||
        !Number.isFinite(Date.parse(s.as_of_utc)) || !a || a.expected !== 32) return false;
    const v=a.reported_verified,u=a.reported_unverified,c=a.reported_checkpoints_verified;
    return [v,u,c].every(Number.isInteger) && v>=0 && v<=32 && u===32-v &&
      c>=Math.max(0,v-2) && c<=Math.min(v,30) &&
      (v<32 ? a.reported_status==="BLOCKED" : ["COMPLETE_ROOT_VERIFIED","DISTRIBUTED_MATCHES_ONLY"].includes(a.reported_status));
  }
  function render() {
    const age=snapshot ? Date.now()-Date.parse(snapshot.as_of_utc) : NaN;
    const valid=snapshot && age>=0;
    const fresh=valid && age<maxAge;
    const a=valid?snapshot.artifact_integrity:null;
    el("recovery-state").textContent=!valid?"UNAVAILABLE — no valid snapshot":fresh?"RECENT SNAPSHOT — UNATTESTED":"STALE — historical values only";
    el("recovery-state").style.color=fresh?"#a4ecff":"#ffc986";
    el("recovery-count").textContent=a?a.reported_verified+"/32":"—";
    el("recovery-checkpoints").textContent=a?a.reported_checkpoints_verified+"/30":"—";
    el("recovery-gate").textContent=a?(a.reported_status==="COMPLETE_ROOT_VERIFIED"?"Complete root":a.reported_status==="BLOCKED"?"Blocked":"Distributed matches"):"—";
    el("recovery-time").textContent=valid?"Report UTC: "+new Date(snapshot.as_of_utc).toISOString()+" · 24h freshness limit":"";
  }
  async function load() {
    try {
      const r=await fetch("./recovery-snapshot.json",{cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Error("HTTP");
      const s=await r.json();
      snapshot=validate(s)?s:null;
    } catch { snapshot=null; }
    render();
  }
  load();
  setInterval(render,60000);
})();
