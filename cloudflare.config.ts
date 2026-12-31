import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "blood-debate-pairing",
    compatibilityDate: "2026-12-01",
    domains: ["tabula.showichiro.dev"],
    assets: {
      htmlHandling: "auto-trailing-slash",
      notFoundHandling: "none",
    },
  },
});
