import { test } from "node:test";
import assert from "node:assert/strict";
import {
  releaseFacts,
  releaseBlockers,
} from "../../client/src/content/releaseFacts";
import { coverageCards } from "../../client/src/content/sourceCoverage";
test("missing factual approvals block publication", () => {
  const incomplete = {
    ...releaseFacts,
    operator: null,
    hosting: null,
    recipients: null,
    loggedFields: null,
    retention: null,
    deletionProcess: null,
    analytics: null,
    sources: [],
    sourcesApprovedAt: null,
    hostingVerifiedAt: null,
    contentRightsApprovedAt: null,
    policiesApprovedAt: null,
  };
  const blockers = releaseBlockers(incomplete, {
    published: false,
    url: null,
  });
  assert.ok(blockers.includes("Operator identity"));
  assert.ok(blockers.includes("Source inventory"));
  assert.ok(blockers.includes("Content rights approval"));
});

test("owner-approved sources, content rights and policies clear their gates", () => {
  assert.deepEqual(
    releaseBlockers(releaseFacts, { published: false, url: null }),
    [],
  );
});

test("live source and retention statements match the deployed profile", () => {
  assert.match(releaseFacts.deletionProcess ?? "", /intends to delete support messages 90 days after the last reply.*not been verified.*no fixed support-email deletion period is currently promised/i);
  assert.doesNotMatch(releaseFacts.deletionProcess ?? "", /support email is reviewed daily and deleted/i);
  assert.match(releaseFacts.retention ?? "", /journald has no configured age limit/i);
  assert.match(releaseFacts.retention ?? "", /no fixed deletion period.*host logs/i);
  const places = coverageCards.find((card) => card.id === "places");
  const weather = coverageCards.find((card) => card.id === "weather");
  const light = coverageCards.find((card) => card.id === "light");
  const events = coverageCards.find((card) => card.id === "events");
  assert.ok(places);
  assert.ok(weather);
  assert.ok(light);
  assert.ok(events);
  assert.match(`${places.description} ${places.details.join(" ")}`, /current production.*Geoapify.*OpenStreetMap/i);
  assert.doesNotMatch(places.details.join(" "), /GeoNames supports named-city resolution/i);
  assert.match(weather.details.join(" "), /NOAA OVATION.*7Timer!.*remain inactive/i);
  assert.match(weather.details.join(" "), /website itself displays no forecast samples/i);
  assert.match(weather.details.join(" "), /OpenWeather.*enabled for plans with NightSky's visual card/i);
  assert.ok(weather.sources.some((source) => source.url === "/openweather-normalization-method.json"));
  assert.match(light.sources[0].name, /^DarkSkySites\.com/);
  assert.match(light.details.join(" "), /active production.*visible linked credit/i);
  assert.match(events.coverage, /Public Universe.*screened Bright Star Catalog and OpenNGC starter/i);
  assert.match(events.details.join(" "), /NASA DONKI.*not enabled/i);
  assert.ok(releaseFacts.sources.some((source) => source.name === "Public Universe starter catalogues"));
});

import { loadEnv } from "vite";
import { resolve } from "node:path";
import { resolveBuildListing } from "../../shared/websiteBuild";
const approved = {
  ...releaseFacts,
  operator: "Synthetic operator",
  hosting: "Synthetic host",
  recipients: [],
  loggedFields: [],
  retention: "Synthetic retention",
  deletionProcess: "Synthetic process",
  analytics: "None in fixture",
  sources: [
    {
      name: "Synthetic source",
      url: "https://example.org/source",
      coverage: "Synthetic coverage",
      reviewedAt: "2026-10-16",
    },
  ],
  sourcesApprovedAt: "2026-10-16",
  hostingVerifiedAt: "2026-10-16",
  contentRightsApprovedAt: "2026-10-16",
  policiesApprovedAt: "2026-10-16",
};
test("malformed source fields cannot approve a release", () => {
  for (const bad of [
    { name: " ", url: "https://", coverage: " ", reviewedAt: "invalid" },
    {
      name: "Source",
      url: "https://u:p@example.org",
      coverage: "Coverage",
      reviewedAt: "2026-10-16",
    },
    {
      name: "Source",
      url: "https://example.org",
      coverage: "Coverage",
      reviewedAt: "2026-02-30",
    },
  ])
    assert.ok(
      releaseBlockers(
        { ...approved, sources: [bad] },
        { published: false, url: null },
      ).includes("Source inventory"),
    );
});
test("Vite env-file listing requires setup verification before bundling", () => {
  const env = loadEnv("fixture", resolve("tests/fixtures/env"), "VITE_");
  const listing = resolveBuildListing(env, {});
  assert.equal(listing.published, true);
  assert.ok(releaseBlockers({ ...approved, setupVerifiedAt: null }, listing).includes("Verified setup"));
  assert.deepEqual(
    releaseBlockers({ ...approved, setupVerifiedAt: "2026-10-16" }, listing),
    [],
  );
  assert.equal(
    resolveBuildListing(env, { VITE_NIGHTSKY_LISTING_PUBLISHED: "false" })
      .published,
    false,
  );
});
