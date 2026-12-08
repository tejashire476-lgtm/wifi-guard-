const SENSITIVE_KEY_PATTERN =
  /password|token|secret|authorization|cookie|api[-_]?key|service[-_]?role|private[-_]?key/i;

export function redactSensitiveData(value: unknown, depth = 0): unknown {
  if (depth > 5 || value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    if (value.startsWith('Bearer ')) {
      return 'Bearer [REDACTED]';
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactSensitiveData(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

export function logInfo(message: string, meta?: Record<string, unknown>) {
  const safeMeta = meta ? redactSensitiveData(meta) : undefined;
  console.info(
    JSON.stringify({
      level: 'info',
      timestamp: new Date().toISOString(),
      message,
      ...(safeMeta ? { meta: safeMeta } : {}),
    })
  );
}

export function logWarn(message: string, meta?: Record<string, unknown>) {
  const safeMeta = meta ? redactSensitiveData(meta) : undefined;
  console.warn(
    JSON.stringify({
      level: 'warn',
      timestamp: new Date().toISOString(),
      message,
      ...(safeMeta ? { meta: safeMeta } : {}),
    })
  );
}

export function logError(message: string, meta?: Record<string, unknown>) {
  const safeMeta = meta ? redactSensitiveData(meta) : undefined;
  console.error(
    JSON.stringify({
      level: 'error',
      timestamp: new Date().toISOString(),
      message,
      ...(safeMeta ? { meta: safeMeta } : {}),
    })
  );
}
