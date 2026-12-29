import dns from "node:dns";

try {
  // Prefer IPv4 in Node test runner to avoid IPv6 socket stalls on Windows networks
  dns.setDefaultResultOrder("ipv4first");
} catch {
  // Ignore when unavailable
}
