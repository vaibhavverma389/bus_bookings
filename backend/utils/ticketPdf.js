import PDFDocument from "pdfkit";
import QRCode from "qrcode";

export async function generateTicketPdfBuffer(booking, bus, user) {
  const qrPayload = JSON.stringify({
    bookingId: String(booking._id),
    ticketCode: booking.ticketCode,
    qrToken: booking.qrToken,
  });

  const qrDataUrl = await QRCode.toDataURL(qrPayload, {
    width: 220,
    margin: 1,
    color: {
      dark: "#0f172a",
      light: "#ffffff",
    },
  });

  const qrImageBuffer = Buffer.from(qrDataUrl.split(",")[1], "base64");

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 40 });
    const chunks = [];

    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    // Header banner
    doc.rect(40, 40, 515, 76).fill("#0b1224");
    doc
      .fillColor("#38bdf8")
      .fontSize(20)
      .font("Helvetica-Bold")
      .text("SMART BUS BOOKING", 60, 58);
    doc
      .fillColor("#e2e8f0")
      .fontSize(11)
      .font("Helvetica")
      .text("Confirmed E-Ticket & QR Boarding Pass", 60, 84);

    doc
      .fillColor("#34d399")
      .fontSize(12)
      .font("Helvetica-Bold")
      .text(
        String(booking.paymentStatus || "PAID").toUpperCase(),
        420,
        66,
        { width: 115, align: "right" }
      );

    // Ticket Identifiers
    doc.rect(40, 128, 515, 58).fill("#f1f5f9");
    doc.fillColor("#334155").fontSize(9).font("Helvetica-Bold");
    doc.text("TICKET CODE", 60, 140);
    doc.text("BOOKING ID", 210, 140);
    doc.text("TRAVEL DATE", 420, 140);

    doc.fillColor("#0f172a").fontSize(12).font("Helvetica-Bold");
    doc.text(booking.ticketCode || "N/A", 60, 156);
    doc.fontSize(10).text(String(booking._id), 210, 157);
    doc
      .fontSize(12)
      .text(booking.bookingDate || bus?.date || "N/A", 420, 156);

    // Route & Pickup Details + QR Code
    doc.rect(40, 200, 345, 225).stroke("#cbd5e1");
    doc.rect(397, 200, 158, 225).stroke("#cbd5e1");

    const pickupLoc = booking.pickupLocation || bus?.startPoint || "N/A";
    const pickupTime = booking.pickupTime || bus?.departureTime || "N/A";
    const examCenter = booking.examCenter || bus?.destination || "N/A";
    const passengerName =
      booking.passengerDetails?.name || user?.name || "Passenger";
    const passengerPhone =
      booking.passengerDetails?.phone || user?.phone || "N/A";
    const passengerEmail =
      booking.passengerDetails?.email || user?.email || "N/A";

    let y = 216;
    const drawRow = (label, value) => {
      doc
        .fillColor("#64748b")
        .fontSize(9)
        .font("Helvetica-Bold")
        .text(label.toUpperCase(), 56, y);
      doc
        .fillColor("#0f172a")
        .fontSize(11)
        .font("Helvetica-Bold")
        .text(String(value), 56, y + 12, { width: 315 });
      y += 38;
    };

    drawRow("Passenger", `${passengerName} (${passengerPhone})`);
    drawRow("Bus & Coach", `${bus?.busNumber || "N/A"} (${bus?.isAc ? "AC" : "Non-AC"})`);
    drawRow("Pickup Location & Time", `${pickupLoc} — ${pickupTime}`);
    drawRow("Exam Center / Destination", examCenter);
    drawRow(
      "Seats & Amount Paid",
      `${(booking.seatNumbers || []).join(", ")}   |   INR ${booking.totalAmount}`
    );

    // QR section
    doc
      .fillColor("#0f172a")
      .fontSize(10)
      .font("Helvetica-Bold")
      .text("BOARDING QR", 397, 216, { width: 158, align: "center" });

    doc.image(qrImageBuffer, 411, 238, { width: 130, height: 130 });

    doc
      .fillColor("#475569")
      .fontSize(8.5)
      .font("Helvetica")
      .text(
        "Scan at boarding gate by coordinator",
        405,
        378,
        { width: 142, align: "center" }
      );

    // Footer info
    doc
      .fillColor("#475569")
      .fontSize(9)
      .font("Helvetica")
      .text(`Email: ${passengerEmail}`, 40, 444)
      .text(
        `Razorpay Payment ID: ${booking.paymentId || "N/A"}   |   Order ID: ${
          booking.orderId || "N/A"
        }`,
        40,
        460
      )
      .text(
        "Please carry a valid Student/Photo ID along with this ticket during boarding.",
        40,
        482
      );

    doc.end();
  });
}
