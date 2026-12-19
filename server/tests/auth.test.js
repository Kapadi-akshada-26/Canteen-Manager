import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApi, TEST_ADMIN } from "./helpers.js";

let api;
before(async () => (api = await startApi()));
after(() => api.close());

test("health check reports the database as connected", async () => {
  const r = await api.call("GET", "/health");
  assert.equal(r.status, 200);
  assert.equal(r.body.database, "connected");
});

test("protected routes need a login", async () => {
  for (const url of ["/companies", "/orders", "/invoices", "/payments", "/dashboard", "/settings"]) {
    const r = await api.call("GET", url);
    assert.equal(r.status, 401, url);
  }
});

test("a bad token is refused", async () => {
  api.setToken("not-a-real-token");
  const r = await api.call("GET", "/auth/me");
  api.setToken(null);
  assert.equal(r.status, 401);
});

test("wrong password is refused without saying which part was wrong", async () => {
  const r = await api.call("POST", "/auth/login", { email: TEST_ADMIN.email, password: "wrong-password" });
  assert.equal(r.status, 401);
  assert.doesNotMatch(r.body.message, /password is wrong|no such user/i);
});

test("login returns a token that works for /auth/me", async () => {
  const r = await api.call("POST", "/auth/login", { email: TEST_ADMIN.email.toUpperCase(), password: TEST_ADMIN.password });
  assert.equal(r.status, 200);
  assert.ok(r.body.token);
  assert.equal(r.body.admin.passwordHash, undefined, "password hash must never be sent");
  api.setToken(r.body.token);
  const me = await api.call("GET", "/auth/me");
  assert.equal(me.status, 200);
  assert.equal(me.body.admin.email, TEST_ADMIN.email);
});

test("login validation errors are field-level", async () => {
  const r = await api.call("POST", "/auth/login", { email: "not-an-email", password: "" });
  assert.equal(r.status, 400);
  assert.ok(r.body.details.some((d) => d.field === "email"));
});

test("after 10 failed logins the 11th is blocked for 15 minutes", async () => {
  const email = "someone-else@mealflow.test";
  for (let i = 0; i < 10; i++) {
    const r = await api.call("POST", "/auth/login", { email, password: `guess-${i}` });
    assert.equal(r.status, 401);
  }
  const blocked = await api.call("POST", "/auth/login", { email, password: "guess-final" });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  // The real admin is not locked out by someone guessing another email
  const ok = await api.call("POST", "/auth/login", TEST_ADMIN);
  assert.equal(ok.status, 200);
});

test("unknown API routes return JSON 404", async () => {
  const r = await api.call("GET", "/does-not-exist");
  assert.equal(r.status, 404);
  assert.match(r.body.message, /Route not found/);
});
