import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const projectId = 'PVT_kwHOADQv2M4Bto45'
const yearField = 'Veranstaltungsjahr'

function graphql(query, variables = {}) {
  const response = execFileSync('gh', ['api', 'graphql', '--input', '-'], {
    input: JSON.stringify({ query, variables }),
    encoding: 'utf8',
  })
  const { data, errors } = JSON.parse(response)
  if (errors?.length) throw new Error(errors.map(({ message }) => message).join('\n'))
  return data
}

function readPages(query, connection) {
  const nodes = []
  let cursor = null
  do {
    const page = connection(graphql(query, { cursor }))
    nodes.push(...page.nodes)
    cursor = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null
  } while (cursor)
  return nodes
}

const issues = readPages(`
  query ($cursor: String) {
    repository(owner: "hfanieng", name: "mysteryland") {
      issues(first: 50, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes { id number issueType { name } issueFieldValues(first: 25) {
          nodes { ... on IssueFieldDateValue { value field { ... on IssueFieldDate { name } } } }
        } }
      }
    }
  }
`, data => data.repository.issues).filter(issue => issue.issueType?.name === 'Event')

const wanted = issues.map(issue => {
  const date = issue.issueFieldValues.nodes.find(value => value.field?.name === 'Start date')?.value
  return { ...issue, date, year: date?.slice(0, 4) ?? null }
})

const { node: { field, formatField } } = graphql(`
  query ($project: ID!, $name: String!) {
    node(id: $project) { ... on ProjectV2 {
      field(name: $name) { ... on ProjectV2SingleSelectField { id options { id name color description } } }
      formatField: field(name: "Eventformat") { ... on ProjectV2SingleSelectField { id options { id name } } }
    } }
  }
`, { project: projectId, name: yearField })

if (!field?.id) throw new Error(`Project-Feld fehlt: ${yearField}`)
if (!formatField?.id) throw new Error('Project-Feld fehlt: Eventformat')

let options = field.options
const existingYears = new Set(options.map(option => option.name))
const newYears = [...new Set(wanted.map(issue => issue.year))].filter(year => year && !existingYears.has(year))

if (newYears.length) {
  const { updateProjectV2Field } = graphql(`
    mutation ($field: ID!, $options: [ProjectV2SingleSelectFieldOptionInput!]!) {
      updateProjectV2Field(input: { fieldId: $field, singleSelectOptions: $options }) {
        projectV2Field { ... on ProjectV2SingleSelectField { options { id name } } }
      }
    }
  `, {
    field: field.id,
    options: [...options, ...newYears.map(name => ({ name, color: 'GRAY', description: '' }))]
      .sort((a, b) => a.name.localeCompare(b.name)),
  })
  options = updateProjectV2Field.projectV2Field.options
}

const items = readPages(`
  query ($cursor: String) {
    node(id: "${projectId}") { ... on ProjectV2 {
      items(first: 50, after: $cursor) {
        pageInfo { hasNextPage endCursor }
        nodes {
          id
          content { ... on Issue { id } }
          fieldValueByName(name: "${yearField}") {
            ... on ProjectV2ItemFieldSingleSelectValue { optionId }
          }
          format: fieldValueByName(name: "Eventformat") {
            ... on ProjectV2ItemFieldSingleSelectValue { optionId }
          }
        }
      }
    } }
  }
`, data => data.node.items)

const itemsByIssue = new Map(items.filter(item => item.content?.id).map(item => [item.content.id, item]))
const optionByYear = new Map(options.map(({ name, id }) => [name, id]))
const optionByFormat = new Map(formatField.options.map(({ name, id }) => [name, id]))
const eventsPerDate = new Map()
for (const { date } of wanted) {
  if (date) eventsPerDate.set(date, (eventsPerDate.get(date) ?? 0) + 1)
}

function pageFormat({ date, year }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || eventsPerDate.get(date) !== 1) return null
  let page
  try {
    page = readFileSync(new URL(`../src/content/docs/events/${year}/${date}.mdx`, import.meta.url), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  return page.split(/^---\s*$/m, 3)[1]?.match(/^category:\s*["']?(Konzert|Festival)["']?\s*$/m)?.[1] ?? null
}

const setSelection = `
  mutation ($project: ID!, $field: ID!, $item: ID!, $option: String!) {
    updateProjectV2ItemFieldValue(input: {
      projectId: $project, fieldId: $field, itemId: $item, value: { singleSelectOptionId: $option }
    }) { projectV2Item { id } }
  }
`
let added = 0
let updated = 0
let formatsUpdated = 0

for (const issue of wanted) {
  let item = itemsByIssue.get(issue.id)
  if (!item) {
    const { addProjectV2ItemById } = graphql(`
      mutation ($project: ID!, $issue: ID!) {
        addProjectV2ItemById(input: { projectId: $project, contentId: $issue }) { item { id } }
      }
    `, { project: projectId, issue: issue.id })
    item = addProjectV2ItemById.item
    added++
  }

  const current = item.fieldValueByName?.optionId ?? null
  const desired = issue.year ? optionByYear.get(issue.year) : null
  if (desired === undefined) throw new Error(`Keine Jahresoption für #${issue.number}: ${issue.year}`)

  const variables = { project: projectId, item: item.id }
  if (current !== desired) {
    if (desired) {
      graphql(setSelection, { ...variables, field: field.id, option: desired })
    } else {
      graphql(`
        mutation ($project: ID!, $field: ID!, $item: ID!) {
          clearProjectV2ItemFieldValue(input: { projectId: $project, fieldId: $field, itemId: $item }) {
            projectV2Item { id }
          }
        }
      `, { ...variables, field: field.id })
    }
    updated++
  }

  const format = optionByFormat.get(pageFormat(issue))
  if (format && format !== item.format?.optionId) {
    graphql(setSelection, { ...variables, field: formatField.id, option: format })
    formatsUpdated++
  }
}

console.log(`${wanted.length} Event-Issues geprüft, ${added} hinzugefügt, ${updated} Jahreswerte und ${formatsUpdated} Eventformate aktualisiert.`)
