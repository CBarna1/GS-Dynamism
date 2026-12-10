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
  const request = async (method, path, { token, body } = {}) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON (e.g. CSV) */ }
    return { status: res.status, json, text, headers: res.headers };
  };
  const close = () => new Promise((r) => {
    server.closeAllConnections();
    server.close(r);
  });
  return { request, close };
}

const tokenFor = (payload) => jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '1h' });

module.exports = { startApp, tokenFor };
