import { applyBall, ballsToOvers, oversToBalls, isNoBallBall } from "../packages/web/lib/scoring.ts";

function base(overrides = {}) {
  return {
    battingTeam: "A", bowlingTeam: "B", runs: 0, wickets: 0, overs: 0, totalOvers: 2,
    matchType: "T20", inning: 1, target: null,
    batter1Name: "Rohit", batter1Runs: 0, batter1Balls: 0, batter1Fours: 0, batter1Sixes: 0,
    batter2Name: "Virat", batter2Runs: 0, batter2Balls: 0, batter2Fours: 0, batter2Sixes: 0,
    bowlerName: "Starc", bowlerOvers: 0, bowlerRuns: 0, bowlerWickets: 0,
    lastBalls: [], crr: 0, rrr: 0, partnership: 0, partnershipBalls: 0, last5OversRuns: 0,
    lastWicket: "", tossInfo: "", seq: 0, ...overrides,
  };
}
let pass=0, fail=0;
const t=(name,fn)=>{try{fn();pass++;console.log("OK  ",name);}catch(e){fail++;console.log("FAIL",name);console.log("    ",e.message);}};
const eq=(a,b,m)=>{if(a!==b) throw new Error(`${m}: expected ${b} got ${a}`);};

t("overs conversion",()=>{eq(oversToBalls(1.3),9,"1.3"); eq(ballsToOvers(7),1.1,"7"); eq(ballsToOvers(6),1,"6");});
t("dot ball",()=>{const r=applyBall(base(),"0",{box:false,freeHit:false}); eq(r.updated.runs,0,"runs"); eq(r.updated.overs,0.1,"overs"); eq(r.updated.batter1Balls,1,"balls");});
t("single rotates strike",()=>{const r=applyBall(base(),"1",{box:false,freeHit:false}); eq(r.updated.batter1Name,"Virat","striker"); eq(r.updated.batter2Runs,1,"non striker runs");});
t("four/six",()=>{const r4=applyBall(base(),"4",{box:false,freeHit:false}); eq(r4.updated.runs,4,"4"); eq(r4.updated.batter1Fours,1,"4s"); const r6=applyBall(base(),"6",{box:false,freeHit:false}); eq(r6.updated.runs,6,"6");});
t("wide no legal ball",()=>{const r=applyBall(base(),"WD",{box:false,freeHit:false}); eq(r.updated.runs,1,"runs"); eq(r.updated.overs,0,"overs"); eq(r.updated.batter1Balls,0,"bb");});
t("no ball free hit box",()=>{const r=applyBall(base(),"NB",{box:true,freeHit:false}); eq(r.updated.runs,1,"runs"); eq(r.freeHitNext,true,"fh");});
t("wicket resets partnership",()=>{const r=applyBall(base({partnership:12,partnershipBalls:6}),"W",{box:false,freeHit:false}); eq(r.updated.wickets,1,"w"); eq(r.updated.partnership,0,"p"); eq(r.wicketFell,true,"fell");});
t("free hit blocks wicket and gives bonus",()=>{const r=applyBall(base(),"W",{box:true,freeHit:true}); eq(r.updated.wickets,0,"w"); const r2=applyBall(base(),"FH-6",{box:true,freeHit:true}); eq(r2.updated.runs,7,"runs");});
t("over complete swaps strike",()=>{let s=base(),out; for(const b of ["0","0","0","0","0","0"]) {out=applyBall(s,b,{box:false,freeHit:false}); s=out.updated;} eq(s.overs,1,"over"); eq(out.overComplete,true,"complete"); eq(s.batter1Name,"Virat","strike");});
t("innings switch",()=>{const r=applyBall(base({totalOvers:1,runs:10,overs:0.5}),"1",{box:false,freeHit:false}); eq(r.inningSwitched,true,"sw"); eq(r.updated.inning,2,"inn"); eq(r.updated.target,12,"target"); eq(r.updated.runs,0,"runs reset");});
t("chase win",()=>{const r=applyBall(base({inning:2,target:5,runs:4,overs:0.1,batter1Runs:4,batter1Balls:1,totalOvers:2}),"1",{box:false,freeHit:false}); eq(r.matchOver,true,"over"); eq(r.updated.runs,5,"runs");});
t("all out ends match",()=>{const r=applyBall(base({inning:2,target:50,wickets:9,runs:20,overs:1.0,totalOvers:2}),"W",{box:false,freeHit:false}); eq(r.matchOver,true,"over"); eq(r.updated.wickets,10,"10");});
t("nb variants",()=>{["NB","NB-L","NB-H","NB-N"].forEach(x=>{if(!isNoBallBall(x)) throw new Error(x)});});
t("bye/leg-bye add extra, no batter credit, legal ball",()=>{
  const b=applyBall(base(),"B",{box:false,freeHit:false}); eq(b.updated.runs,1,"runs"); eq(b.updated.batter1Runs,0,"bat1 runs"); eq(b.updated.batter2Runs,0,"bat2 runs"); eq(b.updated.overs,0.1,"over"); eq(b.updated.batter1Balls+b.updated.batter2Balls,1,"ball faced");
  const lb=applyBall(base(),"Lb",{box:false,freeHit:false}); eq(lb.updated.runs,1,"runs"); eq(lb.updated.batter1Runs,0,"bat1 runs"); eq(lb.updated.overs,0.1,"over");
});
t("wide on last ball does not complete over",()=>{
  let s=base(); let out; for(const b of ["0","0","0","0","0"]) {out=applyBall(s,b,{box:false,freeHit:false}); s=out.updated;}
  out=applyBall(s,"WD",{box:false,freeHit:false}); eq(out.updated.overs,0.5,"still .5"); eq(out.overComplete,false,"not complete");
  const out2=applyBall(out.updated,"0",{box:false,freeHit:false}); eq(out2.updated.overs,1,"now 1"); eq(out2.overComplete,true,"complete");
});
t("no-ball on last ball does not complete over",()=>{
  let s=base(); let out; for(const b of ["0","0","0","0","0"]) {out=applyBall(s,b,{box:false,freeHit:false}); s=out.updated;}
  out=applyBall(s,"NB",{box:true,freeHit:false}); eq(out.updated.overs,0.5,"still .5"); eq(out.overComplete,false,"not complete"); eq(out.freeHitNext,true,"free hit next");
});
t("wicket on last ball completes over",()=>{
  let s=base(); let out; for(const b of ["0","0","0","0","0"]) {out=applyBall(s,b,{box:false,freeHit:false}); s=out.updated;}
  out=applyBall(s,"W",{box:false,freeHit:false}); eq(out.updated.overs,1,"over"); eq(out.overComplete,true,"complete"); eq(out.wicketFell,true,"wicket");
});
t("free-hit next only in box cricket",()=>{
  const box=applyBall(base(),"NB",{box:true,freeHit:false}); eq(box.freeHitNext,true,"box");
  const normal=applyBall(base(),"NB",{box:false,freeHit:false}); eq(normal.freeHitNext,false,"normal");
});
t("wicket cap at 10",()=>{
  const r=applyBall(base({wickets:10}),"W",{box:false,freeHit:false}); eq(r.updated.wickets,10,"capped");
});
t("chase exact target ends match",()=>{
  const r=applyBall(base({inning:2,target:10,runs:9,overs:0.1,totalOvers:2}),"1",{box:false,freeHit:false}); eq(r.matchOver,true,"over"); eq(r.updated.runs,10,"runs");
});
t("no negative overs/balls on fresh state",()=>{
  const r=applyBall(base(),"WD",{box:false,freeHit:false}); eq(r.updated.overs,0,"zero"); eq(r.updated.batter1Balls,0,"zero");
});

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);
