import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// FXL's Cloudflare account ("Meshaal@flexlogistics.pro's Account"). One Worker serves both addresses:
// client.flexlogistics.pro (customers) and portal.flexlogistics.pro (staff); src/proxy.ts routes by host.
// `--mode staging` (build and deploy) gives a separate test Worker at staging.flexlogistics.pro with its own database
// (Neon branch "staging"), files bucket and secrets (.env.staging.local). One address serves customers and staff there.
export default defineConfig(({ mode }) => {
  const staging = mode === "staging";
  return {
  accountId: "7b551e75d440f593aa00154680ad3af9",
  worker: defineWorker({
    name: staging ? "fxl-portal-staging" : "fxl-portal",
    entrypoint: "./src/worker.ts", // the vinext app plus the scheduled notification run
    compatibilityDate: "2026-12-08",
    compatibilityFlags: ["nodejs_compat"],
    domains: staging ? ["staging.flexlogistics.pro"] : ["client.flexlogistics.pro", "portal.flexlogistics.pro"],
    // every minute: send pending notifications (src/worker.ts → /api/cron/outbox)
    triggers: [triggers.scheduled({ schedule: "* * * * *" })],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Neon Postgres (project "FXL System") through Hyperdrive config fxl-portal-db
      FILES: bindings.r2({ name: staging ? "fxl-portal-files-staging" : "fxl-portal-files" }),
      HYPERDRIVE: bindings.hyperdrive({ id: staging ? "c3f1fea668d9420fa802462c421782e1" : "34544501ba5346f8b4e998e67ccffbc5" }),
      WEBSITE_URL: bindings.text("https://flexlogistics.pro"),
      PORTAL_URL: bindings.text(staging ? "https://staging.flexlogistics.pro" : "https://client.flexlogistics.pro"), // links in customer emails and WhatsApp
      CLIENT_HOST: bindings.text(staging ? "" : "client.flexlogistics.pro"),
      STAFF_HOST: bindings.text(staging ? "" : "portal.flexlogistics.pro"),
      EMAIL_FROM: bindings.text("FXL <no-reply@flexlogistics.pro>"),
      RESEND_API_KEY: bindings.secret(),
      // FXL's bank account for customer transfers; shown on unpaid invoices and on the printed invoice.
      FXL_BANK_DETAILS: bindings.text(
        [
          "Payment method: SWIFT (T/T) or CHATS (Hong Kong local)",
          "Account Name: Guangzhou Shamuchuan Trading Co., Ltd.",
          "Account Number: 63007962950",
          "SWIFT/BIC Code: CHASHKHH (CHASHKHHXXX if 11 characters are required)",
          "Bank Name: JPMorgan Chase Bank N.A., Hong Kong Branch",
          "Bank Address: 18/F, 20/F, 22-29/F, Chater House, 8 Connaught Road Central, Hong Kong",
          "Country/Region: Hong Kong",
          "Type of Account: Business Account",
          "Bank Code: 007",
          "Branch Code: 863",
          "Payment message: [Buyer Name] [Invoice/Contract Number] [Product]",
        ].join("\n"),
      ),
      AUTH_SECRET: bindings.secret(),
      CRON_SECRET: bindings.secret(),
      // Every AI feature (customer agent, staff assistant, customer score, performance review) uses the Claude API.
      // Optional AGENT_MODEL / ASSISTANT_MODEL / AGENT_HELPER_MODEL replace the default models.
      ANTHROPIC_API_KEY: bindings.secret(),
    },
    observability: { enabled: true },
  }),
  };
});
