import assert from "node:assert/strict";
import test from "node:test";

test("published team origin and Google callback use the custom domain", async () => {
  const previousApp = process.env.CURSOR_APP_ID;
  const previousVendor = process.env.COOPAI_VENDOR_ORIGIN;
  const previousCustomer = process.env.COOPAI_CUSTOMER_ORIGIN;
  process.env.CURSOR_APP_ID = "app_test_published";
  delete process.env.COOPAI_VENDOR_ORIGIN;
  delete process.env.COOPAI_CUSTOMER_ORIGIN;
  const origin = await import("../lib/origin");
  assert.equal(origin.PUBLISHED_VENDOR_ORIGIN, "https://customers.coopai.space");
  assert.equal(origin.PUBLISHED_APP_ORIGIN, "https://app.coopai.space");
  assert.equal(origin.vendorOrigin(), "https://customers.coopai.space");
  assert.equal(origin.customerOrigin(), "https://app.coopai.space");
  assert.equal(`${origin.vendorOrigin()}/api/google/callback`, "https://customers.coopai.space/api/google/callback");
  if (previousApp) process.env.CURSOR_APP_ID = previousApp;
  else delete process.env.CURSOR_APP_ID;
  if (previousVendor) process.env.COOPAI_VENDOR_ORIGIN = previousVendor;
  else delete process.env.COOPAI_VENDOR_ORIGIN;
  if (previousCustomer) process.env.COOPAI_CUSTOMER_ORIGIN = previousCustomer;
  else delete process.env.COOPAI_CUSTOMER_ORIGIN;
});

test("COOPAI_VENDOR_ORIGIN and COOPAI_CUSTOMER_ORIGIN override the published constants", async () => {
  const previousApp = process.env.CURSOR_APP_ID;
  const previousVendor = process.env.COOPAI_VENDOR_ORIGIN;
  const previousCustomer = process.env.COOPAI_CUSTOMER_ORIGIN;
  process.env.CURSOR_APP_ID = "app_test_published";
  process.env.COOPAI_VENDOR_ORIGIN = "https://team.example/";
  process.env.COOPAI_CUSTOMER_ORIGIN = "https://app.example/";
  const origin = await import("../lib/origin");
  assert.equal(origin.vendorOrigin(), "https://team.example");
  assert.equal(origin.customerOrigin(), "https://app.example");
  if (previousApp) process.env.CURSOR_APP_ID = previousApp;
  else delete process.env.CURSOR_APP_ID;
  if (previousVendor) process.env.COOPAI_VENDOR_ORIGIN = previousVendor;
  else delete process.env.COOPAI_VENDOR_ORIGIN;
  if (previousCustomer) process.env.COOPAI_CUSTOMER_ORIGIN = previousCustomer;
  else delete process.env.COOPAI_CUSTOMER_ORIGIN;
});

test("team site server actions allow the custom domain and the previous grok.bot host", async () => {
  const origin = await import("../lib/origin");
  const nextConfig = (await import("../next.config")).default;
  const allowed = nextConfig.experimental?.serverActions?.allowedOrigins ?? [];
  assert.deepEqual(allowed, [...origin.SERVER_ACTION_ALLOWED_ORIGINS]);
  assert.equal(allowed.includes("customers.coopai.space"), true);
  assert.equal(allowed.includes("coopai-customers.apps.grok.bot"), true);
});
