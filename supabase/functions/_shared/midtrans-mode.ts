export type MidtransMode = "sandbox" | "production";

export function getMidtransMode(serverKey: string | undefined): MidtransMode | null {
  if (serverKey?.startsWith("SB-Mid-server-")) return "sandbox";
  if (serverKey?.startsWith("Mid-server-")) return "production";
  return null;
}
