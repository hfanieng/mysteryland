import { github } from './github-api.ts';
import type { EventIssue } from './match-event-issues.ts';

const query = `query($endCursor: String) {
  repository(owner:"hfanieng",name:"mysteryland") {
    issues(first:50, after:$endCursor) {
      pageInfo { hasNextPage endCursor }
      nodes { number title url state issueType {name} labels(first:100){nodes{name color}}
        issueFieldValues(first:50){nodes{
          ... on IssueFieldDateValue { value field {... on IssueFieldDate {name}} }
          ... on IssueFieldNumberValue { numberValue:value field {... on IssueFieldNumber {name}} }
          ... on IssueFieldTextValue { textValue:value field {... on IssueFieldText {name}} }
          ... on IssueFieldMultiSelectValue { options {name color} field {... on IssueFieldMultiSelect {name}} }
          ... on IssueFieldSingleSelectValue { name color field {... on IssueFieldSingleSelect {name}} }
        }}
      }
    }
  }
}`;

export async function eventIssues(): Promise<EventIssue[]> {
  const result = await github(['graphql','--paginate','-f','query=' + query,'--jq',
    '.data.repository.issues.nodes[] | select(.issueType.name=="Event") | {number,title,url,state,labels:.labels.nodes,fields:[.issueFieldValues.nodes[] | select(.field.name) | {name:.field.name,values:(.options // [{name:((.name // .value // .numberValue // .textValue) | tostring),color}])}],artists:[.labels.nodes[]|select(.color=="0052cc")|.name],date:([.issueFieldValues.nodes[]|select(.field.name=="Start date")|.value][0] // ""),venue:([.issueFieldValues.nodes[]|select(.field.name=="Venue")|.name][0] // ""),city:([.issueFieldValues.nodes[]|select(.field.name=="City")|.name][0] // "")} | @json']);
  return result.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
}
