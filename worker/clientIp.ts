import { getIP } from "better-auth/api";

const UNKNOWN_IP = "unknown";

export const IP_ADDRESS_OPTIONS = {
  ipAddressHeaders: ["cf-connecting-ip"],
  // One customer can hold a whole /48, so counting each /64 in it would give
  // them 65,536 times every limit on an IP.
  ipv6Subnet: 48,
};

/** Who a limit on an IP counts the request against. */
export function ipFrom(headers: Headers): string {
  return (
    getIP(headers, { advanced: { ipAddress: IP_ADDRESS_OPTIONS } }) ??
    UNKNOWN_IP
  );
}
