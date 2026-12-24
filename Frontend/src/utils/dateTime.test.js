import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDateIST,
  formatDateTimeIST,
  formatTimeIST,
  getUtcTimestampMilliseconds,
  toUtcIsoString,
} from "./dateTime.js";

test("interprets legacy timezone-less API timestamps as UTC", () => {
  const utc = "2026-12-24T09:21:24";

  assert.equal(toUtcIsoString(utc), "2026-12-24T09:21:24.000Z");
  assert.equal(getUtcTimestampMilliseconds(utc), Date.parse(`${utc}Z`));
  assert.match(formatTimeIST(utc), /02:51/);
  assert.match(formatDateTimeIST(utc), /24 Dec 2026/);
});

test("formats the same instant identically for UTC and explicit UTC ISO strings", () => {
  const timestamps = [
    "2026-12-24T09:21:24",
    "2026-12-24T09:21:24Z",
    "2026-12-24T14:51:24+05:30",
  ];
  const formatted = timestamps.map(formatDateTimeIST);

  assert.equal(new Set(formatted).size, 1);
  assert.match(formatted[0], /02:51/);
  assert.match(formatDateIST(timestamps[0]), /24 Dec 2026/);
});

test("does not display invalid raw timestamps or alter time-only labels", () => {
  assert.equal(formatDateTimeIST("not-a-timestamp"), "—");
  assert.equal(formatTimeIST("2026-99-99T99:99:99"), "—");
  assert.equal(formatTimeIST("07:45 pm"), "07:45 PM");
  assert.equal(toUtcIsoString("07:45 pm"), null);
});
