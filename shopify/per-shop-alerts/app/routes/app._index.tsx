import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  await authenticate.admin(request);
  return null;
};

export default function Index() {
  return (
    <s-page heading="Per-shop alerts">
      <s-section heading="Choose the alerts for this shop">
        <s-paragraph>
          Each alert is a Shopify Events subscription set on this shop only, with a filter built from your setting.
          Shopify sends only the matching events to Hookdeck.
        </s-paragraph>
        <s-link href="/app/alerts">Open Alerts</s-link>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
