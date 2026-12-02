import fs from 'fs';
import { io } from 'socket.io-client';

const API = 'http://localhost:4000';
const WEB = 'http://localhost:3000';
const adminEmail = process.env.TEST_ADMIN_EMAIL || 'jainil@yopmail.com';
const adminPass = process.env.TEST_ADMIN_PASSWORD || 'Jainil@2618';
const report = [];
const created = { matchId:null, streamId:null };

function log(ok, area, name, detail='') {
  const row = { ok, area, name, detail: String(detail).slice(0,300) };
  report.push(row);
  console.log(`${ok?'PASS':'FAIL'} [${area}] ${name}${detail? ' - '+String(detail).slice(0,180):''}`);
}
async function req(method, p, body, token, base=API) {
  const res = await fetch(base+p, {
    method,
    headers: { 'Content-Type':'application/json', ...(token?{Authorization:`Bearer ${token}`}:{}) },
    body: body===undefined?undefined:JSON.stringify(body),
  });
  let data; const txt = await res.text();
  try { data = JSON.parse(txt); } catch { data = txt; }
  return { status: res.status, data, ok: res.ok };
}
function expect(cond, area, name, detail) { log(!!cond, area, name, detail); return !!cond; }

async function main(){
  {
    const r = await req('GET','/health');
    expect(r.status===200 && r.data?.status==='ok','infra','API health', r.status);
  }
  {
    const r = await fetch(WEB+'/');
    expect(r.status===200,'infra','Web home', r.status);
  }

  let adminToken='', adminUser=null;
  {
    const r = await req('POST','/api/auth/login',{email:adminEmail,password:adminPass});
    if (expect(r.status===200 && r.data?.token,'auth','Admin login', r.status)) { adminToken=r.data.token; adminUser=r.data.user; }
    expect(adminUser?.role==='admin','auth','Admin role', adminUser?.role);
  }
  {
    const email = `audit_${Date.now()}@yopmail.com`;
    const r = await req('POST','/api/auth/register',{email,password:'Test@1234'});
    expect(r.status===201,'auth','Register', r.status+' '+(r.data?.message||r.data?.error||''));
    const bad = await req('POST','/api/auth/login',{email,password:'Test@1234'});
    expect(bad.status===403 && bad.data?.code==='EMAIL_NOT_VERIFIED','auth','Unverified login blocked', bad.status+' '+(bad.data?.code||''));
  }
  {
    const r = await req('POST','/api/auth/login',{email:'nope@yopmail.com',password:'Wrong@123'});
    expect(r.status===401,'auth','Wrong login rejected', r.status);
  }

  {
    const r = await req('GET','/api/matches');
    expect(r.status===200 && Array.isArray(r.data),'matches','List matches', r.status);
  }
  if(adminToken){
    const title = `Audit Match ${Date.now()}`;
    const r = await req('POST','/api/matches',{title, venue:'Audit Ground', status:'upcoming'}, adminToken);
    if(expect(r.status===201 && r.data?.id,'matches','Create match', r.status+' '+(r.data?.error||''))) created.matchId=r.data.id;
    if(created.matchId){
      const g = await req('GET',`/api/matches/${created.matchId}`);
      expect(g.status===200 && g.data?.title===title,'matches','Get match', g.status);
      const p = await req('PATCH',`/api/matches/${created.matchId}`,{status:'live',venue:'Audit Ground 2'},adminToken);
      expect(p.status===200,'matches','Patch match', p.status+' '+(p.data?.error||''));
    }
  }

  if(adminToken && created.matchId){
    const r = await req('POST','/api/streams',{match_id:created.matchId,camera_name:'Audit Cam',hls_url:'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'},adminToken);
    if(expect(r.status===201 && r.data?.id,'streams','Create stream', r.status+' '+(r.data?.error||''))) created.streamId=r.data.id;
    const list = await req('GET',`/api/streams/${created.matchId}`);
    expect(list.status===200 && Array.isArray(list.data),'streams','List streams', list.status);
    const health = await req('GET','/api/streams/health?url=https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8');
    expect(health.status===200 && typeof health.data?.ok==='boolean','streams','Stream health endpoint', JSON.stringify(health.data));
    const bad = await req('POST','/api/streams',{match_id:created.matchId,camera_name:'Bad',hls_url:'webrtc'},adminToken);
    expect(bad.status===400,'streams','Reject webrtc hls_url', bad.status);
  }

  if(adminToken){
    const r = await req('GET','/api/admin/settings',undefined,adminToken);
    expect(r.status===200,'settings','Get settings', r.status+' '+(r.data?.error||''));
    const p = await req('PATCH','/api/admin/settings',{ad_price_inr:199,gullycast_cut_percent:50,upi_payee_name:'Gullycast Audit',upi_id:'audit@upi'},adminToken);
    expect(p.status===200,'settings','Patch settings', p.status+' '+(p.data?.error||''));
  }

  if(adminToken){
    const cfg = await req('GET','/api/advertisements/payment-config',undefined,adminToken);
    expect(cfg.status===200 && cfg.data?.ad_price_inr,'ads','Payment config', cfg.status+' '+(cfg.data?.error||''));
    const bad = await req('POST','/api/advertisements',{title:'x'},adminToken);
    expect(bad.status===400,'ads','Create ad requires fields', bad.status);
    const all = await req('GET','/api/advertisements/all',undefined,adminToken);
    expect(all.status===200 && Array.isArray(all.data),'ads','Admin list ads', all.status+' '+(all.data?.error||''));
    const pub = await req('GET','/api/advertisements');
    expect(pub.status===200 && Array.isArray(pub.data),'ads','Public list ads', pub.status);
  }

  const endpoints = [
    ['GET','/api/teams','teams','List teams'],
    ['GET','/api/tournaments','tournaments','List tournaments'],
    ['GET','/api/turfs','turfs','List turfs'],
    ['GET','/api/notifications/vapid-public-key','notifications','VAPID/public endpoint'],
  ];
  for(const [m,p,a,n] of endpoints){
    try{ const r=await req(m,p); expect(r.status<500,a,n,r.status+' '+(typeof r.data==='string'?r.data.slice(0,60):r.data?.error||'')); }
    catch(e){ log(false,a,n,e.message); }
  }

  const pages=['/','/home','/matches','/login','/nearby','/turfs','/alerts','/profile','/chat','/verify-email','/admin','/admin/settings'];
  for(const p of pages){
    try{ const r=await fetch(WEB+p,{redirect:'manual'}); expect(r.status<500,'web',`Page ${p}`,r.status); }
    catch(e){ log(false,'web',`Page ${p}`,e.message); }
  }

  await new Promise((resolve)=>{
    const s = io(API,{transports:['websocket'], timeout:5000});
    const t=setTimeout(()=>{ log(false,'socket','Connect','timeout'); s.close(); resolve(); },5000);
    s.on('connect',()=>{ clearTimeout(t); log(true,'socket','Connect',s.id); s.close(); resolve(); });
    s.on('connect_error',(e)=>{ clearTimeout(t); log(false,'socket','Connect',e.message); resolve(); });
  });

  if(adminToken && created.streamId) await req('DELETE',`/api/streams/${created.streamId}`,undefined,adminToken);
  if(adminToken && created.matchId) await req('DELETE',`/api/matches/${created.matchId}`,undefined,adminToken);

  const fails = report.filter(r=>!r.ok);
  console.log(`\nSUMMARY ${report.length-fails.length}/${report.length} passed, ${fails.length} failed`);
  for(const f of fails) console.log(`- [${f.area}] ${f.name}: ${f.detail}`);
  fs.writeFileSync('audit-report.json', JSON.stringify({summary:{total:report.length,passed:report.length-fails.length,failed:fails.length},fails,report},null,2));
  process.exit(fails.length?1:0);
}
main().catch(e=>{ console.error(e); process.exit(1); });
