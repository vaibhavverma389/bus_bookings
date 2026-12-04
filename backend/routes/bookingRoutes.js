import express from "express";
import Booking from "../Models/Booking.js";
import { Bus } from "../Models/Bus.js";
import User from "../Models/User.js";
import { protect, adminOnly } from "../Middleware/authMiddleware.js";
import { holdBookingSchema, formatZodError } from "../validators/schemas.js";
import {
  BookingError,
  cancelOrDeleteBooking,
  confirmBookingPayment,
  getBusOptions,
  holdSeatsAndCreateBooking,
  releaseExpiredHolds,
  releaseHoldByBookingId,
} from "../utils/bookingService.js";
import { getRazorpayClient } from "./paymentRoutes.js";
import { generateTicketPdfBuffer } from "../utils/ticketPdf.js";

const router = express.Router();

/* --------------------------
   GET SEATS FOR A BUS (including active 5-min holds)
--------------------------- */
router.get("/seats/:busId", protect, async (req, res) => {
  try {
    await releaseExpiredHolds(req.params.busId);

    const bus = await Bus.findById(req.params.busId);
    if (!bus) return res.status(404).json({ message: "Bus not found" });

    const now = new Date();
    const activeHeldSeats = (bus.heldSeats || [])
      .filter((h) => h.expiresAt > now)
      .map((h) => h.seatNumber);

    const unavailableSeats = Array.from(
      new Set([...(bus.bookedSeats || []), ...activeHeldSeats])
    );

    const { pickupPoints, examCenters } = getBusOptions(bus);

    res.json({
      capacity: bus.capacity,
      bookedSeats: unavailableSeats,
      confirmedSeats: bus.bookedSeats || [],
      heldSeats: activeHeldSeats,
      seatsAvailable: bus.seatsAvailable,
      fare: bus.fare,
      date: bus.date,
      startPoint: bus.startPoint,
      destination: bus.destination,
      pickupPoints,
      examCenters,
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* --------------------------
   HOLD SEATS (5 min) + CREATE RAZORPAY ORDER
--------------------------- */
router.post("/hold", protect, async (req, res) => {
  try {
    const parsed = holdBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ message: formatZodError(parsed.error) });
    }

    const { booking, holdExpiresAt } = await holdSeatsAndCreateBooking({
      userId: req.user._id,
      ...parsed.data,
    });

    try {
      const razorpay = getRazorpayClient();
      const order = await razorpay.orders.create({
        amount: Math.round(booking.totalAmount * 100),
        currency: "INR",
        receipt: `booking_${booking._id}`,
        notes: {
          bookingId: String(booking._id),
          busId: String(booking.busId),
          userId: String(req.user._id),
          pickupId: booking.pickupId,
          examCenterId: booking.examCenterId,
        },
      });

      booking.orderId = order.id;
      await booking.save();

      return res.status(201).json({
        success: true,
        booking,
        order,
        holdExpiresAt,
        keyId: process.env.RZP_KEY,
      });
    } catch (rzpErr) {
      await releaseHoldByBookingId(booking._id, {
        newStatus: "cancelled",
        paymentStatus: "failed",
      });
      throw rzpErr;
    }
  } catch (error) {
    if (error instanceof BookingError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("HOLD ERROR:", error);
    return res.status(500).json({ message: "Failed to hold seats" });
  }
});

/* --------------------------
   RELEASE HELD SEATS (on modal dismiss / cancel)
--------------------------- */
router.post("/:id/release", protect, async (req, res) => {
  try {
    const result = await releaseHoldByBookingId(req.params.id, {
      newStatus: "cancelled",
      paymentStatus: "failed",
      actorUserId: req.user._id,
      isAdmin: req.user.role === "admin",
    });

    res.json({
      success: true,
      released: result.released,
      booking: result.booking,
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
});

/* --------------------------
   CREATE / CONFIRM BOOKING (Backward-Compatible Atomic Endpoint)
--------------------------- */
router.post("/", protect, async (req, res) => {
  try {
    const {
      orderId,
      paymentId,
      razorpay_signature,
      busId,
      seatNumbers,
      bookingDate,
      pickupId,
      examCenterId,
      passengerDetails,
    } = req.body;

    if (!orderId || !paymentId) {
      return res.status(400).json({ message: "Missing required orderId or paymentId" });
    }

    // If a held/confirmed booking already exists for this orderId, verify & confirm idempotently
    const existing = await Booking.findOne({ orderId });
    if (existing) {
      if (existing.status === "confirmed") {
        return res.json({ success: true, booking: existing, alreadyConfirmed: true });
      }
      if (!razorpay_signature) {
        return res.status(400).json({
          message: "razorpay_signature is required to confirm held booking",
        });
      }
      const { booking, alreadyConfirmed } = await confirmBookingPayment({
        orderId,
        paymentId,
        signature: razorpay_signature,
        userId: req.user._id,
      });
      return res.json({ success: true, booking, alreadyConfirmed });
    }

    // Direct legacy flow requires valid signature + Zod payload
    if (!razorpay_signature) {
      return res.status(400).json({
        message: "razorpay_signature is required for booking confirmation",
      });
    }

    const parsedSeats = Array.isArray(seatNumbers)
      ? seatNumbers
      : JSON.parse(seatNumbers || "[]");

    const bus = await Bus.findById(busId);
    if (!bus) return res.status(404).json({ message: "Bus not found" });

    const { pickupPoints, examCenters } = getBusOptions(bus);
    const validated = holdBookingSchema.safeParse({
      busId,
      bookingDate: bookingDate || bus.date,
      pickupId: pickupId || pickupPoints[0].id,
      examCenterId: examCenterId || examCenters[0].id,
      seatNumbers: parsedSeats,
      passengerDetails: passengerDetails || {
        name: req.user.name,
        phone: req.user.phone || "0000000000",
        email: req.user.email,
      },
    });

    if (!validated.success) {
      return res.status(400).json({ message: formatZodError(validated.error) });
    }

    const { booking: held } = await holdSeatsAndCreateBooking({
      userId: req.user._id,
      ...validated.data,
    });

    held.orderId = orderId;
    await held.save();

    try {
      const { booking } = await confirmBookingPayment({
        orderId,
        paymentId,
        signature: razorpay_signature,
        userId: req.user._id,
      });
      return res.json({ success: true, booking });
    } catch (confirmErr) {
      await releaseHoldByBookingId(held._id, {
        newStatus: "cancelled",
        paymentStatus: "failed",
      });
      throw confirmErr;
    }
  } catch (error) {
    if (error instanceof BookingError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("BOOKING ERROR:", error);
    return res.status(500).json({ message: "Booking failed" });
  }
});

/* --------------------------
   USER – MY BOOKINGS
--------------------------- */
router.get("/my", protect, async (req, res) => {
  try {
    await releaseExpiredHolds();
    const bookings = await Booking.find({
      userId: req.user._id,
      status: { $ne: "expired" },
    })
      .populate("busId")
      .sort({ createdAt: -1 });
    res.json(bookings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* --------------------------
   DOWNLOAD PDF TICKET WITH QR CODE
--------------------------- */
router.get("/:id/ticket", protect, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id);
    if (!booking) return res.status(404).json({ message: "Booking not found" });

    const isOwner = String(booking.userId) === String(req.user._id);
    const isStaff =
      req.user.role === "admin" || req.user.role === "coordinator";
    if (!isOwner && !isStaff) {
      return res.status(403).json({ message: "Not authorized" });
    }

    if (booking.status !== "confirmed") {
      return res.status(400).json({
        message: "PDF ticket is only available for confirmed bookings",
      });
    }

    const [bus, user] = await Promise.all([
      Bus.findById(booking.busId),
      User.findById(booking.userId).select("-password"),
    ]);

    const pdfBuffer = await generateTicketPdfBuffer(booking, bus, user);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="ticket-${booking.ticketCode || booking._id}.pdf"`
    );
    return res.send(pdfBuffer);
  } catch (error) {
    console.error("PDF TICKET ERROR:", error);
    return res.status(500).json({ message: "Failed to generate PDF ticket" });
  }
});

/* --------------------------
   ADMIN – All Bookings
--------------------------- */
router.get("/", protect, adminOnly, async (req, res) => {
  try {
    await releaseExpiredHolds();
    const bookings = await Booking.find()
      .populate("busId")
      .populate("userId", "name email phone")
      .sort({ createdAt: -1 });

    res.json(bookings);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* --------------------------
   ADMIN – Verify Payment
--------------------------- */
router.patch("/:id/verify", protect, adminOnly, async (req, res) => {
  try {
    const { paymentStatus } = req.body;
    const booking = await Booking.findById(req.params.id);

    if (!booking) return res.status(404).json({ message: "Booking not found" });

    booking.paymentStatus = paymentStatus;
    await booking.save();

    res.json({ message: "Payment status updated", booking });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/* --------------------------
   ADMIN – Delete Booking (restores seat availability)
--------------------------- */
router.delete("/:id", protect, adminOnly, async (req, res) => {
  try {
    await cancelOrDeleteBooking({
      bookingId: req.params.id,
      action: "delete",
      actorUser: req.user,
    });

    res.json({ message: "Booking deleted successfully" });
  } catch (error) {
    if (error instanceof BookingError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
});

/* --------------------------
   USER – Cancel Booking (releases seat availability)
--------------------------- */
router.patch("/:id/cancel", protect, async (req, res) => {
  try {
    const { booking } = await cancelOrDeleteBooking({
      bookingId: req.params.id,
      action: "cancel",
      actorUser: req.user,
    });

    res.json({ message: "Booking cancelled", booking });
  } catch (error) {
    if (error instanceof BookingError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    res.status(500).json({ message: error.message });
  }
});

export default router;
