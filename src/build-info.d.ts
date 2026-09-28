// Injected at build time by vite.config.ts (`define`) as a short local
// timestamp like "0924-1642". It is shown in the blocked-send banner and the
// console so a screenshot alone says which build a tab is actually running —
// an already-open tab keeps running the OLD content scripts after the
// extension is reloaded, and without a stamp the two look identical.
declare const __CL_BUILD__: string;
