import { qrSvgPath, ticketQrPayload } from "@nikl/utils";

/** A ticket's QR code (DECISIONS.md T16): black on white, readable by the Nikl app's door scanner. */
export function TicketQr({ occurrenceId, code, size = 168 }: { occurrenceId: string; code: string; size?: number }) {
  const qr = qrSvgPath(ticketQrPayload(occurrenceId, code));
  return (
    <svg
      className="ticket-qr"
      width={size}
      height={size}
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`QR code for ticket ${code}`}>
      <rect width={qr.size} height={qr.size} fill="#fff" />
      <path d={qr.path} fill="#000" />
    </svg>
  );
}
