/**
 * Turns alerts on and off for a shop from the command line, with the shop's stored offline session,
 * outside any request. The same functions the Alerts page calls.
 *
 * Usage:
 *   npm run alerts -- <shop> list
 *   npm run alerts -- <shop> on <handle> <setting>     e.g. on price_alerts price-watch, on order_alerts 50
 *   npm run alerts -- <shop> off <handle>
 */
import "dotenv/config";
import { unauthenticated } from "../app/shopify.server";
import { ALERTS, disableAlert, enableAlert, isAlertHandle, listEnabledAlerts } from "../app/alerts.server";

const [shop, command, handle, setting] = process.argv.slice(2);
const usage = `Usage: npm run alerts -- <shop> list | on <handle> <setting> | off <handle>\nHandles: ${Object.keys(ALERTS).join(", ")}`;

async function main() {
  if (!shop || !["list", "on", "off"].includes(command ?? "")) throw new Error(usage);
  // The offline session the app stored when the shop installed it.
  const { admin } = await unauthenticated.admin(shop);

  if (command !== "list") {
    if (!isAlertHandle(handle)) throw new Error(usage);
    if (command === "on") {
      if (!setting) throw new Error(usage);
      await enableAlert(admin, handle, setting);
      console.log(`on  ${handle} ${setting}`);
    } else {
      await disableAlert(admin, handle);
      console.log(`off ${handle}`);
    }
  }
  const enabled = await listEnabledAlerts(admin);
  const entries = Object.entries(enabled);
  console.log(entries.length ? entries.map(([h, s]) => `${h}: ${s}`).join("\n") : "No alerts on.");
}

main()
  .then(() => process.exit(0))
  .catch((error: any) => {
    console.error(error.message);
    process.exit(1);
  });
