export interface Conflict {
  existing: boolean;
  replacements: { target: string; motif?: string }[];
  slots: string[];
}

interface Candidate {
  name: string;
  target?: string;
  conflict?: Conflict;
}

export type Decision = { name: string; original?: string; action: 'before' | 'replace' | 'after' };
export type Step = { name: string; target: string; action: Decision['action'] | 'keep'; original: string };

// Used by the preview and independently by the server. Never accept a destination from the browser.
export function resolveConflicts(files: Candidate[], decisions: Decision[]) {
  const groups = new Map<string, Decision[]>();
  const seen = new Set<string>();
  for (const decision of decisions) {
    const file = files.find(item => item.name === decision?.name);
    if (!file?.target || !file.conflict || seen.has(file.name)
      || !['before', 'replace', 'after'].includes(decision.action)
      || (!file.conflict.existing && decision.action !== 'after')) {
      throw new Error('Ungültige Konfliktauswahl. Bitte Vorschau aktualisieren.');
    }
    seen.add(file.name);
    let original = file.target;
    if (decision.action === 'replace') {
      const match = file.conflict.replacements.find(item => item.target === decision.original);
      if (!match) throw new Error('Wähle das zu ersetzende Motiv aus dem Bestand.');
      original = match.target;
    }
    const group = groups.get(original) ?? [];
    group.push(decision);
    groups.set(original, group);
  }
  const steps: Step[] = [];
  for (const [original, group] of groups) {
    // A shifted image may have no inbox file at its own sorting time.
    const { slots, existing } = files.find(file => file.target === original && file.conflict)?.conflict
      ?? { slots: [original], existing: true };
    const replacements = group.filter(item => item.action === 'replace');
    if (replacements.length > 1) throw new Error('Pro Bestandsbild ist nur eine neue Version möglich.');
    const ordered = [
      ...group.filter(item => item.action === 'before'),
      ...(existing ? [replacements[0] ?? { name: 'Bestand', action: 'keep' as const }] : []),
      ...group.filter(item => item.action === 'after'),
    ];
    if (ordered.length > slots.length) throw new Error('Keine freie Sortierzeit mehr an diesem Tag.');
    ordered.forEach(({ name, action }, index) => steps.push({ name, action, original, target: slots[index] }));
  }
  return steps.sort((a, b) => a.target.localeCompare(b.target));
}
