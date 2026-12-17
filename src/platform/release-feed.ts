// Shared by the static installer and the student menu. All executable bytes
// come from one fixed HTTPS origin. A manifest can never supply a URL.
export const channel = 'https://xyxjxyxj11-stack.github.io/wph11-physics-tower/';
export type Release = {
  version: string;
  sha256: { 'app.js': string; 'index.html': string };
};
export const validTag = /^v(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
export const validHash = /^[a-f0-9]{64}$/;
export const maxBytes = 24 * 1024 * 1024;
export const compare = (a: string, b: string) => {
  const x = a.slice(1).split('.').map(Number);
  const y = b.slice(1).split('.').map(Number);
  return x[0]! - y[0]! || x[1]! - y[1]! || x[2]! - y[2]!;
};
export const sha = async (bytes: BufferSource) =>
  Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
    n.toString(16).padStart(2, '0'),
  ).join('');

export async function deadline<T>(operation: Promise<T>, ms: number, stop?: () => void): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(Error('timeout'));
      stop?.();
    }, ms);
  });
  try {
    return await Promise.race([operation, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function readBounded(response: Response, limit: number) {
  if (!response.ok || Number(response.headers.get('Content-Length')) > limit || !response.body)
    throw Error('bad response');
  const reader = response.body.getReader();
  const blocks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      reader.cancel().catch(() => {});
      throw Error('too large');
    }
    blocks.push(value);
  }
  if (!size) throw Error('empty');
  return new Blob(blocks).arrayBuffer();
}

function get(path: string, limit: number, ms: number) {
  const controller = new AbortController();
  return deadline(
    fetch(channel + 'versions/' + path, {
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
      signal: controller.signal,
    }).then((r) => readBounded(r, limit)),
    ms,
    () => controller.abort(),
  );
}

export function validateHistory(rows: unknown, anchor: Release, current: string): Release {
  if (!Array.isArray(rows) || !rows.length) throw Error('invalid history');
  let previous = '';
  let pinned = false;
  let present = false;
  const files = ['app.js', 'index.html'] as const;
  for (const row of rows) {
    if (
      typeof row?.version !== 'string' ||
      !validTag.test(row.version) ||
      (previous && compare(row.version, previous) <= 0) ||
      files.some((file) => typeof row.sha256?.[file] !== 'string' || !validHash.test(row.sha256[file]))
    )
      throw Error('invalid release');
    previous = row.version;
    if (row.version === anchor.version)
      pinned = files.every((file) => row.sha256[file] === anchor.sha256[file]);
    if (row.version === current) present = true;
  }
  if (!pinned || !present) throw Error('wrong project or stale history');
  return rows[rows.length - 1];
}

export async function latestRelease(anchor: Release, current = anchor.version) {
  const bytes = await get('history.json?check=' + Date.now(), 1024 * 1024, 2700);
  return validateHistory(JSON.parse(new TextDecoder().decode(bytes)), anchor, current);
}

export async function compatibleShell(next: Release, template: string) {
  const expected = template.replace('__TOWER_VERSION__', next.version.slice(1));
  return (await sha(new TextEncoder().encode(expected))) === next.sha256['index.html'];
}

export async function verifiedBundle(next: Release) {
  if (!validTag.test(next.version)) throw Error('invalid version');
  const bytes = await get(next.version + '/app.js', maxBytes, 12000);
  const hash = await sha(bytes);
  if (hash !== next.sha256['app.js']) throw Error('bad hash');
  return { version: next.version, source: 'update', hash, bytes };
}
