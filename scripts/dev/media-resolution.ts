export interface Conflict {
  existing: boolean;
  slots: string[];
}

interface Candidate {
  name: string;
  target?: string;
  conflict?: Conflict;
}

export type Decision = { name: string; action: 'before' | 'replace' | 'after' };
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
    const group = groups.get(file.target) ?? [];
    group.push(decision);
    groups.set(file.target, group);
  }
  const steps: Step[] = [];
  for (const [original, group] of groups) {
    const { slots, existing } = files.find(file => file.target === original && file.conflict)!.conflict!;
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
