import { afterEach, describe, expect, it } from "vitest";
import {
  assertUrlSafety,
  isPrivateIp,
  isPrivateIpv4,
  isPrivateIpv6,
  UnsafeUrlError,
} from "@/lib/security/ssrf";

const original = process.env.ALLOW_PRIVATE_TARGETS;

afterEach(() => {
  if (original === undefined) delete process.env.ALLOW_PRIVATE_TARGETS;
  else process.env.ALLOW_PRIVATE_TARGETS = original;
});

describe("private IP detection", () => {
  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "127.0.0.1",
    "100.64.0.1",
    "169.254.169.254",
    "172.16.4.4",
    "192.168.1.1",
    "198.18.0.1",
    "203.0.113.9",
    "224.0.0.1",
    "255.255.255.255",
  ])("blocks %s", (ip) => {
    expect(isPrivateIpv4(ip)).toBe(true);
  });

  it.each(["8.8.8.8", "1.1.1.1", "93.184.216.34"])("allows public %s", (ip) => {
    expect(isPrivateIpv4(ip)).toBe(false);
  });

  it.each(["::", "::1", "fc00::1", "fd12:3456::1", "fe80::1", "ff02::1", "2001:db8::1", "::ffff:127.0.0.1"])(
    "blocks IPv6 %s",
    (ip) => {
      expect(isPrivateIpv6(ip)).toBe(true);
    },
  );

  it("treats invalid addresses as unsafe", () => {
    expect(isPrivateIp("not-an-ip")).toBe(true);
  });
});

describe("assertUrlSafety", () => {
  it("blocks localhost and metadata hostnames by default", async () => {
    delete process.env.ALLOW_PRIVATE_TARGETS;
    await expect(assertUrlSafety("http://localhost:3000")).rejects.toBeInstanceOf(UnsafeUrlError);
    await expect(assertUrlSafety("http://169.254.169.254/latest/meta-data")).rejects.toThrow(/Private/);
    await expect(assertUrlSafety("http://metadata.google.internal")).rejects.toThrow(/Blocked hostname/);
  });

  it("blocks credentials and non-http protocols", async () => {
    delete process.env.ALLOW_PRIVATE_TARGETS;
    await expect(assertUrlSafety("https://user:pass@example.com")).rejects.toThrow(/credentials/);
    await expect(assertUrlSafety("file:///etc/passwd")).rejects.toThrow(/HTTP/);
  });

  it("allows a public literal IP without DNS", async () => {
    delete process.env.ALLOW_PRIVATE_TARGETS;
    const result = await assertUrlSafety("https://8.8.8.8/");
    expect(result.addresses).toEqual(["8.8.8.8"]);
  });

  it("honours the explicit test escape hatch", async () => {
    process.env.ALLOW_PRIVATE_TARGETS = "1";
    const result = await assertUrlSafety("http://127.0.0.1:4321/");
    expect(result.url.port).toBe("4321");
  });
});
