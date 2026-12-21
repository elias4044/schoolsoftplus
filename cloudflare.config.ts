import { bindings, defineConfig, defineWorker } from "cf/config";

const productionOrigin = new URL("https://ssp.elias4044.com");

export default defineConfig({
  worker: defineWorker(({ isPreview }) => {
    const previewUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
    const origin = isPreview ? (previewUrl ? new URL(previewUrl) : undefined) : productionOrigin;
    return {
      name:
        process.env.WRANGLER_CI_OVERRIDE_NAME?.trim() ||
        process.env.SSP_WORKER_NAME?.trim() ||
        "schoolsoftplus",
      entrypoint: "vinext/server/fetch-handler",
      compatibilityDate: "2026-11-11",
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
      },
      env: {
        ASSETS: bindings.assets(),
        IMAGES: bindings.images(),
        SPACES_R2_ACCOUNT_ID: bindings.secret(),
        SPACES_R2_BUCKET: bindings.secret(),
        SPACES_R2_API_TOKEN: bindings.secret(),
        FIREBASE_SERVICE_ACCOUNT_KEY: bindings.secret(),
        GEMINI_API_KEY: bindings.secret(),
        GITHUB_TOKEN: bindings.secret(),
        GIPHY_API_KEY: bindings.secret(),
        IMAGE_HOST_API_TOKEN: bindings.secret(),
        PASSKEY_ENCRYPTION_KEY: bindings.secret(),
        PASSKEY_RP_NAME: bindings.text("SchoolSoft+"),
        ...(isPreview && origin && { NEXT_PUBLIC_APP_URL: bindings.text(origin.origin) }),
        ...(origin && {
          PASSKEY_RP_ID: bindings.text(origin.hostname),
          PASSKEY_ORIGIN: bindings.text(origin.origin),
        }),
      },
    };
  }),
});
