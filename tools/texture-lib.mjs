export const WIDTH = { "2k": 2048, "4k": 4096, "8k": 8192 };

export function sourcesOf(spec) {
  const listed = [{ url: spec.url, sha256: spec.sha256 }, ...(spec.fallbacks ?? []).map((f) => (typeof f === "string" ? { url: f } : f))];
  const seen = new Set();
  return listed
    .filter((s) => s.url && !seen.has(s.url) && seen.add(s.url))
    .map((s) => ({ url: s.url, sha256: /^[a-f0-9]{64}$/i.test(s.sha256) ? s.sha256.toLowerCase() : null }));
}

export function usableSources(spec, requireSha) {
  const all = sourcesOf(spec);
  return requireSha ? all.filter((s) => s.sha256) : all;
}

export function unpinned(catalog, only) {
  const out = [];
  for (const [id, src] of Object.entries(catalog)) {
    if (only && !only.includes(id)) continue;
    for (const [slot, spec] of Object.entries(src.slots)) {
      const all = sourcesOf(spec);
      if (all.length && !all.some((s) => s.sha256)) out.push(`${id} ${slot}`);
    }
  }
  return out;
}

export function fitsTier(sourceWidth, tier) {
  return sourceWidth >= WIDTH[tier];
}
