import { describe, expect, it } from "vitest";
import { getMapApps, isAppleDevice } from "./directions";

const barclays = { latitude: 40.6826465, longitude: -73.9754156 };

describe("getMapApps", () => {
  it("offers Google Maps off Apple devices", () => {
    expect(getMapApps(barclays, false)).toEqual([
      {
        name: "Directions",
        url: "https://www.google.com/maps/dir/?api=1&destination=40.682646,-73.975416&travelmode=driving",
      },
    ]);
  });

  it("offers both apps on Apple devices", () => {
    expect(
      getMapApps(barclays, true).map(({ name, url }) => [
        name,
        url.split("?")[0],
      ]),
    ).toEqual([
      ["Apple Maps", "https://maps.apple.com/"],
      ["Google Maps", "https://www.google.com/maps/dir/"],
    ]);
    expect(getMapApps(barclays, true)[0].url).toContain(
      "daddr=40.682646,-73.975416&dirflg=d",
    );
  });
});

describe("isAppleDevice", () => {
  it("knows iPhones, iPads and Macs", () => {
    expect(
      isAppleDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"),
    ).toBe(true);
    expect(
      isAppleDevice("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"),
    ).toBe(true);
    expect(isAppleDevice("Mozilla/5.0 (Linux; Android 15; Pixel 9)")).toBe(
      false,
    );
  });
});
