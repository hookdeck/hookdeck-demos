/**
 * Receives the alert deliveries from Event Gateway (`npm run listen` forwards them here) and prints one
 * line each.
 *
 *   POST /alerts/price   a variant's price changed on a product with the merchant's tag
 *   POST /alerts/order   an order above the merchant's amount was created
 *
 * Plain Node HTTP, no framework. Event Gateway verified Shopify's signature at the source; this server
 * verifies the `x-hookdeck-signature` Event Gateway adds, so only Event Gateway can call it.
 */
import "dotenv/config";
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import { requireHookdeckSigningSecret, verifyHookdeckSignature } from "./hookdeck-signature";

const secret = requireHookdeckSigningSecret();

/**
 * Shopify can send the same delivery twice, and Event Gateway's deduplicate rule drops repeats of a
 * `Shopify-Webhook-Id` inside its window. This is the second layer: a restart or a replay from the
 * dashboard bypasses the rule, and the handler should still act once. Memory only, so it forgets on
 * restart; a real handler would keep the IDs in a database.
 */
const seen = new Set<string>();

type Payload = {
  handle?: string;
  data?: {
    product?: { title?: string };
    productVariant?: { title?: string; price?: string };
    order?: { name?: string; totalPriceSet?: { shopMoney?: { amount?: string; currencyCode?: string } } };
  };
};

const describe: Record<string, (data: NonNullable<Payload["data"]>) => string> = {
  "/alerts/price": (data) => `product "${data.product?.title}" variant "${data.productVariant?.title}" price ${data.productVariant?.price}`,
  "/alerts/order": (data) => {
    const money = data.order?.totalPriceSet?.shopMoney;
    return `order ${data.order?.name} total ${money?.amount} ${money?.currencyCode}`;
  },
};

function readBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function reply(res: ServerResponse, status: number, text: string): void {
  res.writeHead(status, { "content-type": "text/plain" }).end(text);
}

const header = (req: IncomingMessage, name: string): string | undefined => {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
};

const server = createServer(async (req, res) => {
  const path = (req.url ?? "").split("?")[0];
  if (req.method !== "POST" || !describe[path]) return reply(res, 404, "not found");

  const raw = await readBody(req);
  if (!verifyHookdeckSignature(raw, header(req, "x-hookdeck-signature"), secret, header(req, "x-hookdeck-signature-2"))) {
    console.log(`REJECTED ${path}: bad x-hookdeck-signature`);
    return reply(res, 401, "invalid signature");
  }

  const webhook_id = header(req, "shopify-webhook-id");
  if (webhook_id && seen.has(webhook_id)) {
    console.log(`SKIPPED  ${path} repeat of ${webhook_id}`);
    return reply(res, 200, "duplicate");
  }
  if (webhook_id) seen.add(webhook_id);

  let payload: Payload;
  try {
    payload = JSON.parse(raw.toString("utf8"));
  } catch {
    return reply(res, 400, "invalid JSON");
  }
  const handle = header(req, "shopify-handle") ?? payload.handle;
  const shop = header(req, "shopify-shop-domain");
  console.log(`${handle} ${shop} ${describe[path](payload.data ?? {})}`);
  reply(res, 200, "ok");
});

// Loopback only: `hookdeck listen` runs on this machine. Set HOST=0.0.0.0 to expose it on the network.
const host = process.env.HOST || "127.0.0.1";
const port = Number(process.env.PORT || 3000);
server.listen(port, host, () => console.log(`Alert handler on http://${host}:${port} (price: /alerts/price, order: /alerts/order)`));
