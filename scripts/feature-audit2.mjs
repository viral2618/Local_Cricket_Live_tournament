import fs from 'fs';
import { io } from 'socket.io-client';
const API='http://localhost:4000'; const WEB='http://localhost:3000';
const adminEmail=process.env.TEST_ADMIN_EMAIL||'jainil@yopmail.com';
const adminPass=process.env.TEST_ADMIN_PASSWORD||'Jainil@2618';
const report=[]; const created={matchId:null,streamId:null,adId:null};
function log(ok,area,name,detail=''){ report.push({ok,area,name,detail:String(detail).slice(0,300)}); console.log(`${ok?'PASS':'FAIL'} [${area}] ${name}${detail?' - '+String(detail).slice(0,180):''}`); }
async function req(method,p,body,token,base=API){ const res=await fetch(base+p,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body===undefined?undefined:JSON.stringify(body)}); const txt=await res.text(); let data; try{data=JSON.parse(txt);}catch{data=txt;} return {status:res.status,data,ok:res.ok}; }
function expect(c,a,n,d){log(!!c,a,n,d);return !!c;}
async function main(){
  let token=''; let user=null;
  const login=await req('POST','/api/auth/login',{email:adminEmail,password:adminPass});
  if(expect(login.status===200,'auth','admin login',login.status)){ token=login.data.token; user=login.data.user; }
  expect(user?.role==='admin','auth','admin role',user?.role);

  // match + stream + score socket
  if(token){
    const m=await req('POST','/api/matches',{title:`Audit FC vs Test XI ${Date.now()}`,venue:'Ground',status:'live'},token);
    if(expect(m.status===201,'matches','create live match',m.status)) created.matchId=m.data.id;
  }
  if(token && created.matchId){
    const s=await req('POST','/api/streams',{match_id:created.matchId,camera_name:'Cam',hls_url:'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8'},token);
    if(expect(s.status===201,'streams','create stream',s.status)) created.streamId=s.data.id;
    const pub=await req('GET',`/api/streams/${created.matchId}`); expect(pub.status===200,'streams','public list streams',pub.status);
  }

  // socket score flow
  if(created.matchId){
    await new Promise((resolve)=>{
      const s=io(API,{transports:['websocket'],timeout:5000});
      let got=false;
      const done=(ok,detail)=>{ if(got) return; got=true; log(ok,'socket','score:ball roundtrip',detail); s.close(); resolve(); };
      s.on('connect',()=>{
        s.emit('join:match',created.matchId);
        s.on('score:update',(payload)=>{ if(payload?.runs!==undefined) done(true,`runs=${payload.runs} wickets=${payload.wickets}`); });
        setTimeout(()=>{ s.emit('score:ball',{matchId:created.matchId, ball:'4', runs:4}); },300);
        setTimeout(()=>done(false,'no score:update'),3000);
      });
      s.on('connect_error',(e)=>done(false,e.message));
    });
  }

  // ads payment flow via real API - requires temp upload; we can test config/submit validation and patch gating on existing DB if any
  if(token){
    const cfg=await req('GET','/api/advertisements/payment-config',undefined,token);
    expect(cfg.status===200 && cfg.data.gullycast_share_inr===Math.round(cfg.data.ad_price_inr*cfg.data.gullycast_cut_percent/100),'ads','payment split math',JSON.stringify(cfg.data));
    const all=await req('GET','/api/advertisements/all',undefined,token);
    expect(all.status===200,'ads','admin ads list',all.status+' '+(all.data?.error||''));
    // try to create ad should fail without temp_public_id
    const badCreate=await req('POST','/api/advertisements',{title:'Ad',image_url:'x',sponsor_name:'S'},token);
    expect(badCreate.status===400,'ads','ad create requires temp_public_id',badCreate.status);
  }

  // key API endpoints on API base
  for(const [p,a,n] of [['/api/teams','teams','list'],['/api/tournaments','tournaments','list'],['/api/turfs','turfs','list'],['/api/notifications/vapid-public-key','notifications','vapid key']]){
    const r=await req('GET',p); expect(r.status<500,a,n,r.status+' '+(typeof r.data==='string'?r.data.slice(0,40):r.data?.error||''));
  }

  // admin pages HTTP
  for(const p of ['/admin/teams','/admin/tournaments','/admin/turfs','/admin/scorers','/admin/reports','/admin/moderation','/admin/notifications','/admin/notify']){
    const r=await fetch(WEB+p,{redirect:'manual'}); expect(r.status<500,'web',`page ${p}`,r.status);
  }

  // cleanup
  if(token && created.streamId) await req('DELETE',`/api/streams/${created.streamId}`,undefined,token);
  if(token && created.matchId) await req('DELETE',`/api/matches/${created.matchId}`,undefined,token);

  const fails=report.filter(r=>!r.ok);
  console.log(`SUMMARY ${report.length-fails.length}/${report.length} passed, ${fails.length} failed`);
  fs.writeFileSync('audit-report.json',JSON.stringify({summary:{total:report.length,passed:report.length-fails.length,failed:fails.length},fails,report},null,2));
  process.exit(fails.length?1:0);
}
main().catch(e=>{console.error(e);process.exit(1)});
