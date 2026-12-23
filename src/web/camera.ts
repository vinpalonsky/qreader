type CameraInfo = Pick<MediaDeviceInfo, "deviceId" | "label">;

export interface CameraAttempt {
  label: string;
  constraints: MediaStreamConstraints;
}

/** The id of the camera on the back of the phone, or "" when no name gives it away. */
export function pickRearCamera(cameras: CameraInfo[]): string {
  const rear = cameras.find((camera) => camera.deviceId && /back|rear|environment/i.test(camera.label));
  return rear?.deviceId ?? "";
}

/** Ways to open the camera, best first. Some phones reject the exact camera but accept a looser request. */
export function cameraAttempts(chosenId: string): CameraAttempt[] {
  const attempts: CameraAttempt[] = [
    { label: "facingMode=environment", constraints: { video: { facingMode: { ideal: "environment" } } } },
    { label: "video=true", constraints: { video: true } },
  ];
  const id = chosenId.trim();
  if (id && id !== "undefined" && id !== "null") {
    attempts.unshift({ label: `deviceId=${id}`, constraints: { video: { deviceId: { exact: id } } } });
  }
  return attempts;
}

/** One line for the debug log. */
export function describeError(error: unknown): string {
  if (!error) return "Unknown error";
  if (typeof error === "string") return error;

  const details = error as Record<string, unknown>;
  const parts = ["name", "message", "code", "constraint"]
    .filter((key) => details[key])
    .map((key) => `${key}=${details[key]}`);
  if (parts.length) return parts.join(", ");

  try {
    return JSON.stringify(error);
  } catch {
    return "Unserializable error";
  }
}
