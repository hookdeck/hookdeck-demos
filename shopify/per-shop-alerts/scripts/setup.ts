/**
 * Creates the Hookdeck side of the demo. Safe to run again: PUT /connections and PUT /sources match by
 * name and update what an earlier run created.
 *
 * In the project of HOOKDECK_API_KEY, through the Hookdeck API:
 *   source shopify-per-shop-alerts (type SHOPIFY, verified with the app's client secret)
 *     -> connection price-alerts -> CLI destination /alerts/price   (only header shopify-handle: price_alerts)
 *     -> connection order-alerts -> CLI destination /alerts/order   (only header shopify-handle: order_alerts)
 *
 * Writes HOOKDECK_SOURCE_URL to .env. The app puts that URL in every subscription it sets on a shop.
 */
import "dotenv/config";
import { hookdeck, requireHookdeckApiKey } from "./hookdeck-api";
import { writeEnv } from "./env-file";

const SOURCE = "shopify-per-shop-alerts";

const CONNECTIONS = [
  { name: "price-alerts", handle: "price_alerts", destination: "local-price-alerts", path: "/alerts/price" },
  { name: "order-alerts", handle: "order_alerts", destination: "local-order-alerts", path: "/alerts/order" },
];

function rules(handle: string) {
  return [
    // Each connection takes one feature's deliveries: Shopify sends the subscription's handle in this header.
    { type: "filter", headers: { "shopify-handle": handle } },
    // Shopify can send a delivery more than once. The same Shopify-Webhook-Id inside an hour is a repeat.
    { type: "deduplicate", window: 3600000, include_fields: ["headers.shopify-webhook-id"] },
    // Production would use a longer interval (and more attempts). Short here so a retry shows up quickly.
    { type: "retry", strategy: "exponential", count: 4, interval: 10000 },
  ];
}

async function main() {
  requireHookdeckApiKey();
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret || secret.startsWith("your_")) {
    console.error("SHOPIFY_API_SECRET is not set. Add the app's client secret to .env (Partner Dashboard -> your app -> Client credentials).");
    process.exit(1);
  }

  for (const c of CONNECTIONS) {
    const connection = await hookdeck("PUT", "/connections", {
      name: c.name,
      source: { name: SOURCE, type: "SHOPIFY" },
      destination: { name: c.destination, type: "CLI", config: { path: c.path } },
      rules: rules(c.handle),
    });
    if (connection.destination.name !== c.destination) {
      console.error(`Connection ${c.name} points at destination ${connection.destination.name}, not ${c.destination}.`);
      console.error(`A connection's destination can't be changed. Delete connection ${connection.id} in the dashboard and run setup again.`);
      process.exit(1);
    }
    console.log(`Connection ${c.name}: header shopify-handle=${c.handle} -> ${c.path}`);
  }

  // Event Gateway verifies Shopify's HMAC with the app's client secret before anything is delivered.
  const source = await hookdeck("PUT", "/sources", {
    name: SOURCE,
    type: "SHOPIFY",
    config: { auth: { webhook_secret_key: secret } },
  });
  // GET /sources redacts the secret, so check the flag the API reports instead.
  const check = (await hookdeck("GET", `/sources?name=${SOURCE}`)).models[0];
  console.log(`Source ${SOURCE}: ${source.url} (verification: ${check?.authenticated ? "authenticated" : "NOT authenticated"})`);
  if (!check?.authenticated) process.exit(1);

  writeEnv({ HOOKDECK_SOURCE_URL: source.url });
  console.log("\nNext:\n  npm run listen\n  npm run handler\n  npm run dev   (then turn alerts on in the app)");
}

main().catch((error: any) => {
  console.error("Setup failed:", error.message);
  process.exit(1);
});
