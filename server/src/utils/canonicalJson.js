// Produces deterministic JSON serialization so approval hashes and integrity hashes
// are stable regardless of object key insertion order.
function canonicalize(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(canonicalize);
  const sorted = {};
  for (const key of Object.keys(value).sort()) {
    if (value[key] !== undefined) {
      sorted[key] = canonicalize(value[key]);
    }
  }
  return sorted;
}

function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

module.exports = { canonicalize, canonicalJson };
