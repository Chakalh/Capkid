# Security Summary

**Reviewed Files**: 26
**Issues Resolved**: 12

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Role Access Control | `src/server/documentVault.ts` | 258 | A child session sharing the parent account UID satisfied `record.ownerUid === callerUid` and could delete private vault documents. | High | Fixed | Blocked child sessions unconditionally on both document metadata updates and deletions. |
| Session & Lockout Control | `server.ts` | 418 | Child sessions sharing the parent UID could list parent sessions, revoke all family sessions, or exhaust failed PIN attempts to lock out parents. | High | Fixed | Restricted session listing and bulk revocation to verified parents and blocked child sessions from verifying parent PINs. |
| File Rename Spoofing | `src/server/documentVault.ts` | 128 | Renaming a vault document preserved arbitrary user-supplied extensions (such as `.html`) in download headers. | Medium | Fixed | Forced every renamed display filename to keep the extension matching the verified binary content type. |
| Active File Payloads | `src/server/documentVault.ts` | 70 | Binary inspection checked only the first 512 bytes and allowed PDFs with embedded script actions or trailing HTML/script tags. | High | Fixed | Expanded payload scanning to reject embedded HTML/script tags and PDF active directives (`/JavaScript`, `/JS`, `/OpenAction`, `/AA`, `/Launch`, `/RichMedia`, `/EmbeddedFile`). |
| Quota & Resource Exhaustion | `server.ts` & `src/server/sessionSecurity.ts` | 165 | A single authenticated user could register up to 500 arbitrary family IDs or create 300 watch sessions across fake families. | Medium | Fixed | Added per-user limits (`MAX_FAMILIES_PER_UID = 3`, `MAX_WATCH_SESSIONS_PER_UID = 8`) and blocked reserved or short (< 8 chars) family IDs. |
| Proxy Header Spoofing | `server.ts` | 254 | Enabling `trust proxy: 1` trusted `X-Forwarded-For` from direct socket callers, allowing rate-limit bypasses. | Medium | Fixed | Restricted trusted proxy resolution to `loopback`, `linklocal`, and `uniquelocal` addresses. |
| Firestore Subcollection Queries | `firestore.rules` | 158 | `allow list` on `events`, `routines`, and `inbox` checked document-level `authorizedUids` without re-checking parent family membership. | High | Fixed | Added `isFamilyAuthorized(familyId)` to all subcollection `list` rules and restricted `inbox.mimeType` to safe image/PDF types and user deletion to verified emails. |
| Static Artifact Exposure | `vite.config.ts`, `server.ts`, `netlify.toml` | 108 | Internal prototype HTML files and reference screenshots under `public/assets/aistudio/` were copied into `dist/`. | Medium | Fixed | Removed `dist/assets/aistudio` after build and blocked `/assets/aistudio/*` routes with `404`. |
| Local State Poisoning | `src/services/StorageService.ts`, `OfflineDbService.ts`, `SecuritySanitizer.ts` | 31 | `localStorage` and IndexedDB rehydration skipped deep sanitization for `filePreviewUrl`, MIME types, BLE UUIDs, prototype keys, and Wi-Fi endpoints. | Medium | Fixed | Enforced deep structural, enum, UUID, MIME, raster data-URL, and private-LAN endpoint validation on all persisted state reads. |
| Fail-Closed Onboarding & BLE | `src/store/useCapKidStore.ts` | 788 | `skipBiometricSetup` transitioned to `'active'` even when no parent profile was pending, and active child sessions could invoke Bluetooth device pairing. | Medium | Fixed | Returned non-parent biometric skips to `'welcome'` with cleared active session and restricted Bluetooth pairing to parent sessions. |
| QR URL Validation | `src/components/PWAInstallButton.tsx` | 49 | The install QR generator encoded arbitrary schemes (such as `javascript:`) entered into the URL field. | Low | Fixed | Validated inputs with `sanitizeHttpUrl` so only `http://` and `https://` URLs are encoded or copied. |
| Security Response Headers | `netlify.toml` & `vercel.json` | 5 | Static hosting configurations lacked baseline browser hardening headers. | Low | Fixed | Added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` across all hosted routes. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Federated Auth & Tokens | `src/server/sessionSecurity.ts` | Verifies cryptographic Firebase ID tokens, issues short-lived HMAC access tokens, rotates one-time refresh tokens with reuse detection, and hashes PINs with scrypt. |
| Vault File Storage | `src/server/documentVault.ts` | Validates binary headers, isolates files in `.private-vault` with UUID names, serves downloads via short-lived HMAC-signed URLs with `sandbox` CSP and `nosniff`, and enforces `0o600` permissions. |
| Local Wi-Fi Discovery | `src/services/SecuritySanitizer.ts` | Blocks loopback, link-local metadata (`169.254/16`), public hosts, credentials, and query strings; allows only RFC 1918 LAN IPs and `.local` hosts. |
| Service Worker Notifications | `public/sw-push.js` | Rejects cross-origin `postMessage` frames, validates notification fields, and restricts click targets to same-origin paths. |
| Deployment Configs | `.gitignore` & `.env.example` | Excludes live Firebase credentials (`firebase-applet-config.json`) from git history while keeping template files and environment fallbacks documented. |

## PoC Verification

### Child Role Deletion & Parent PIN Lockout Escalation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role & Ownership Enforcement |
| Impact | High |
| Affected File | `src/server/documentVault.ts:258` & `server.ts:446,558` |
| Test Scenario | A `kid` session sharing the parent Firebase UID sends `DELETE /api/documents/:docId`, `POST /api/auth/revoke` (`all: true`), or 10 failed `POST /api/auth/pin/verify` calls targeting `role: 'maman'`. |

#### How It Was Fixed
Document deletion now rejects `callerRole === 'kid'` regardless of UID match, session revocation restricts `kid` tokens to revoking only their own `sessionId`, and `pin/verify` rejects `kid` callers targeting parent roles.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Authenticated `kid` token reaches `authorizeDocumentAccess` or `/api/auth/pin/verify` | Caller claims (`uid`, `role: 'kid'`) extracted |
| 2 | `callerRole === 'kid'` check in `src/server/documentVault.ts:258` and `server.ts:461,558` | Condition evaluates true and rejects request |
| 3 | HTTP `403` returned before vault deletion, session wipe, or PIN failure counter increment | **Handled Safely** |

#### Conclusion
**Fix Verified** - Child sessions cannot delete parent vault files, revoke parent sessions, or trigger parent PIN lockouts even when sharing the same Firebase UID.

---

### Active PDF / Polyglot Upload & HTML Extension Rename
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsafe File Validation & Content-Disposition Extension Spoofing |
| Impact | High |
| Affected File | `src/server/documentVault.ts:70,128` |
| Test Scenario | Attacker uploads a `%PDF-1.7` file containing `/OpenAction << /S /JavaScript >>`, uploads a PNG followed by `<script>alert(1)</script>`, or calls `PATCH /api/documents/:docId` with `{ displayName: "payload.html" }`. |

#### How It Was Fixed
`detectMimeFromMagicBytes` inspects the full payload buffer up to `VAULT_MAX_BYTES` for embedded script/SVG tags and PDF active-content keywords, while `sanitizeDisplayFileName` forces the filename extension to match the stored verified MIME type.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Malicious PDF/polyglot buffer enters `detectMimeFromMagicBytes` (`src/server/documentVault.ts:70`) | Pattern check matches active directive / `<script>` tag and returns `null` (HTTP `415`) |
| 2 | Rename request `{ displayName: "payload.html" }` enters `updatePrivateDocumentMetadata` | `sanitizeDisplayFileName` strips `.html` and appends stored `MIME_TO_EXT` (`.png`) |
| 3 | File upload is rejected or renamed metadata preserves safe `.png` extension | **Handled Safely** |

#### Conclusion
**Fix Verified** - Polyglot scripts, active PDFs, and `.html` rename spoofing are blocked before storage or download.

---

### Firestore Subcollection Listing After Membership Revocation
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Parent Membership Check on Collection Queries |
| Impact | High |
| Affected File | `firestore.rules:160,181,202` |
| Test Scenario | A previously authorized parent whose UID was removed from `/families/{familyId}.authorizedUids` queries `list` on `/families/{familyId}/events` where legacy items still list their UID. |

#### How It Was Fixed
Added `isFamilyAuthorized(familyId)` to `allow list` on `/events`, `/routines`, and `/inbox` alongside `request.auth.uid in resource.data.authorizedUids`, and restricted `inbox.mimeType` to allowed raster image/PDF MIME types.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Revoked user runs a Firestore collection query on `/families/{familyId}/events` | Query hits `allow list` rule at `firestore.rules:160` |
| 2 | `isFamilyAuthorized(familyId)` fetches `/families/{familyId}` and checks `request.auth.uid in ...authorizedUids` | Evaluates `false` immediately after removal |
| 3 | Firestore denies the query with `PERMISSION_DENIED` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Removing a user from the parent family document synchronously revokes both document reads and collection queries across all subcollections.

---

### Client Local Storage & Broadcast Sync State Poisoning
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unvalidated Persisted Snapshot & Prototype Pollution |
| Impact | Medium |
| Affected File | `src/services/StorageService.ts:31` & `src/services/SecuritySanitizer.ts:190` |
| Test Scenario | Tampered `localStorage` or IndexedDB payload injects `__proto__`, `data:image/svg+xml` preview URL, invalid BLE UUIDs, or `http://169.254.169.254` device endpoint. |

#### How It Was Fixed
`StorageService.load()`, `OfflineDbService.loadSnapshot()`, and `sanitizeSyncPayload()` now reject `__proto__`/`constructor`/`prototype` keys, validate BLE UUID format and settings enums, strip non-raster `filePreviewUrl` values, and reject non-RFC1918 device endpoints.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Tampered JSON payload is parsed in `StorageService.load()` or `OfflineDbService.loadSnapshot()` | Passes through `hasForbiddenKeysDeep` & `sanitizeSyncPayload` |
| 2 | Poisoned keys return defaults/null; invalid `filePreviewUrl`, `mimeType`, and `addressOrEndpoint` are cleared | Stripped by `isSafeImageDataUrl` and `sanitizeWifiProbeInput` |
| 3 | Store rehydrates exclusively validated, benign state | **Handled Safely** |

#### Conclusion
**Fix Verified** - Malicious payloads persisted in browser storage or cross-tab messages cannot inject scripts, pollute prototypes, or target metadata IPs.
