"use strict";
/**
 * Fixed-window rate limiter (issue #55).
 *
 * Default: per-instance in-memory buckets (the original behavior,
 * unchanged for the JSON store adapter / single-instance deploys).
 *
 * Shared: when a `sharedHit(bucketId, limit, windowMs, now)` backend
 * is supplied (the SQLite store adapter provides one backed by a
 * rate_limits table, same pattern as mcp_approvals), every instance
 * sharing that database counts against the same buckets, so limits
 * hold across instances instead of multiplying per instance.
 * Each hit is one bounded row upsert — never a whole-store rewrite.
 *
 * Semantics (both backends, identical): the window starts at the
 * first hit; every hit increments, including rejected ones; returns
 * 0 when allowed, otherwise retry-after seconds (>= 1).
 * A shared-backend failure falls back to the in-memory bucket for
 * that hit rather than failing the request open or closed outright:
 * the in-memory count still bounds abuse from this instance.
 */
function createRateLimiter(options = {}) {
  const sharedHit = typeof options.sharedHit === "function" ? options.sharedHit : null;
  const buckets = new Map();
  function memoryHit(id, limit, windowMs, now) {
    let bucket = buckets.get(id);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(id, bucket);
    }
    bucket.count += 1;
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now >= v.resetAt) buckets.delete(k);
      while (buckets.size > 20000) buckets.delete(buckets.keys().next().value);
    }
    return bucket.count <= limit ? 0 : Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  }
  function hit(id, limit, windowMs, now = Date.now()) {
    if (sharedHit) {
      try {
        return sharedHit(id, limit, windowMs, now);
      } catch {
        // Shared store unavailable (locked/corrupt): bound this
        // instance in memory instead of dropping the limit.
      }
    }
    return memoryHit(id, limit, windowMs, now);
  }
  return { hit, shared: Boolean(sharedHit) };
}
module.exports = { createRateLimiter };
