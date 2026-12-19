# LarpCheck

Frontend web app and browser extension for **LarpWare** — a multimodal AI-generated content detection platform (text, image, video, CLIP cross-modal consistency, and fact-check provenance).

- **Web App:** [larpcheck.shibraj.dev](https://larpcheck.shibraj.dev/)
- **Live ML API (Modal):** `https://cyberbee-pro--larpware-api-serve.modal.run`
- **Health Check:** [`/health`](https://cyberbee-pro--larpware-api-serve.modal.run/health)

---

## Downloads (Latest Release)

| Platform | Download |
| :--- | :--- |
| **Chrome / Brave / Edge (MV3)** | [larp-check-ext-chrome-mv3.zip](https://github.com/KuroSaka-Tech/LarpCheck/releases/latest/download/larp-check-ext-chrome-mv3.zip) |
| **Firefox (MV2)** | [larp-check-ext-firefox-mv2.zip](https://github.com/KuroSaka-Tech/LarpCheck/releases/latest/download/larp-check-ext-firefox-mv2.zip) |
| **Checksums** | [SHA256SUMS.txt](https://github.com/KuroSaka-Tech/LarpCheck/releases/latest/download/SHA256SUMS.txt) |

---

## Install the Browser Extension (Developer Mode)

Because the extension is distributed via GitHub Releases before store approval, you can load it directly in Developer Mode.

### Chrome, Brave, Edge, or Arc (Manifest V3)

1. Download **`larp-check-ext-chrome-mv3.zip`** from the table above (or build it locally from source).
2. **Extract (unzip)** the archive into a permanent folder (make sure `manifest.json` is right at the root of that folder).
3. Open your browser's extensions page:
   - **Chrome / Arc:** `chrome://extensions`
   - **Brave:** `brave://extensions`
   - **Edge:** `edge://extensions`
4. Toggle **Developer mode** **ON** (top-right corner).
5. Click **Load unpacked** and select the extracted folder containing `manifest.json`.
6. *(Optional)* Click the puzzle-piece Extensions icon in your toolbar and **pin** **LarpCheck** for quick access.

### Firefox (Manifest V2 — Temporary Add-on)

1. Download **`larp-check-ext-firefox-mv2.zip`** from the table above.
2. **Extract (unzip)** the archive into a folder.
3. Open `about:debugging` in the address bar.
4. Click **This Firefox** in the left sidebar.
5. Click **Load Temporary Add-on…** and select `manifest.json` (or any file) inside the extracted folder.

> **Note:** On standard Firefox Release, temporary add-ons are removed when you close the browser. For persistent unsigned installs during development, use **Firefox Developer Edition** or **Nightly** and set `xpinstall.signatures.required` to `false` in `about:config`.

---

## Local Development (Next.js Web App)

### Prerequisites
- Node.js `22+`
- `npm`

### Setup

```bash
git clone [https://github.com/KuroSaka-Tech/LarpCheck.git](https://github.com/KuroSaka-Tech/LarpCheck.git)
cd LarpCheck
npm install
```

Create a .env.local file in the project root:
LARPWARE_API_URL=[https://cyberbee-pro--larpware-api-serve.modal.run](https://cyberbee-pro--larpware-api-serve.modal.run)
NEXT_PUBLIC_EXTENSION_DOWNLOAD_URL=[https://github.com/KuroSaka-Tech/LarpCheck/releases/latest/download/larp-check-ext-chrome-mv3.zip](https://github.com/KuroSaka-Tech/LarpCheck/releases/latest/download/larp-check-ext-chrome-mv3.zip)

Start the dev server:
npm run dev

Open http://localhost:3000. The header status indicator should show API online.
> Note on large uploads: If deployed on Vercel, serverless proxy routes have a 4.5 MB request body limit. Text claims, URL checks, and smaller images work through /api/analyze; large video files should be sent directly to the Modal backend endpoint.
> 
Build the Extension from Source
The extension is built with Plasmo inside Extension/larp-check-ext/.
cd Extension/larp-check-ext
npm ci

Set your environment variables (or create a .env file in Extension/larp-check-ext/):
PLASMO_PUBLIC_ANALYSIS_API_BASE_URL=[https://cyberbee-pro--larpware-api-serve.modal.run](https://cyberbee-pro--larpware-api-serve.modal.run)
PLASMO_PUBLIC_ANALYSIS_API_HOST_PERMISSION=[https://cyberbee-pro--larpware-api-serve.modal.run/](https://cyberbee-pro--larpware-api-serve.modal.run/)*

Build and package:
# Chrome MV3
npm run build
npm run package

# Firefox MV2
npm run package:firefox

Built zip archives are written to Extension/larp-check-ext/build/ (chrome-mv3-prod.zip and firefox-mv2-prod.zip). You can load either the unpacked chrome-mv3-prod / firefox-mv2-prod folder or the extracted zip via Developer Mode using the steps above.
Automated Extension Releases
This repository uses .github/workflows/release-extension.yml to build, verify archive hygiene (manifest.json at root, no .env/.map/node_modules), generate SHA256SUMS.txt, and publish GitHub Releases.
To cut a new release:
git tag ext-v0.0.2
git push origin ext-v0.0.2

Required Repository Variables (Settings → Secrets and variables → Actions → Variables):
 * PLASMO_PUBLIC_ANALYSIS_API_BASE_URL
 * PLASMO_PUBLIC_ANALYSIS_API_HOST_PERMISSION
Repository Structure
.
├── .github/workflows/          # Automated extension build & release workflow
├── Extension/larp-check-ext/   # Plasmo browser extension (Chrome MV3 & Firefox MV2)
├── app/                        # Next.js App Router pages & API proxy routes
├── components/                 # UI components
├── lib/                        # Shared helpers & utilities
├── public/                     # Static assets
└── .env.example                # Environment variable template

License
See LICENSE for details.
