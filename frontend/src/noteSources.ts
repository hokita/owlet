interface Sourced {
  source: 'app' | 'api'
}

export interface SourceSummary {
  line: string | null
  perRow: boolean
}

function countFromAgent(items: Sourced[]) {
  const fromAgent = items.filter((item) => item.source === 'api').length
  return { total: items.length, fromAgent, mixed: fromAgent > 0 && fromAgent < items.length }
}

export function describeNoteSources(notes: Sourced[]): SourceSummary {
  const { total, fromAgent, mixed } = countFromAgent(notes)
  if (total === 0) return { line: null, perRow: false }
  const count = `${total} ${total === 1 ? 'note' : 'notes'} this month`
  if (fromAgent === 0) return { line: count, perRow: false }
  if (!mixed) {
    const all = total === 1 ? 'added by your agent' : 'all added by your agent'
    return { line: `${count}, ${all}`, perRow: false }
  }
  return { line: `${count}, ${fromAgent} added by your agent`, perRow: true }
}

export function describeGoalSources(goals: Sourced[]): SourceSummary {
  const { total, fromAgent, mixed } = countFromAgent(goals)
  if (total === 0 || fromAgent < total) return { line: null, perRow: mixed }
  return {
    line: total === 1 ? 'Added by your agent' : `All ${total} added by your agent`,
    perRow: false,
  }
}
