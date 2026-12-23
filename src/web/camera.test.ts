import { describe, expect, test } from "vitest";
import { cameraAttempts, describeError, pickRearCamera } from "./camera";

const camera = (deviceId: string, label: string) => ({ deviceId, label });

describe("pickRearCamera", () => {
  test.each(["Back camera", "camera2 0, facing REAR", "Environment"])("recognizes %s", (label) => {
    expect(pickRearCamera([camera("front", "Front"), camera("rear", label)])).toBe("rear");
  });

  test("finds nothing when no name says rear", () => {
    expect(pickRearCamera([camera("a", "Webcam"), camera("b", "")])).toBe("");
  });

  test("ignores a rear camera the browser gives no id for", () => {
    expect(pickRearCamera([camera("", "Back camera")])).toBe("");
  });
});

describe("cameraAttempts", () => {
  const fallbacks = [{ video: { facingMode: { ideal: "environment" } } }, { video: true }];

  test("starts with the chosen camera", () => {
    expect(cameraAttempts("cam").map((a) => a.constraints)).toEqual([
      { video: { deviceId: { exact: "cam" } } },
      ...fallbacks,
    ]);
  });

  test.each(["", "  ", "undefined", "null"])("skips the unusable id '%s'", (id) => {
    expect(cameraAttempts(id).map((a) => a.constraints)).toEqual(fallbacks);
  });
});

describe("describeError", () => {
  test("lists the useful parts", () => {
    const error = Object.assign(new Error("nope"), { name: "OverconstrainedError", constraint: "deviceId" });
    expect(describeError(error)).toBe("name=OverconstrainedError, message=nope, constraint=deviceId");
  });

  test.each([
    [undefined, "Unknown error"],
    ["plain text", "plain text"],
    [{ other: 1 }, '{"other":1}'],
  ])("handles %o", (error, expected) => {
    expect(describeError(error)).toBe(expected);
  });
});
