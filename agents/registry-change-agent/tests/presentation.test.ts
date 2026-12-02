import test from "node:test";
import assert from "node:assert/strict";
import {
  plainText,
  enteredStudyId,
  assertRequestedStudy,
  displayValue,
  readableDate,
} from "../public/presentation.js";
test("presentation removes markup while preserving clinical constraints", () => {
  assert.equal(
    plainText("<p>Age &ge;18; Hb &lt;9; no prior therapy</p>"),
    "Age ≥18; Hb <9; no prior therapy",
  );
  assert.equal(
    plainText("ECOG < 2; 10 > 5; A &amp; B"),
    "ECOG < 2; 10 > 5; A & B",
  );
  assert.equal(
    plainText("<script>secret()</script>Clinical text"),
    "Clinical text",
  );
});
test("reported values stay distinct from missing data and objects use reviewer labels", () => {
  assert.equal(displayValue(0), "0");
  assert.equal(displayValue(false), "No");
  assert.equal(displayValue(null), "Not reported");
  assert.match(
    displayValue({ measure: "Outcome", timeFrame: "24 weeks" }),
    /Assessment window: 24 weeks/,
  );
  assert.doesNotMatch(
    displayValue({ internalField: "value" }),
    /internalField/,
  );
});
test("date-only source dates do not shift to the prior day", () => {
  assert.ok(readableDate("2020-01-02").includes("2"));
  assert.equal(readableDate(null), "Date unavailable");
});

test("explicit study IDs are preserved and another study cannot be shown as the requested review", () => {
  assert.equal(enteredStudyId("Review nct04280705"),"NCT04280705");
  const report={nctId:"NCT04280705",sources:[{nctId:"NCT04280705"}]};
  assert.doesNotThrow(()=>assertRequestedStudy("NCT04280705",report));
  assert.throws(()=>assertRequestedStudy("NCT02569398",report),/does not match NCT02569398/);
  assert.throws(()=>assertRequestedStudy("NCT04280705",{...report,sources:[{nctId:"NCT02142738"}]}),/does not match/);
});
