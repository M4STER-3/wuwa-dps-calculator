import {it,expect} from "vitest";
import {prepareTeam,assessTeam,permutations} from "./team-lab";
import {DEFAULT_LAB_TARGET} from "./personal-dps-lab";
import {parseTeamRotationDraft,actorIdForBuild,type TeamRotationDraft} from "./team-rotation-builder";
import {presets} from "@/data/catalog";
import {createBuildFromPreset} from "./character-box";

const builds=["iuno","augusta","shorekeeper"].map(id=>createBuildFromPreset(presets.find(p=>p.resonatorId===id)!,{id,now:"2026-12-31"}));
const draft:TeamRotationDraft={version:1,selectedBuildIds:builds.map(b=>b.id),actorIds:builds.map(b=>actorIdForBuild(b.id)),startingActorId:actorIdForBuild(builds[0].id),steps:[]};
it('simulates all six orders with the same target and does not mutate builds',()=>{
 const original=JSON.stringify(builds);
 const orders=permutations(builds);
 expect(orders.length).toBe(6);
 for(const order of orders){
   const team=prepareTeam(order,draft,{});
   expect(team.starting).toBe(actorIdForBuild(order[0].id));
   const result=assessTeam(team,DEFAULT_LAB_TARGET)!;
   expect(result.dps.available).toBe(true);
   expect(result.theoreticalHits).toBeGreaterThan(0);
   expect(Object.values(result.dps.byActor).reduce((a,r)=>a+r.expectedDamage,0)).toBeCloseTo(result.dps.totalExpectedDamage,5);
   expect(Object.values(result.dps.byActor).reduce((a,r)=>a+r.contributionPercent,0)).toBeCloseTo(100,5);
 }
 expect(JSON.stringify(builds)).toBe(original);
});
it('does not silently grant estimated events in strict mode',()=>{
 const t=assessTeam(prepareTeam(builds,{...draft,strict:true},{}),DEFAULT_LAB_TARGET)!;
 expect(t.theoreticalHits).toBe(0);
 expect(t.twoCycleDps).toBeUndefined();
 expect(t.dps.available).toBe(false);
});
it('sanitizes stored attacks, durations and actor slots',()=>{
 for(const bad of [{steps:[null]},{steps:[{kind:'wait',seconds:-1}]},{steps:[{kind:'action',actorId:'b',actionId:'b',hitOffsets:[.5,.4]}]},{actorIds:['x','x','y']},{initialResourcesByActorId:{a:{n:"1"}}}])expect(parseTeamRotationDraft(JSON.stringify({...draft,...bad}))).toBeUndefined();
 expect(parseTeamRotationDraft(JSON.stringify(draft))).toEqual(draft);
});
