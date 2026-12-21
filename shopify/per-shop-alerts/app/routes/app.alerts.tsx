import { useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { ALERTS, disableAlert, enableAlert, isAlertHandle, listEnabledAlerts } from "../alerts.server";
import type { AlertHandle } from "../alerts.server";

/** The current state comes from Shopify: the subscriptions this app set on the shop. */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const enabled = await listEnabledAlerts(admin);
  const features = (Object.keys(ALERTS) as AlertHandle[]).map((handle) => ({
    handle,
    title: ALERTS[handle].title,
    setting: ALERTS[handle].setting,
    value: enabled[handle] ?? null,
  }));
  return { features };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const form = await request.formData();
  const handle = form.get("handle");
  if (!isAlertHandle(handle)) return { error: "Unknown alert." };
  try {
    if (form.get("intent") === "off") await disableAlert(admin, handle);
    else await enableAlert(admin, handle, String(form.get("setting") ?? ""));
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
  return { error: null };
};

type Feature = ReturnType<typeof useLoaderData<typeof loader>>["features"][number];

function AlertSection({ feature }: { feature: Feature }) {
  const fetcher = useFetcher<typeof action>();
  const [setting, setSetting] = useState(feature.value ?? "");
  const busy = fetcher.state !== "idle";
  const submit = (intent: "on" | "off") =>
    fetcher.submit({ intent, handle: feature.handle, setting }, { method: "post" });

  return (
    <s-section heading={feature.title}>
      <s-stack direction="block" gap="base">
        <s-paragraph>{feature.setting.help}</s-paragraph>
        <s-text-field
          label={feature.setting.label}
          name="setting"
          placeholder={feature.setting.placeholder}
          value={setting}
          onInput={(event: Event) => setSetting((event.currentTarget as HTMLInputElement).value)}
        />
        {feature.value !== null ? (
          <s-banner tone="success">
            On: {feature.setting.label.toLowerCase()} is {feature.value}.
          </s-banner>
        ) : (
          <s-text color="subdued">Off for this shop.</s-text>
        )}
        {fetcher.data?.error && <s-banner tone="critical">{fetcher.data.error}</s-banner>}
        <s-stack direction="inline" gap="base">
          <s-button variant="primary" loading={busy} onClick={() => submit("on")}>
            {feature.value === null ? "Turn on" : "Update"}
          </s-button>
          {feature.value !== null && (
            <s-button tone="critical" loading={busy} onClick={() => submit("off")}>
              Turn off
            </s-button>
          )}
        </s-stack>
      </s-stack>
    </s-section>
  );
}

export default function Alerts() {
  const { features } = useLoaderData<typeof loader>();
  return (
    <s-page heading="Alerts">
      {features.map((feature) => (
        <AlertSection key={`${feature.handle}:${feature.value}`} feature={feature} />
      ))}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => boundary.headers(headersArgs);
