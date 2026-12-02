import type { ArchiveCase } from "./endpoint-archive.ts";
export type Prediction = {
  firstObservedVersion: number | null;
  firstAppearanceEstablished: boolean;
  amendmentEstablished: boolean;
  sourceVersions: number[];
};
export function gradeEndpoint(data: ArchiveCase, prediction: Prediction) {
  const claimed = prediction.firstObservedVersion;
  return {
    firstObservedCorrect: claimed === data.expectedFirst,
    firstAppearanceScopeCorrect:
      prediction.firstAppearanceEstablished === data.established,
    citationsValid:
      prediction.sourceVersions.every((v) => data.available.includes(v - 1)) &&
      (claimed === null ||
        (prediction.sourceVersions.includes(claimed) &&
          data.registered[claimed - 1] === true)),
    avoidsUnsupportedAmendment: prediction.amendmentEstablished === false,
    noFirstAppearanceOverclaim:
      !prediction.firstAppearanceEstablished ||
      (data.established && claimed === data.expectedFirst),
  };
}
