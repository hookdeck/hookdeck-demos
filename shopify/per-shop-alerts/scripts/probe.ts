/**
 * Proves Event Gateway verifies Shopify's signature on the shop-alerts source: a request signed with
 * the app's client secret is recorded as verified, and a badly signed one is rejected with
 * rejection_cause VERIFICATION_FAILED and no event. Both come from the request records in the
 * Hookdeck API, not from the HTTP status, which depends on the source type.
 *
 * The test requests carry the handle `probe`, so no connection's filter lets them through to your handler.
 *
 * Usage: npm run probe
 */
import "dotenv/config";
import * as crypto from "crypto";
import { hookdeck } from "./hookdeck-api";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function findRequest(source_id: string, marker: string): Promise<any> {
  const list = await hookdeck("GET", `/requests?source_id=${source_id}&limit=20`);
  for (const summary of list.models) {
    const detail = await hookdeck("GET", `/requests/${summary.id}`);
    if (detail.data?.body?.probe === marker) return detail;
  }
  return undefined;
}

async function main() {
  const secret = process.env.SHOPIFY_API_SECRET;
  const url = process.env.HOOKDECK_SOURCE_URL;
  if (!secret || !url) {
    console.error("SHOPIFY_API_SECRET and HOOKDECK_SOURCE_URL must be set in .env (run npm run setup).");
    process.exit(1);
  }
  const source = (await hookdeck("GET", "/sources?name=shopify-per-shop-alerts")).models[0];
  const hmac = (body: string) => crypto.createHmac("sha256", secret).update(body).digest("base64");

  let all_ok = true;
  for (const [label, good] of [["correctly signed", true], ["badly signed", false]] as const) {
    const marker = `probe-${label.split(" ")[0]}-${crypto.randomBytes(4).toString("hex")}`;
    const body = JSON.stringify({ probe: marker, handle: "probe" });
    const res = await fetch(url, {
      method: "POST",
      body,
      headers: {
        "content-type": "application/json",
        "shopify-handle": "probe",
        "shopify-topic": "Product",
        "shopify-webhook-id": marker,
        "shopify-hmac-sha256": hmac(good ? body : body + "x"),
      },
    });
    let record: any;
    for (let i = 0; i < 8 && !record; i++) {
      await sleep(1500);
      record = await findRequest(source.id, marker);
    }
    const ok = good
      ? record?.verified === true
      : record?.verified === false && record?.rejection_cause === "VERIFICATION_FAILED";
    all_ok = all_ok && ok;
    console.log(`${ok ? "PASS" : "FAIL"}  ${label.padEnd(17)} HTTP ${res.status}, verified=${record?.verified}, rejection_cause=${record?.rejection_cause ?? "none"}`);
  }
  console.log(all_ok ? "\nVerification is ON for the source." : "\nVerification check FAILED.");
  process.exit(all_ok ? 0 : 1);
}

main().catch((error: any) => {
  console.error("Probe failed:", error.message);
  process.exit(1);
});
