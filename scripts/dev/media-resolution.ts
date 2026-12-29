export interface Conflict {
  existing: boolean;
  replacements: { target: string; motif?: string }[];
  slots: string[];
  occupied?: string[];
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
  // The server provides both the free seconds and all originals in between.
  // Merge overlapping ranges so each original participates exactly once.
  const available = new Set<string>();
  const originals = new Set<string>();
  for (const original of groups.keys()) {
    const conflict = files.find(file => file.target === original && file.conflict)?.conflict;
    if (!conflict || conflict.existing) originals.add(original);
    for (const target of conflict?.slots ?? [original]) available.add(target);
    for (const target of conflict?.occupied ?? []) {
      originals.add(target);
      available.add(target);
    }
  }

  for (const original of originals) if (!groups.has(original)) groups.set(original, []);
  const steps: Step[] = [];
  const slots = [...available].sort();
  for (const original of [...groups.keys()].sort()) {
    const group = groups.get(original)!;
    const replacements = group.filter(item => item.action === 'replace');
    if (replacements.length > 1) throw new Error('Pro Bestandsbild ist nur eine neue Version möglich.');
    const ordered: Pick<Step, 'name' | 'action'>[] = [
      ...group.filter(item => item.action === 'before'),
      ...(originals.has(original) ? [replacements[0] ?? { name: 'Bestand', action: 'keep' as const }] : []),
      ...group.filter(item => item.action === 'after'),
    ];
    const day = original.split('_')[0];
    const extension = original.slice(original.lastIndexOf('.'));
    for (const { name, action } of ordered) {
      const index = slots.findIndex(slot => slot >= original && slot.startsWith(day + '_'));
      if (index < 0) throw new Error('Keine freie Sortierzeit mehr an diesem Tag.');
      const [slot] = slots.splice(index, 1);
      const target = slot.slice(0, slot.lastIndexOf('.')) + extension;
      if (action !== 'keep' || target !== original || group.length) steps.push({ name, action, original, target });
    }
  }
  return steps.sort((a, b) => a.target.localeCompare(b.target));
}
