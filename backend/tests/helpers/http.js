const express = require('express');
const jwt = require('jsonwebtoken');

/** Starts an Express app with `mount(app)` on a random port; returns { request, close }. */
async function startApp(mount) {
  const app = express();
  app.use(express.json());
  mount(app);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  /** `file: { field, name, bytes }` sends multipart form data instead of JSON, with `fields` as text parts. */
  const request = async (method, path, { token, body, file, fields } = {}) => {
    const auth = token ? { Authorization: `Bearer ${token}` } : {};
    let init = { method, headers: { 'Content-Type': 'application/json', ...auth }, body: body ? JSON.stringify(body) : undefined };
    if (file) {
      const form = new FormData();
      for (const [k, v] of Object.entries(fields || {})) form.append(k, String(v));
      form.append(file.field || 'file', new Blob([file.bytes]), file.name);
      init = { method, headers: auth, body: form };
    }
    const res = await fetch(base + path, init);
    const buffer = Buffer.from(await res.arrayBuffer());
    const text = buffer.toString('utf8');
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON (e.g. CSV) */ }
    return { status: res.status, json, text, buffer, headers: res.headers };
  };
  const close = () => new Promise((r) => {
    server.closeAllConnections();
    server.close(r);
  });
  return { request, close };
}

const tokenFor = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });

module.exports = { startApp, tokenFor };
