import type { Point } from "./api";

export interface MapApp {
  name: string; // The button's text
  url: string;
}

// Links that open driving directions in a maps app: Apple Maps and Google Maps
// on Apple devices, where people use either, and Google Maps elsewhere. With
// no app installed, the link opens the maps website.
export function getMapApps(destination: Point, isApple: boolean): MapApp[] {
  const to = `${destination.latitude.toFixed(6)},${destination.longitude.toFixed(6)}`;
  const google = `https://www.google.com/maps/dir/?api=1&destination=${to}&travelmode=driving`;
  if (!isApple) return [{ name: "Directions", url: google }];
  return [
    { name: "Apple Maps", url: `https://maps.apple.com/?daddr=${to}&dirflg=d` },
    { name: "Google Maps", url: google },
  ];
}

// iPhone, iPad (which can say it's a Mac) or Mac
export function isAppleDevice(userAgent: string): boolean {
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent);
}
