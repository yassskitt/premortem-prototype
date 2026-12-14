import { QrCode } from "./QrCode";

const LAPTOP_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Opened on the laptop, phones can't reach this address, so a QR code for it would mislead. */
export function onPublicAddress(): boolean {
  return !LAPTOP_HOSTS.has(window.location.hostname);
}

/** The QR code and, for typing, the address it leads to; on the public address only. */
export function JoinQr({ code }: { code: string }) {
  return (
    <>
      <QrCode text={`${window.location.origin}/join/?code=${code}`} label="QR code to join on your phone" />
      <p className="join-address">{window.location.host}/join</p>
    </>
  );
}
