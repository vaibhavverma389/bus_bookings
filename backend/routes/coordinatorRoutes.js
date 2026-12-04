import express from "express";
import ExcelJS from "exceljs";
import Bus from "../Models/Bus.js";
import Booking from "../Models/Booking.js";
import { protect, coordinatorOrAdmin } from "../Middleware/authMiddleware.js";
import { checkInSchema, formatZodError } from "../validators/schemas.js";
import { releaseExpiredHolds } from "../utils/bookingService.js";

const router = express.Router();

router.use(protect, coordinatorOrAdmin);

function buildPickupCounts(bookings, bus) {
  const map = new Map();

  for (const booking of bookings) {
    const location = booking.pickupLocation || bus?.startPoint || "Main Pickup";
    const time = booking.pickupTime || bus?.departureTime || "-";
    const key = `${location}__${time}`;
    const current = map.get(key) || {
      pickupLocation: location,
      pickupTime: time,
      bookingCount: 0,
      seatCount: 0,
      boardedCount: 0,
    };

    current.bookingCount += 1;
    current.seatCount += booking.seatNumbers?.length || 0;
    if (booking.boardingStatus === "boarded") {
      current.boardedCount += 1;
    }
    map.set(key, current);
  }

  return Array.from(map.values());
}

/* -------------------------------------------
   GET ALL BUSES WITH BOARDING SUMMARY
-------------------------------------------- */
router.get("/buses", async (req, res) => {
  try {
    await releaseExpiredHolds();

    const buses = await Bus.find().sort({ date: 1, departureTime: 1 });
    const confirmedBookings = await Booking.find({ status: "confirmed" });

    const now = new Date();
    const byBus = new Map();
    for (const b of confirmedBookings) {
      const id = String(b.busId);
      const list = byBus.get(id) || [];
      list.push(b);
      byBus.set(id, list);
    }

    const result = buses.map((bus) => {
      const bookings = byBus.get(String(bus._id)) || [];
      const boardedBookings = bookings.filter(
        (b) => b.boardingStatus === "boarded"
      ).length;
      const activeHolds = (bus.heldSeats || []).filter(
        (h) => h.expiresAt > now
      ).length;

      return {
        _id: bus._id,
        busNumber: bus.busNumber,
        date: bus.date,
        departureTime: bus.departureTime,
        arrivalTime: bus.arrivalTime,
        startPoint: bus.startPoint,
        destination: bus.destination,
        isAc: bus.isAc,
        capacity: bus.capacity,
        seatsAvailable: bus.seatsAvailable,
        bookedSeatsCount: bus.bookedSeats?.length || 0,
        activeHoldsCount: activeHolds,
        confirmedBookingsCount: bookings.length,
        boardedCount: boardedBookings,
        pickupCounts: buildPickupCounts(bookings, bus),
      };
    });

    res.json(result);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* -------------------------------------------
   GET BUS MANIFEST (Passenger list + Pickup counts)
-------------------------------------------- */
router.get("/bus/:busId/manifest", async (req, res) => {
  try {
    await releaseExpiredHolds(req.params.busId);

    const bus = await Bus.findById(req.params.busId);
    if (!bus) return res.status(404).json({ message: "Bus not found" });

    const bookings = await Booking.find({
      busId: bus._id,
      status: "confirmed",
    })
      .populate("userId", "name email phone")
      .sort({ pickupTime: 1, createdAt: 1 });

    const passengers = bookings.map((b) => ({
      _id: b._id,
      ticketCode: b.ticketCode,
      passengerName: b.passengerDetails?.name || b.userId?.name || "Passenger",
      passengerPhone: b.passengerDetails?.phone || b.userId?.phone || "N/A",
      passengerEmail: b.passengerDetails?.email || b.userId?.email || "N/A",
      seatNumbers: b.seatNumbers,
      pickupLocation: b.pickupLocation || bus.startPoint,
      pickupTime: b.pickupTime || bus.departureTime,
      examCenter: b.examCenter || bus.destination,
      totalAmount: b.totalAmount,
      paymentStatus: b.paymentStatus,
      boardingStatus: b.boardingStatus || "not_boarded",
      boardedAt: b.boardedAt,
    }));

    const pickupCounts = buildPickupCounts(bookings, bus);
    const now = new Date();
    const activeHolds = (bus.heldSeats || [])
      .filter((h) => h.expiresAt > now)
      .map((h) => h.seatNumber);

    const boardedCount = passengers.filter(
      (p) => p.boardingStatus === "boarded"
    ).length;

    res.json({
      bus: {
        _id: bus._id,
        busNumber: bus.busNumber,
        date: bus.date,
        departureTime: bus.departureTime,
        arrivalTime: bus.arrivalTime,
        startPoint: bus.startPoint,
        destination: bus.destination,
        driverName: bus.driverName,
        driverPhone: bus.driverPhone,
        capacity: bus.capacity,
        seatsAvailable: bus.seatsAvailable,
        bookedSeats: bus.bookedSeats || [],
        heldSeats: activeHolds,
        isAc: bus.isAc,
      },
      passengers,
      pickupCounts,
      summary: {
        totalBookings: passengers.length,
        totalSeatsBooked: bus.bookedSeats?.length || 0,
        boardedCount,
        pendingBoardingCount: passengers.length - boardedCount,
        activeHoldsCount: activeHolds.length,
      },
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* -------------------------------------------
   QR / TICKET CODE CHECK-IN (Mark Student Boarded)
-------------------------------------------- */
router.post("/check-in", async (req, res) => {
  try {
    const parsed = checkInSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: formatZodError(parsed.error) });
    }

    let { qrPayload, ticketCode, bookingId } = parsed.data;
    let qrToken = null;

    if (qrPayload) {
      try {
        const decoded = JSON.parse(qrPayload);
        bookingId = decoded.bookingId || bookingId;
        ticketCode = decoded.ticketCode || ticketCode;
        qrToken = decoded.qrToken || null;
      } catch {
        // Treat plain string as ticketCode or bookingId
        if (/^[a-f\d]{24}$/i.test(qrPayload)) {
          bookingId = qrPayload;
        } else {
          ticketCode = qrPayload;
        }
      }
    }

    const query = bookingId
      ? { _id: bookingId }
      : { ticketCode: String(ticketCode).toUpperCase() };

    const booking = await Booking.findOne(query)
      .populate("busId")
      .populate("userId", "name email phone");

    if (!booking) {
      return res.status(404).json({ message: "Ticket not found" });
    }

    if (qrToken && booking.qrToken && qrToken !== booking.qrToken) {
      return res.status(400).json({ message: "Invalid QR token" });
    }

    if (booking.status !== "confirmed") {
      return res.status(400).json({
        message: `Booking is not confirmed (status: ${booking.status})`,
      });
    }

    if (booking.boardingStatus === "boarded") {
      return res.json({
        success: true,
        alreadyBoarded: true,
        message: "Student is already marked as boarded",
        booking,
      });
    }

    booking.boardingStatus = "boarded";
    booking.boardedAt = new Date();
    booking.boardedBy = req.user._id;
    await booking.save();

    return res.json({
      success: true,
      alreadyBoarded: false,
      message: "Student checked in and marked as boarded",
      booking,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* -------------------------------------------
   MANUAL BOARDING TOGGLE
-------------------------------------------- */
router.patch("/bookings/:id/boarding", async (req, res) => {
  try {
    const status = req.body.boardingStatus === "not_boarded" ? "not_boarded" : "boarded";
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    if (booking.status !== "confirmed") {
      return res.status(400).json({ message: "Only confirmed bookings can be boarded" });
    }

    booking.boardingStatus = status;
    booking.boardedAt = status === "boarded" ? new Date() : null;
    booking.boardedBy = status === "boarded" ? req.user._id : null;
    await booking.save();

    res.json({ success: true, booking });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* -------------------------------------------
   EXCEL EXPORT (.xlsx) FOR BUS MANIFEST
-------------------------------------------- */
router.get("/bus/:busId/export", async (req, res) => {
  try {
    const bus = await Bus.findById(req.params.busId);
    if (!bus) return res.status(404).json({ message: "Bus not found" });

    const bookings = await Booking.find({
      busId: bus._id,
      status: "confirmed",
    })
      .populate("userId", "name email phone")
      .sort({ pickupTime: 1, createdAt: 1 });

    const workbook = new ExcelJS.Workbook();
    const manifestSheet = workbook.addWorksheet("Passenger Manifest");

    manifestSheet.columns = [
      { header: "Ticket Code", key: "ticketCode", width: 16 },
      { header: "Passenger Name", key: "name", width: 24 },
      { header: "Phone", key: "phone", width: 16 },
      { header: "Email", key: "email", width: 26 },
      { header: "Seats", key: "seats", width: 18 },
      { header: "Pickup Location", key: "pickup", width: 24 },
      { header: "Pickup Time", key: "pickupTime", width: 14 },
      { header: "Exam Center", key: "examCenter", width: 24 },
      { header: "Amount (INR)", key: "amount", width: 14 },
      { header: "Payment Status", key: "paymentStatus", width: 16 },
      { header: "Boarding Status", key: "boardingStatus", width: 16 },
    ];

    for (const b of bookings) {
      manifestSheet.addRow({
        ticketCode: b.ticketCode || String(b._id),
        name: b.passengerDetails?.name || b.userId?.name || "Passenger",
        phone: b.passengerDetails?.phone || b.userId?.phone || "N/A",
        email: b.passengerDetails?.email || b.userId?.email || "N/A",
        seats: (b.seatNumbers || []).join(", "),
        pickup: b.pickupLocation || bus.startPoint,
        pickupTime: b.pickupTime || bus.departureTime,
        examCenter: b.examCenter || bus.destination,
        amount: b.totalAmount,
        paymentStatus: b.paymentStatus,
        boardingStatus: b.boardingStatus || "not_boarded",
      });
    }

    const pickupSheet = workbook.addWorksheet("Pickup Summary");
    pickupSheet.columns = [
      { header: "Pickup Location", key: "pickupLocation", width: 28 },
      { header: "Pickup Time", key: "pickupTime", width: 16 },
      { header: "Bookings", key: "bookingCount", width: 14 },
      { header: "Booked Seats", key: "seatCount", width: 16 },
      { header: "Boarded", key: "boardedCount", width: 14 },
    ];

    for (const row of buildPickupCounts(bookings, bus)) {
      pickupSheet.addRow(row);
    }

    const buffer = await workbook.xlsx.writeBuffer();
    res.setHeader(
      "Content-Type",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    );
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="manifest-${bus.busNumber}-${bus.date}.xlsx"`
    );
    return res.send(Buffer.from(buffer));
  } catch (error) {
    console.error("EXCEL EXPORT ERROR:", error);
    return res.status(500).json({ message: "Failed to export Excel manifest" });
  }
});

export default router;
