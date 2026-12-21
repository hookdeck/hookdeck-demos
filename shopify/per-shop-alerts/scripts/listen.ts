/**
 * Forwards the shop-alerts source to the local handler with `hookdeck listen`, using the project
 * whose API key is in .env.
 *
 * Usage: npm run listen
 */
import { createHookdeckCli } from "./hookdeck-cli";
import { runListen } from "./hookdeck-listen";

// The handler's port (PORT, default 3000). Not read from .env here on purpose: PORT in .env would
// also move the Shopify CLI's app server, so the handler's port is fixed at 3000 unless the shell sets PORT.
runListen(createHookdeckCli(), ["shopify-per-shop-alerts"], { port: process.env.PORT ?? "3000" });
