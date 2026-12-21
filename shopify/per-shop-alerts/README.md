# Per-shop alerts: Shopify Events subscriptions that differ for each shop

A Shopify app, built on the [React Router app template](https://github.com/Shopify/shopify-app-template-react-router), where each merchant turns on alerts for their own shop. Each alert is a Shopify Events subscription set on that shop only, with a filter built from the merchant's setting. Shopify drops the events that don't match, and Hookdeck Event Gateway receives, verifies, deduplicates and delivers the rest to your handler.

The tutorial that walks through the code: [Give Each Shop Its Own Shopify Events Subscriptions with Hookdeck](https://hookdeck.com/webhooks/platforms/shopify-events-per-shop-alerts-tutorial).

| Alert | Subscription | Merchant's setting | Shopify's filter |
|-------|--------------|--------------------|------------------|
| `price_alerts` | `Product` `UPDATE`, trigger `product.variants.price` | a product tag | `product.tags:'<tag>'` |
| `order_alerts` | `Order` `CREATE` | a minimum amount | `order.totalPriceSet.shopMoney.amount:><amount>` |

## How it fits together

```
Alerts page / npm run alerts
   -> Admin API eventSubscriptionsSet / eventSubscriptionDelete / eventSubscriptions (version 2027-01)
Shopify (only events that match the shop's filter)
   -> Event Gateway source shopify-per-shop-alerts (verifies Shopify's signature)
        -> connection price-alerts (header shopify-handle = price_alerts) -> /alerts/price
        -> connection order-alerts (header shopify-handle = order_alerts) -> /alerts/order
   -> hookdeck listen -> npm run handler (verifies x-hookdeck-signature)
```

- **Settings live in Shopify.** The app has no table of settings: `listEnabledAlerts` reads each shop's subscriptions and turns every `queryFilter` back into the merchant's setting.
- **Version 2027-01.** Events subscriptions are managed through the Admin API from 2027-01. The app's configured version in `app/shopify.server.ts` stays as the template has it, and `app/alerts.server.ts` passes `apiVersion` on each call.

## Prerequisites

- Node 22 (the template needs 22.20 or later) and the [Shopify CLI](https://shopify.dev/docs/apps/tools/cli/getting-started)
- A Shopify Partner account, an app, and a development store with the app installed
- A [Hookdeck](https://dashboard.hookdeck.com) project

**Protected customer data for order alerts.** The `Order` topic needs access to protected customer data. In the Partner Dashboard, open your app, then API access requests, then Protected customer data access, and request Level 1 with the reason "App functionality". Product alerts don't need it.

## Setup

1. Get the demo and install:

   ```bash
   npx giget@latest gh:hookdeck/hookdeck-demos/shopify/per-shop-alerts per-shop-alerts
   cd per-shop-alerts && npm install
   ```

2. Link the app. Copy `shopify.app.toml.example` to `shopify.app.toml` and set `client_id` to your app's client ID (`shopify.app.toml` is gitignored, so the ID stays out of git). Then `shopify app dev` fills in the URLs.

3. Create `.env` from `.env.example` and fill in the values:

   | Variable | Where it comes from |
   |----------|---------------------|
   | `HOOKDECK_API_KEY` | Hookdeck dashboard, Project settings, Secrets |
   | `HOOKDECK_SIGNING_SECRET` | Same page, Signing secret |
   | `SHOPIFY_API_KEY` | Partner Dashboard, your app, Client credentials, Client ID |
   | `SHOPIFY_API_SECRET` | Same page, Client secret |
   | `SCOPES` | `write_products,read_orders,write_orders`, as in `shopify.app.toml` |
   | `SHOPIFY_APP_URL` | Any URL; only `npm run alerts` reads it. `shopify app dev` sets the real one |
   | `HOOKDECK_SOURCE_URL` | Written by `npm run setup` |

4. Create the Hookdeck source and connections. It's safe to run again, and it writes `HOOKDECK_SOURCE_URL` to `.env` for you:

   ```bash
   npm run setup
   ```

   It creates the source `shopify-per-shop-alerts`, verified with your app's client secret, and checks that it reports `authenticated`. Each connection filters on the `shopify-handle` header, deduplicates on `shopify-webhook-id` (one hour), retries on a short interval, and delivers to a CLI destination.

5. Check that Event Gateway verifies the signature:

   ```bash
   npm run probe
   ```

   A correctly signed request is recorded as verified. A badly signed one is rejected with `rejection_cause` `VERIFICATION_FAILED` and creates no event.

## Try it

Run these in three terminals, from this folder.

```bash
npm run handler   # prints one line per delivery
npm run listen    # hookdeck listen 3000 shopify-per-shop-alerts
npm run dev       # shopify app dev: installs the app on your dev store
```

The handler binds to `127.0.0.1`. Set `HOST` in the shell to change it, and `PORT` (default 3000) to move it; set the same `PORT` for `npm run listen`. Don't put `HOST` or `PORT` in `.env`: `shopify app dev` passes both on to the app server.

1. **Turn on price alerts.** Open the app in the store admin, choose Alerts, enter a tag such as `price-watch` and press Turn on.
2. **Price filter.** Change a variant's price on a product without the tag: nothing is delivered. Add the tag and change the price again: the handler prints a line such as `price_alerts hookdeck-dev.myshopify.com product "..." variant "..." price 19.99`.
3. **Order alerts.** Turn on order alerts with an amount of `50`. Create a test order for $10, which Shopify filters out, then one for $75, which the handler prints.
4. **Turn off.** Press Turn off on the Alerts page. Deliveries for that alert stop.

### From the command line

`npm run alerts` makes the same calls without the page, using the offline session the app stored when the shop installed it:

```bash
npm run alerts -- <shop>.myshopify.com list
npm run alerts -- <shop>.myshopify.com on price_alerts price-watch
npm run alerts -- <shop>.myshopify.com on order_alerts 50
npm run alerts -- <shop>.myshopify.com off price_alerts
```

### Duplicates

Event Gateway drops a repeat of the same `Shopify-Webhook-Id` inside an hour. The handler also skips a repeated ID, which covers a replay from the dashboard after the rule's window or a restart of Event Gateway's side, and prints `SKIPPED`.

## Files

| Path | What it does |
|------|--------------|
| `app/alerts.server.ts` | The two alerts, and `enableAlert`, `disableAlert` and `listEnabledAlerts` |
| `app/routes/app.alerts.tsx` | The Alerts page |
| `scripts/alerts.ts` | The command line for the same functions |
| `scripts/setup.ts` | Creates the source and connections |
| `scripts/probe.ts` | Proves signature verification |
| `src/handler.ts` | The local handler |
| `shopify.app.toml.example` | App config without your client ID |

## Dev notes

- The template's `app/uninstalled` handler deletes the shop's sessions. Subscriptions set through the Admin API are left to Shopify.
- `scripts/hookdeck-*.ts` and `src/hookdeck-signature.ts` are copies of the pieces in `_shared/`; edit them there and run `npm run sync-shared` from the repo root.
