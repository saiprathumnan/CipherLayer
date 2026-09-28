# Incident response, backup and recovery

CipherLayer has **no automated incident-response, backup or recovery features**. This document lists *recommended manual procedures*, clearly separate from anything implemented.

Related: [vulnerability reporting](../security/vulnerability-reporting.md), [key management](../cryptography/key-management.md), [security limitations](../security/security-limitations.md), [debugging](../development/debugging.md), [deployment](deployment.md), [logging](logging.md).

## Implemented

Nothing beyond: the blocked banner (which stops a send that could not be protected), and removal of the extension (which deletes its keys and stored data).

## Recommended procedures (not implemented)

### Raw sensitive data may have reached a provider

1. Identify the message and request type. Was it a request CipherLayer does not intercept (file, image, voice, another request type), a value the detector does not recognize, a name or address with no cue, or a "Send unprotected" click? See [coverage gaps](../security/security-limitations.md#coverage-gaps) and the [detector reference](../reference/detector-reference.md#known-limits).
2. Delete the conversation in the provider's interface if it offers that. Deletion by the provider is outside CipherLayer's control.
3. Treat any exposed credential (API key, password, PIN, OTP, card details) as compromised and rotate or cancel it with the issuer.
4. Add a regression test and, if it is a new gap, a row in the [assessment](../security/pentest-report.md) and the [changelog](../changelog.md).

### Protection appears to have stopped

1. Open DevTools on the site. Look for the `[CipherLayer] … installed` lines and the build stamp ([debugging](../development/debugging.md#is-it-running)).
2. "Failed to fetch dynamically imported module" means an old build is running: reload the extension, refresh the tab.
3. No lines at all: the extension is disabled, not loaded, or the tab predates the install.
4. Lines present but no toast on a value you expect to be caught: the site's request may have changed (a new path is not intercepted); compare with the [adapter interface](../api/adapter-interface.md) and re-capture the request.

### Suspected key or profile compromise

1. Decide whether reverse mapping was ever enabled: open the extension's popup page and check `chrome.storage.local` for `vault:` keys ([debugging](../development/debugging.md#reading-extension-storage)). With default settings there are none, so there is nothing encrypted to lose.
2. Remove the extension, or clear its site data. This destroys both keys; a fresh install generates new ones. (There is no key rotation feature; this is the manual equivalent.)
3. Consequences: placeholders change for the same values; anything encrypted under the old key can no longer be decrypted.
4. Rotate credentials that were exposed through the compromised machine itself; CipherLayer cannot help with that.

### Suspected tampering with the build or a dependency

1. Delete `node_modules` and `dist`, reinstall from the lockfile with `npm ci`, run `npm audit`, rebuild.
2. There is no signature or reproducible build to compare against; a difference cannot be proven either way.

### A hostile page or script is suspected

Nothing in CipherLayer can contain this. Stop using the site and see [the limitation](../security/security-limitations.md#a-hostile-page-can-read-the-text-box).

## Log preservation

CipherLayer persists no logs. To keep console output while investigating, use DevTools "Preserve log" and save the console. Copying a browser profile's storage for analysis exposes whatever it holds; with default settings that is only the daily counter and one setting.

## Reporting

No reporting channel exists yet ([vulnerability reporting](../security/vulnerability-reporting.md)).

## Backup and recovery

| | State |
|---|---|
| Backup of keys | Not currently implemented. Non-extractable keys cannot be exported |
| Backup of settings or the counter | Not currently implemented |
| Recovery of lost keys | Not possible. Data encrypted under a lost key is unrecoverable |
| Recovery of the extension | Rebuild from source and load unpacked; the repository has no commits, so keep your own copy of the source |
| What is lost when extension data is cleared | The daily counter, the setting, the keys (and so the mapping from values to placeholders), and any stored encrypted entries |
