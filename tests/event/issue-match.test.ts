import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchEventIssues} from '../../scripts/lib/match-event-issues.ts';

test('erkennt den Dortmunder Termin in offenen und geschlossenen Issues, auch beim erneuten Bildimport', () => {
  const identity = {name:'12.04.2027 - die a\u0308rzte', city:'Dortmund', date:'2027-04-12',venue:'Westfalenhalle'};
  const issue = {number:105, title:'die ärzte@Dortmund/Westfalenhalle | Tour',url:'https://github.com/hfanieng/mysteryland/issues/105',
    state:'CLOSED',artists:['die ärzte'],date:'2027-04-12',city:'Dortmund',venue:'Westfalenhalle'};
  assert.equal(matchEventIssues(identity,[issue])[0].confirmed,true);
  assert.deepEqual(matchEventIssues({...identity,date:'2027-04-14'},[issue]),[]);
  for (const changes of [{name:'Andere Band'}, {venue:'Anderer Saal'}, {date:''}, {city:'Berlin'}]) {
    assert.equal(matchEventIssues({...identity,...changes},[issue])[0].confirmed,false);
  }
});
