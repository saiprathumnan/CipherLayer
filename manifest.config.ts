import { defineManifest } from "@crxjs/vite-plugin";
import pkg from "./package.json";

// MVP v0.1 scope: ChatGPT + Claude + Gemini, all live-verified (see
// conversation and src/browser/adapters/). Gemini's prompt goes over XHR as a
// form-encoded field wrapping a JSON string — see gemini.ts and
// xhrIntercept.ts. See CipherLayer.md §40 (MVP feature list) and the build
// plan's Phase 1-8 breakdown.
const SUPPORTED_HOSTS = [
  "https://chatgpt.com/*",
  "https://chat.openai.com/*",
  "https://claude.ai/*",
  "https://gemini.google.com/*"
];

export default defineManifest({
  manifest_version: 3,
  name: "CipherLayer — Privacy Firewall for AI Chats",
  short_name: "CipherLayer",
  description: pkg.description,
  version: pkg.version,
  icons: {
    16: "public/icons/icon16.png",
    48: "public/icons/icon48.png",
    128: "public/icons/icon128.png"
  },
  action: {
    default_popup: "src/popup/index.html",
    default_icon: {
      16: "public/icons/icon16.png",
      48: "public/icons/icon48.png",
      128: "public/icons/icon128.png"
    }
  },
  background: {
    service_worker: "src/background/index.ts",
    type: "module"
  },
  content_scripts: [
    {
      // ISOLATED world: has chrome.* API access, renders UI, owns the vault
      // key later. Chrome doesn't strictly guarantee this runs before the
      // MAIN-world entry below even at the same run_at, but in practice it
      // doesn't matter: a real conversation-send fetch can't happen until
      // the user has loaded the page and clicked send, long after both
      // content scripts have finished installing their listeners.
      matches: SUPPORTED_HOSTS,
      js: ["src/content/isolated-world.ts"],
      run_at: "document_start",
      world: "ISOLATED",
      // Also run inside frames the page creates on a supported site
      // (about:blank, srcdoc, blob:): a fresh frame is a fresh JavaScript
      // realm with its own untouched fetch/XMLHttpRequest, so without this a
      // request made from one would skip the interceptor entirely.
      all_frames: true,
      match_about_blank: true
    },
    {
      // MAIN world: shares the page's actual JS context, so this is the
      // only place `window.fetch` can be overridden and see the app's real
      // calls. No chrome.* access here — see main-world.ts's header comment.
      matches: SUPPORTED_HOSTS,
      js: ["src/content/main-world.ts"],
      run_at: "document_start",
      world: "MAIN",
      all_frames: true,
      match_about_blank: true
    }
  ],
  permissions: ["storage"],
  host_permissions: SUPPORTED_HOSTS
});
