import { test } from "node:test";
import assert from "node:assert/strict";
import { shortReason } from "../public/reasons.js";

test("typical delay/cancellation reason texts get sensible tags", () => {
  const cases = {
    // typical Darwin phrasings
    "This service has been cancelled because of a fault on this train": "train fault",
    "This service has been delayed by train crew being delayed by service disruption": "crew delayed",
    "This train has been cancelled because of a shortage of train crew": "crew shortage",
    "This train has been delayed by a signalling problem": "signals",
    "This train has been delayed by a points failure": "points failure",
    "This train has been cancelled because of a person being hit by a train": "person hit by train",
    "This train has been delayed by a problem with the conductor rail": "power supply",
    "This train has been delayed by a late running train being in front of this one": "congestion",
    "This train has been cancelled because of earlier disruption": "earlier disruption",
    "This train has been delayed by a fault with the doors on this train": "door fault",
    "This train has been delayed by a vehicle striking a bridge": "bridge strike",
    "This train has been delayed by a passenger being taken ill": "incident",
  };
  for (const [text, tag] of Object.entries(cases)) assert.equal(shortReason(text), tag, text);
});

test("unknown reasons fall back to keywords", () => {
  assert.equal(shortReason("This train has been delayed by a problem at the depot"), "depot");
  assert.equal(shortReason("This train has been delayed by a late finish"), "late finish");
  // "service" contains "ice": must not be tagged as weather
  assert.equal(shortReason("This service has been delayed by a problem at the depot"), "depot");
  assert.equal(shortReason("This train has been delayed by ice on the rails"), "weather");
  assert.equal(shortReason("This train has been delayed by flooding"), "weather");
  assert.equal(shortReason(null), "");
});
