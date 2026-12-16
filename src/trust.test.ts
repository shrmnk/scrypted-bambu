import assert from "node:assert/strict";
import { test } from "node:test";
import type { TLSSocket } from "node:tls";

import {
  CertificateTrustError,
  certificateFingerprint,
  MemoryTrustStore,
  pinFingerprint,
  pinFingerprintIfAbsent,
  pinPeerCertificateIfAbsent,
  StorageTrustStore,
  verifyPeerCertificate,
  verifySocketCertificate
} from "./trust.ts";

const certA = { fingerprint256: "aa:bb:cc:dd" };
const certB = { fingerprint256: "11:22:33:44" };

test("certificate fingerprint is normalized without colons", () => {
  assert.equal(certificateFingerprint(certA), "AABBCCDD");
  assert.equal(certificateFingerprint({ fingerprint256: "AABBCCDD" }), "AABBCCDD");
});

test("certificate fingerprint throws when the certificate has none", () => {
  assert.throws(() => certificateFingerprint({}), /no SHA-256 fingerprint/);
  assert.throws(() => certificateFingerprint({ fingerprint256: "" }), /no SHA-256 fingerprint/);
});

test("an unpinned host is refused as unknown", () => {
  const store = new MemoryTrustStore();
  assert.throws(
    () => verifyPeerCertificate(store, "192.168.1.50", certA),
    (e: unknown) => {
      assert.ok(e instanceof CertificateTrustError);
      assert.equal(e.reason, "unknown");
      assert.equal(e.host, "192.168.1.50");
      return true;
    }
  );
});

test("a pinned certificate verifies, a changed one is refused as changed", () => {
  const store = new MemoryTrustStore();
  pinFingerprint(store, "192.168.1.50", certificateFingerprint(certA));
  assert.equal(verifyPeerCertificate(store, "192.168.1.50", certA), "AABBCCDD");
  assert.throws(
    () => verifyPeerCertificate(store, "192.168.1.50", certB),
    (e: unknown) => {
      assert.ok(e instanceof CertificateTrustError);
      assert.equal(e.reason, "changed");
      return true;
    }
  );
});

test("pin if absent pins once, accepts the same certificate, refuses a changed one", () => {
  const store = new MemoryTrustStore();
  assert.equal(pinPeerCertificateIfAbsent(store, "192.168.1.50", certA), "pinned");
  assert.equal(pinPeerCertificateIfAbsent(store, "192.168.1.50", certA), "already-pinned");
  assert.throws(
    () => pinFingerprintIfAbsent(store, "192.168.1.50", certificateFingerprint(certB)),
    CertificateTrustError
  );
});

test("the storage backed store round trips pins per host", () => {
  const backing = new Map<string, string>();
  const storage = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    }
  };
  const store = new StorageTrustStore(storage);
  assert.equal(store.get("192.168.1.50"), undefined);
  store.set("192.168.1.50", "AABBCCDD");
  assert.equal(store.get("192.168.1.50"), "AABBCCDD");
  assert.equal(store.get("192.168.1.51"), undefined);
  store.remove("192.168.1.50");
  assert.equal(store.get("192.168.1.50"), undefined);
});

test("socket verification destroys an untrusted socket and leaves a trusted one alone", () => {
  const store = new MemoryTrustStore();
  pinFingerprint(store, "192.168.1.50", certificateFingerprint(certA));
  const destroyed: unknown[] = [];
  const trusted = {
    getPeerCertificate: () => certA,
    destroy: (e?: Error) => {
      destroyed.push(e);
    }
  } as unknown as TLSSocket;
  assert.equal(verifySocketCertificate(trusted, store, "192.168.1.50"), true);
  assert.equal(destroyed.length, 0);

  const untrusted = {
    getPeerCertificate: () => certB,
    destroy: (e?: Error) => {
      destroyed.push(e);
    }
  } as unknown as TLSSocket;
  assert.equal(verifySocketCertificate(untrusted, store, "192.168.1.50"), false);
  assert.equal(destroyed.length, 1);
  assert.ok(destroyed[0] instanceof CertificateTrustError);
});
