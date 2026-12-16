import type { TLSSocket } from "node:tls";

// the printers serve self signed certificates, so the plugin pins the
// certificate fingerprint on first use (TOFU) and refuses any other
// certificate before sending a credential. pinning happens in exactly
// one place, identifyPrinter, plus the explicit "Trust certificate"
// device button for later changes. mqtt and chamber connections never
// pin: without a matching pin they refuse, fail closed.

// the storage surface Scrypted exposes per device (Storage)
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type CertificateTrustReason = "unknown" | "changed";

export class CertificateTrustError extends Error {
  readonly host: string;
  readonly fingerprint: string;
  readonly reason: CertificateTrustReason;

  constructor(host: string, fingerprint: string, reason: CertificateTrustReason) {
    super(
      reason === "unknown"
        ? `no certificate is pinned for ${host}, refusing the connection`
        : `the printer certificate for ${host} changed since it was pinned, refusing the connection`
    );
    this.name = "CertificateTrustError";
    this.host = host;
    this.fingerprint = fingerprint;
    this.reason = reason;
  }
}

export interface TrustStore {
  get(host: string): string | undefined;
  set(host: string, fingerprint: string): void;
  remove(host: string): void;
}

export class MemoryTrustStore implements TrustStore {
  private readonly pins = new Map<string, string>();

  get(host: string): string | undefined {
    return this.pins.get(host);
  }

  set(host: string, fingerprint: string): void {
    this.pins.set(host, fingerprint);
  }

  remove(host: string): void {
    this.pins.delete(host);
  }
}

const PIN_KEY_PREFIX = "certificateFingerprint:";

export class StorageTrustStore implements TrustStore {
  private readonly storage: KeyValueStorage;

  constructor(storage: KeyValueStorage) {
    this.storage = storage;
  }

  get(host: string): string | undefined {
    return this.storage.getItem(PIN_KEY_PREFIX + host) ?? undefined;
  }

  set(host: string, fingerprint: string): void {
    this.storage.setItem(PIN_KEY_PREFIX + host, fingerprint);
  }

  remove(host: string): void {
    this.storage.removeItem(PIN_KEY_PREFIX + host);
  }
}

// SHA-256 fingerprint, normalized so colon separated and bare forms compare equal
export const certificateFingerprint = (cert: { fingerprint256?: string }): string => {
  const fingerprint = (cert.fingerprint256 ?? "").replaceAll(":", "").toUpperCase();
  if (!fingerprint) throw new Error("printer certificate has no SHA-256 fingerprint");
  return fingerprint;
};

export const verifyFingerprint = (store: TrustStore, host: string, fingerprint: string): void => {
  const pinned = store.get(host);
  if (!pinned) throw new CertificateTrustError(host, fingerprint, "unknown");
  if (pinned !== fingerprint) throw new CertificateTrustError(host, fingerprint, "changed");
};

export const verifyPeerCertificate = (
  store: TrustStore,
  host: string,
  cert: { fingerprint256?: string }
): string => {
  const fingerprint = certificateFingerprint(cert);
  verifyFingerprint(store, host, fingerprint);
  return fingerprint;
};

export const pinFingerprint = (store: TrustStore, host: string, fingerprint: string): void => {
  store.set(host, fingerprint);
};

export const pinPeerCertificate = (
  store: TrustStore,
  host: string,
  cert: { fingerprint256?: string }
): string => {
  const fingerprint = certificateFingerprint(cert);
  store.set(host, fingerprint);
  return fingerprint;
};

// the explicit pinning point: pin only when nothing is pinned yet, and
// refuse when the presented certificate differs from the stored pin
export const pinFingerprintIfAbsent = (
  store: TrustStore,
  host: string,
  fingerprint: string
): "pinned" | "already-pinned" => {
  const pinned = store.get(host);
  if (!pinned) {
    store.set(host, fingerprint);
    return "pinned";
  }
  if (pinned !== fingerprint) throw new CertificateTrustError(host, fingerprint, "changed");
  return "already-pinned";
};

export const pinPeerCertificateIfAbsent = (
  store: TrustStore,
  host: string,
  cert: { fingerprint256?: string }
): "pinned" | "already-pinned" => pinFingerprintIfAbsent(store, host, certificateFingerprint(cert));

// verify the peer certificate on a socket whose handshake just completed.
// on failure the socket is destroyed before the caller writes anything,
// so no credential ever goes to an untrusted peer. returns false when
// the socket was destroyed.
export const verifySocketCertificate = (
  socket: TLSSocket,
  store: TrustStore,
  host: string
): boolean => {
  try {
    verifyPeerCertificate(store, host, socket.getPeerCertificate());
    return true;
  } catch (e) {
    socket.destroy(e instanceof Error ? e : new Error("printer certificate could not be verified"));
    return false;
  }
};
