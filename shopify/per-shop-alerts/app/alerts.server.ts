/**
 * Per-shop alert subscriptions, managed with the GraphQL Admin API.
 *
 * Each feature is one Shopify Events subscription that exists only on the shops whose merchant turned
 * the feature on. The merchant's setting (a tag, or an amount) lives in the subscription's
 * `queryFilter`, so Shopify drops non-matching events before Hookdeck sees them, and
 * `listEnabledAlerts` reads the setting back from Shopify: this app stores nothing of its own.
 *
 * Events subscriptions are managed through the Admin API from version 2027-01. The app's
 * configured version (shopify.server.ts) can be older, so every call here passes `apiVersion`.
 * The library's ApiVersion enum doesn't list 2027-01 yet, hence the cast.
 */
import type { ApiVersion } from "@shopify/shopify-app-react-router/server";

/** The type of `admin` from `authenticate.admin(request)` and `unauthenticated.admin(shop)`. */
export type AdminClient = {
  graphql: (
    query: string,
    options?: { variables?: Record<string, unknown>; apiVersion?: ApiVersion },
  ) => Promise<Response>;
};

const EVENTS_API_VERSION = "2027-01" as ApiVersion;

export type AlertHandle = "price_alerts" | "order_alerts";

interface AlertFeature {
  title: string;
  /** What the merchant types in, and what it means. */
  setting: { label: string; help: string; placeholder: string };
  topic: string;
  actions: string[];
  triggers?: string[];
  /** The GraphQL query that builds the event payload. The filter's paths start at its root fields. */
  query: string;
  /** Turns the merchant's setting into a Shopify query filter. Throws on a setting it can't use. */
  queryFilter: (setting: string) => string;
  /** The reverse: the merchant's setting from a stored query filter, or null. */
  settingFrom: (query_filter: string) => string | null;
}

export const ALERTS: Record<AlertHandle, AlertFeature> = {
  price_alerts: {
    title: "Price alerts",
    setting: {
      label: "Product tag",
      help: "Alert when the price changes on a product with this tag.",
      placeholder: "price-watch",
    },
    topic: "Product",
    actions: ["UPDATE"],
    triggers: ["product.variants.price"],
    query: `
      query PriceAlert($productId: ID!, $variantsId: ID!) {
        product(id: $productId) { id title tags }
        productVariant(id: $variantsId) { id title price }
      }`,
    queryFilter: (tag) => {
      const value = tag.trim();
      // The tag goes inside quotes in the filter, so quotes and backslashes are refused rather than escaped.
      // Shopify limits a tag to 255 characters.
      if (!value || value.length > 255 || /['"\\\n]/.test(value)) {
        throw new Error("Enter a tag of up to 255 characters, without quotes or backslashes.");
      }
      return `product.tags:'${value}'`;
    },
    settingFrom: (query_filter) => query_filter.match(/^product\.tags:'(.*)'$/)?.[1] ?? null,
  },
  order_alerts: {
    title: "Order alerts",
    setting: {
      label: "Minimum order amount",
      help: "Alert when an order is created with a total above this amount, in the shop's currency.",
      placeholder: "50",
    },
    topic: "Order",
    actions: ["CREATE"],
    query: `
      query OrderAlert($orderId: ID!) {
        order(id: $orderId) {
          id
          name
          totalPriceSet { shopMoney { amount currencyCode } }
        }
      }`,
    queryFilter: (amount) => {
      const value = amount.trim();
      if (!/^\d+(\.\d+)?$/.test(value)) throw new Error("Enter an amount such as 50 or 99.50.");
      return `order.totalPriceSet.shopMoney.amount:>${value}`;
    },
    settingFrom: (query_filter) => query_filter.match(/^order\.totalPriceSet\.shopMoney\.amount:>(.*)$/)?.[1] ?? null,
  },
};

export function isAlertHandle(value: unknown): value is AlertHandle {
  return typeof value === "string" && Object.hasOwn(ALERTS, value);
}

/** Where every subscription delivers: the Hookdeck source URL `npm run setup` writes to .env. */
function sourceUrl(): string {
  const url = process.env.HOOKDECK_SOURCE_URL;
  if (!url) throw new Error("HOOKDECK_SOURCE_URL is not set. Run `npm run setup` and restart the app.");
  return url;
}

async function adminGraphql<T>(admin: AdminClient, query: string, variables?: Record<string, unknown>): Promise<T> {
  const response = await admin.graphql(query, { variables, apiVersion: EVENTS_API_VERSION });
  const body = (await response.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (body.errors?.length) throw new Error(body.errors.map((e) => e.message).join("; "));
  return body.data as T;
}

type UserError = { field?: string[] | null; message: string; code?: string | null };

function throwUserErrors(errors: UserError[]): void {
  if (errors.length) throw new Error(errors.map((e) => `${e.message}${e.code ? ` (${e.code})` : ""}`).join("; "));
}

/**
 * Turns the feature on for this shop, or changes its setting. `eventSubscriptionsSet` matches by
 * handle and replaces the whole subscription, so calling it again is the update.
 */
export async function enableAlert(admin: AdminClient, handle: AlertHandle, setting: string): Promise<void> {
  const feature = ALERTS[handle];
  const data = await adminGraphql<{ eventSubscriptionsSet: { userErrors: UserError[] } }>(
    admin,
    `#graphql
      mutation EventSubscriptionsSet($eventSubscriptions: [EventSubscriptionInput!]!) {
        eventSubscriptionsSet(eventSubscriptions: $eventSubscriptions) {
          eventSubscriptions { handle }
          userErrors { field message code elementIndex }
        }
      }`,
    {
      eventSubscriptions: [
        {
          handle,
          topic: feature.topic,
          actions: feature.actions,
          ...(feature.triggers ? { triggers: feature.triggers } : {}),
          uri: sourceUrl(),
          query: feature.query,
          queryFilter: feature.queryFilter(setting),
        },
      ],
    },
  );
  throwUserErrors(data.eventSubscriptionsSet.userErrors);
}

/**
 * Turns the feature off for this shop. A handle that isn't set comes back from Shopify as a `NOT_FOUND`
 * user error; for the merchant the feature is off either way, so that one is not an error.
 */
export async function disableAlert(admin: AdminClient, handle: AlertHandle): Promise<void> {
  const data = await adminGraphql<{ eventSubscriptionDelete: { userErrors: UserError[] } }>(
    admin,
    `#graphql
      mutation EventSubscriptionDelete($handle: String!) {
        eventSubscriptionDelete(handle: $handle) {
          deletedEventSubscriptionHandle
          userErrors { field message code }
        }
      }`,
    { handle },
  );
  throwUserErrors(data.eventSubscriptionDelete.userErrors.filter((e) => e.code !== "NOT_FOUND"));
}

/**
 * The features turned on for this shop, with each merchant's setting read back from the stored filter.
 * `eventSubscriptions` lists only what this app set through the Admin API, so a shop's other
 * subscriptions are skipped here: only handles in ALERTS count.
 */
export async function listEnabledAlerts(admin: AdminClient): Promise<Partial<Record<AlertHandle, string>>> {
  const data = await adminGraphql<{
    eventSubscriptions: { nodes: Array<{ handle: string; queryFilter: string | null }> };
  }>(
    admin,
    `#graphql
      query EventSubscriptions {
        eventSubscriptions(first: 50) {
          nodes { handle queryFilter }
        }
      }`,
  );
  const enabled: Partial<Record<AlertHandle, string>> = {};
  for (const node of data.eventSubscriptions.nodes) {
    if (!isAlertHandle(node.handle)) continue;
    const setting = ALERTS[node.handle].settingFrom(node.queryFilter ?? "");
    if (setting !== null) enabled[node.handle] = setting;
  }
  return enabled;
}
