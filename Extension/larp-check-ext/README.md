This is a [Plasmo extension](https://docs.plasmo.com/) project bootstrapped with [`plasmo init`](https://www.npmjs.com/package/plasmo).

## Getting Started

Before running or building the extension, copy `.env.example` to `.env.local` and set:

```powershell
Copy-Item .env.example .env.local
```

```env
PLASMO_PUBLIC_ANALYSIS_API_BASE_URL=https://api.example.com
PLASMO_PUBLIC_ANALYSIS_API_HOST_PERMISSION=https://api.example.com/*
```

The host-permission pattern must match the configured API host. HTTPS endpoints are supported; plain HTTP is allowed only for `localhost`, `127.0.0.1`, or `[::1]`. These `PLASMO_PUBLIC_` values are included in the extension bundle, so do not put secrets in them.

First, run the development server:

```bash
pnpm dev
# or
npm run dev
```

Open your browser and load the appropriate development build. For example, if you are developing for the chrome browser, using manifest v3, use: `build/chrome-mv3-dev`.
Content scripts do not auto-reload in development, so refresh the page after changing them.

You can start editing the popup by modifying `popup.tsx`. It should auto-update as you make changes. To add an options page, simply add a `options.tsx` file to the root of the project, with a react component default exported. Likewise to add a content page, add a `content.ts` file to the root of the project, importing some module and do some logic, then reload the extension on your browser.

For further guidance, [visit our Documentation](https://docs.plasmo.com/)

## Making production build

Run the following:

```bash
pnpm build
# or
npm run build
```

This should create a production bundle for your extension, ready to be zipped and published to the stores.

## Firefox build

This project uses Plasmo's supported Firefox MV2 target. Run `npm run dev:firefox` to develop or `npm run package:firefox` to create the production bundle and ZIP under `build/firefox-mv2-prod`. Plasmo generates the target-specific `manifest.json` from the manifest configuration in `package.json`, translating host permissions for Firefox.

## Submit to the webstores

The easiest way to deploy your Plasmo extension is to use the built-in [bpp](https://bpp.browser.market) GitHub action. Prior to using this action however, make sure to build your extension and upload the first version to the store to establish the basic credentials. Then, simply follow [this setup instruction](https://docs.plasmo.com/framework/workflows/submit) and you should be on your way for automated submission!
