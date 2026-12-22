// R2 holds encrypted images and the hash of a separate revocation token.
// A reservation grants exactly one write to a generated ID, for five minutes.
const DAY = 86400000;
const LIMIT = 3000028;
const folder = "share/";
const encoder = new TextEncoder();
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
const hash = async token => encode(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))));
const json = (value, status, headers) => Response.json(value, { status, headers });

async function clean(bucket, now) {
  const result = await bucket.list({ prefix: folder, limit: 64, include: ["customMetadata"] });
  const old = result.objects.filter(o => Number(o.customMetadata?.expires) <= now).map(o => o.key);
  if (old.length) await bucket.delete(old);
}

export async function api(request, env, ctx, origin) {
  const { pathname } = new URL(request.url);
  const from = request.headers.get("Origin");
  const headers = new Headers({
    "Cache-Control": "no-store, private", "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow, noarchive", "Vary": "Origin"
  });
  const error = code => json({ error: code }, code, headers);
  const bucket = env.BUCKET;
  const now = Date.now();
  const path = /^\/api\/(save|image|remove)\/([a-z0-9]{6,12}-[\w-]{22})$/.exec(pathname);
  if (!path && pathname !== "/api/reserve") return error(404);
  const action = path ? path[1] : "reserve";
  const key = path && folder + path[2];
  if (action === "image") {
    if (request.method !== "GET") return error(405);
    const file = await bucket.get(key);
    if (!file || file.customMetadata?.state !== "ready") return error(404);
    if (Number(file.customMetadata.expires) <= now) {
      await bucket.delete(key);
      return error(404);
    }
    headers.set("Content-Type","application/octet-stream");
    return new Response(file.body, { headers });
  }
  // Limit browser writes to this editor, its GitHub Pages copy and local files.
  if (![origin, "https://satyabratdhal2024-netizen.github.io", "null"].includes(from)) return error(403);
  headers.set("Access-Control-Allow-Origin", from);
  headers.set("Access-Control-Allow-Methods","POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers","Content-Type, X-Share-Token");
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return error(405);
  const token = request.headers.get("X-Share-Token");
  if (!token || !/^[\w-]{43}$/.test(token)) return error(403);
  const owner = await hash(token);
  if (action === "reserve") {
    // No public listing route. Bound the number of new images per UTC day.
    const today = (Math.floor(now / DAY) * DAY).toString(36);
    const recent = await bucket.list({ prefix: folder, startAfter: folder + today, limit: 100 });
    ctx.waitUntil(clean(bucket, now).catch(() => {}));
    if (recent.objects.length >= 100) return error(429);
    const id = now.toString(36) + "-" + encode(crypto.getRandomValues(new Uint8Array(16)));
    const entry = await bucket.put(folder + id, "pending", {
      onlyIf: { etagDoesNotMatch: "*" },
      customMetadata: { owner, state: "pending", expires: String(now + 300000) }
    });
    return entry ? json({ id }, 201, headers) : error(409);
  }
  const previous = await bucket.head(key);
  if (!previous) return action === "remove" ? json({ removed: true }, 200, headers) : error(404);
  if (previous.customMetadata.owner !== owner) return error(403);
  if (action === "remove") {
    await bucket.delete(key);
    return json({ removed: true }, 200, headers);
  }
  if (previous.customMetadata.state !== "pending" || Number(previous.customMetadata.expires) <= now) return error(409);
  const size = Number(request.headers.get("Content-Length"));
  if (size < 40 || size > LIMIT || !Number.isInteger(size)) return error(413);
  const data = await request.arrayBuffer();
  if (data.byteLength !== size) return error(400);
  const expires = now + 30 * DAY;
  const stored = await bucket.put(key, data, {
    onlyIf: { etagMatches: previous.etag },
    customMetadata: { owner, state: "ready", expires: String(expires) }
  });
  return stored ? json({ expires }, 201, headers) : error(409);
}
