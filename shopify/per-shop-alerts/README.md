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

**Protected customer data for order alerts.** The `Order` topic needs access to protected customer data. In the Dev Dashboard, open your app, then Settings, then Protected customer data (under Access requests), and set Level 1 with the reason "App functionality". Without it Shopify still delivers every order, but with `{"order":null}`, and the filter doesn't apply. Product alerts don't need it.

## Setup

1. Get the demo and install:

   ```bash
   npx giget@latest gh:hookdeck/hookdeck-demos/shopify/per-shop-alerts per-shop-alerts
   cd per-shop-alerts && npm install
   ```

2. Link the app. Copy `shopify.app.toml.example` to `shopify.app.toml` and set `client_id` to your app's client ID (`shopify.app.toml` is gitignored, so the ID stays out of git). If the app already exists, also set its `name` and `handle` to match. Add `dev_store_url = "<shop>.myshopify.com"` under `[build]` to skip the store prompt. Then `shopify app dev` fills in the URLs.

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

`npm run dev` opens a tunnel for the app's admin page (Shopify's CLI uses Cloudflare by default). Alerts don't go through it: Shopify sends the events to the Event Gateway source, and `npm run listen` brings them to the handler. If the CLI asks interactively for a localhost certificate, start your own tunnel and pass it: `npm run dev -- --tunnel-url https://<tunnel-host>:3999`.

The handler binds to `127.0.0.1`. Set `HOST` in the shell to change it, and `PORT` (default 3000) to move it; set the same `PORT` for `npm run listen`. Don't put `HOST` or `PORT` in `.env`: `shopify app dev` passes both on to the app server.

1. **Turn on price alerts.** Open the app in the store admin, choose Alerts, enter a tag such as `price-watch` and press Turn on.
2. **Price filter.** Change a variant's price on a product without the tag: nothing is delivered. Add the tag and change the price again: the handler prints a line such as `price_alerts hookdeck-dev.myshopify.com product "..." variant "..." price 19.99`.
3. **Order alerts.** Turn on order alerts with an amount of `50`. Create a test order for $10, which Shopify filters out, then one for $75, which the handler prints as `order_alerts <shop> order #1016 total 75.0 USD`. The comparison is numeric: an order of $100 is delivered too. Cancel the test orders afterwards.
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

Event Gateway drops a repeat of the same `Shopify-Webhook-Id` inside an hour: a second request with the same body and headers is recorded as verified, creates no event and is counted as ignored. A retry of an event, from the dashboard or `POST /events/<id>/retry`, is not a new request, so the rule doesn't apply. The handler also skips a repeated ID, which covers that retry and a restart of the Event Gateway side, and prints `SKIPPED  /alerts/price repeat of <id>`. The handler's list lives in memory, so a restart of the handler forgets it.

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

- **Uninstalling removes the shop's subscriptions.** The template's `app/uninstalled` handler deletes the shop's sessions, and Shopify deletes every subscription the app set on that shop through the Admin API. After a reinstall `listEnabledAlerts` returns nothing and the Alerts page shows every alert off, so the merchant turns them on again.
- **A dev store approves scopes for you.** `shopify app dev` reports the scopes as auto-granted, so adding `read_orders` and `write_orders` needs no approval click on a development store.
- `scripts/hookdeck-*.ts` and `src/hookdeck-signature.ts` are copies of the pieces in `_shared/`; edit them there and run `npm run sync-shared` from the repo root.
