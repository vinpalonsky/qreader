/**
 * Who is asking, for counting only. One home gets a whole block of IPv6 addresses,
 * so only the first half counts: that part is the same for the whole home.
 */
export function visitorOf(request: Request): string {
  const ip = request.headers.get("cf-connecting-ip");
  if (!ip) return "unknown";
  if (!ip.includes(":")) return ip;

  const [start = "", end] = ip.split("::");
  const groups = start.split(":").filter(Boolean);
  if (end !== undefined) {
    const last = end.split(":").filter(Boolean);
    while (groups.length + last.length < 8) groups.push("0");
    groups.push(...last);
  }
  return groups.slice(0, 4).map((group) => parseInt(group, 16).toString(16)).join(":");
}
