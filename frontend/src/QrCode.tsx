import qrcode from "qrcode-generator";

/** A QR code for `text`, drawn here as SVG, so no request goes to another host. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  // One path of 1×1 squares, inside the quiet zone the standard asks for (4 modules).
  let path = "";
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) path += `M${col + 4} ${row + 4}h1v1h-1z`;
    }
  }
  return (
    <svg className="qr" role="img" aria-label={label} data-text={text} viewBox={`0 0 ${size + 8} ${size + 8}`}>
      <rect width={size + 8} height={size + 8} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
