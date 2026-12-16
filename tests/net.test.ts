import assert from "node:assert/strict";
import { test, vi } from "vite-plus/test";
import { imageOrigin } from "../src/controller.ts";
import { readXml } from "../src/soap.ts";

test("uses exact HTTP origins for artwork grants and rejects embedded credentials", () => {
  assert.equal(
    imageOrigin("https://images.example.org:443/cover?a=1"),
    "https://images.example.org",
  );
  assert.equal(imageOrigin("http://192.0.2.1:1400/getaa"), "http://192.0.2.1:1400");
  for (const src of ["", "/cover", "file:///cover", "https://user:pass@example.org/a"]) {
    assert.equal(imageOrigin(src), "");
  }
});

test("the speaker timeout covers a stalled XML body after headers arrive", async () => {
  vi.useFakeTimers();
  try {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
      const response = new Response();
      vi.spyOn(response, "text").mockImplementation(
        () =>
          new Promise((_, reject) => {
            init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
          }),
      );
      return response;
    });
    const request = assert.rejects(readXml("http://192.0.2.1:1400/"), /aborted/);
    await vi.advanceTimersByTimeAsync(8000);
    await request;
  } finally {
    vi.useRealTimers();
  }
});
