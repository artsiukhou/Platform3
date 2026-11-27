// Fake Darwin boards for `npm run mock` (no API key needed). Shape mirrors GetDepBoardWithDetails.
export function mockBoard(origin, dest, stationName = (crs) => crs) {
  const now = new Date();
  const hhmm = (mins) => {
    const t = new Date(now.getTime() + mins * 60000);
    return `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
  };
  const kinds = ["On time", "late", "Cancelled", "On time", "Delayed", "On time", "short"];
  const seed = [...origin + dest].reduce((a, c) => a + c.charCodeAt(0), 0);
  return {
    locationName: stationName(origin),
    nrccMessages: seed % 2 ? [{ Value: "<p>Disruption between X and Y. Trains may be cancelled or delayed by up to 15 minutes.</p>" }] : [],
    trainServices: Array.from({ length: 6 }, (_, i) => {
      const dep = 2 + i * 12 + (seed % 9);
      const kind = kinds[(i + seed) % kinds.length];
      return {
        serviceID: `${origin}-${dest}-${i}`,
        std: hhmm(dep),
        etd: kind === "late" ? hhmm(dep + 14) : kind === "short" ? "On time" : kind,
        platform: String(1 + ((i + seed) % 4)),
        operator: ["Southern", "Thameslink", "Southeastern"][seed % 3],
        destination: [{ locationName: `Mock ${dest}`, crs: dest }],
        isCancelled: kind === "Cancelled",
        cancelReason:
          kind === "Cancelled" ? "This train has been cancelled because of a shortage of train crew"
          : kind === "short" ? "This train will be terminated early because of a fault on this train"
          : null,
        delayReason: kind === "late" || kind === "Delayed" ? "This train has been delayed by a signalling problem" : null,
        subsequentCallingPoints: [{
          callingPoint: [{
            locationName: stationName(dest), crs: dest, st: hhmm(dep + 25),
            et: kind === "short" ? "Cancelled" : "On time", isCancelled: kind === "short",
          }],
        }],
      };
    }),
  };
}
