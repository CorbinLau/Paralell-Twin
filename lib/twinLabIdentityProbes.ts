export const twinLabIdentityProbes = [
  { id: "probe-1", message: "hey" },
  { id: "probe-2", message: "I got the job" },
  { id: "probe-3", message: "I booked Bali yesterday" },
  { id: "probe-4", message: "you knew I'd do it didn't you" },
  { id: "probe-5", message: "do you miss me?" },
  { id: "probe-6", message: "oh really?" },
  { id: "probe-7", message: "would you actually travel with me next month?" },
  { id: "probe-8", message: "fine, you're annoying" },
] as const;

export type TwinLabIdentityProbe = typeof twinLabIdentityProbes[number];

export function getTwinLabIdentityProbe(id: unknown): TwinLabIdentityProbe | null {
  return twinLabIdentityProbes.find((probe) => probe.id === id) ?? null;
}