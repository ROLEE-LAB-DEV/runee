export function resolveRunnerType(ctx) {
  for (const name of ['runnerType', 'runnerTitle']) {
    try {
      const entry = ctx?.[name];
      const value = typeof entry === 'function' ? entry.call(ctx) : entry;
      const labels = typeof value === 'string' ? [value] : [value?.label, value?.title];
      const label = labels.find(item => typeof item === 'string' && item.trim());
      if (label) return label;
    } catch {
      // A provider that is unavailable can still have a working fallback.
    }
  }
  return null;
}

export function shortenRunnerType(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const characters = Array.from(value);
  return characters.length > 12 ? characters.slice(0, 11).join('') + '…' : value;
}
