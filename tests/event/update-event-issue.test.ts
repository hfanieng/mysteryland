import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateEventIssue } from '../../scripts/dev/update-event-issue.ts';
import type { EventIssue } from '../../scripts/lib/match-event-issues.ts';

function fixture() {
  const issue: EventIssue = {number:105, title:'die ärzte',url:'',state:'OPEN',date:'2027-04-12',city:'Dortmund',venue:'Westfalenhalle',
    artists:['die ärzte'],labels:[{name:'die ärzte',color:'0052cc'},{name:'Archiv',color:'ffffff'}],
    fields:[{name:'Preis',values:[{name:'79'}]}]};
  const writes: {args:string[]; input:unknown}[] = [];
  const api = {
    eventIssue: async () => structuredClone(issue),
    issueOptions: async () => ({artists:['die ärzte','Broilers'],templateLabels:['Event'],categories:[],cities:[],venues:[],organizers:[],fields:[{id:7,name:'Preis'}]}),
    github: async (args:string[], input?:unknown) => {
      writes.push({args,input});
      if (args.includes('repos/hfanieng/mysteryland/issues/105/issue-field-values')) issue.fields![0].values = [{name:'69'}];
      if (args.includes('repos/hfanieng/mysteryland/issues/105/labels')) issue.labels!.push({name:'Broilers',color:'0052cc'});
      return '';
    },
  };
  return {api,writes};
}

test('Preis einzeln setzen, von GitHub zurücklesen und beim erneuten Senden nicht erneut schreiben', async () => {
  const {api,writes} = fixture();
  const change = {kind:'field' as const,name:'Preis',expected:['79'],proposed:['69']};
  const result = await updateEventIssue(105,change,api);
  assert.equal(result.conflict,undefined);
  assert.deepEqual(result.issue.fields?.[0].values,[{name:'69'}]);
  await updateEventIssue(105,change,api);
  assert.deepEqual(writes,[{args:['--method','POST','repos/hfanieng/mysteryland/issues/105/issue-field-values','--input','-'],input:{issue_field_values:[{field_id:7,value:69}]}}]);
});

test('Überholten Preis zurückmelden und unbekannte Feldnamen ablehnen', async () => {
  const {api,writes} = fixture();
  const change = {kind:'field' as const,name:'Preis',expected:['70'],proposed:['69']};
  assert.ok((await updateEventIssue(105,change,api)).conflict);
  await assert.rejects(updateEventIssue(105,{...change,name:'Titel'},api));
  assert.equal(writes.length,0);
});

test('Ein einzelnes Artist-Label ergänzen und fremde Labels erhalten', async () => {
  const {api,writes} = fixture();
  const result = await updateEventIssue(105,{kind:'label',name:'Broilers',add:true},api);
  assert.equal(result.conflict,undefined);
  assert.deepEqual(result.issue.labels?.map(l=>l.name),['die ärzte','Archiv','Broilers']);
  assert.deepEqual(writes[0].input,{labels:['Broilers']});
  await assert.rejects(updateEventIssue(105,{kind:'label',name:'Archiv',add:false},api));
});
