// Shared helpers: start the real Express app on a free port and call it like the website does.
export const TEST_ADMIN = { email: "tester@mealflow.test", password: "test-password-123" };

export async function startApi() {
  const { app } = await import("../src/app.js");
  const { prisma } = await import("../src/lib/prisma.js");
  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  let token = null;
  let binToken = null;

  async function call(method, url, body, { raw = false } = {}) {
    const res = await fetch(base + url, {
      method,
      headers: {
        "content-type": "application/json",
        ...(token && { authorization: `Bearer ${token}` }),
        ...(binToken && { "x-recycle-bin-token": binToken }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (raw) return res;
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }

  async function login() {
    const r = await call("POST", "/auth/login", TEST_ADMIN);
    if (r.status !== 200) throw new Error(`Test login failed: ${JSON.stringify(r.body)}`);
    token = r.body.token;
  }

  async function close() {
    await new Promise((resolve) => server.close(resolve));
    await prisma.$disconnect();
  }

  return { base, token: () => token, call, login, close, prisma, setToken: (t) => (token = t), setBinToken: (t) => (binToken = t) };
}

// A short unique suffix so names never clash between tests
export const uid = () => Math.random().toString(36).slice(2, 8);
