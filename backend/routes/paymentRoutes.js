import express from "express";
import Razorpay from "razorpay";
import Booking from "../Models/Booking.js";
import { protect } from "../Middleware/authMiddleware.js";
import {
  holdBookingSchema,
  verifyPaymentSchema,
  formatZodError,
} from "../validators/schemas.js";
import {
  BookingError,
  confirmBookingPayment,
  holdSeatsAndCreateBooking,
  releaseHoldByBookingId,
  verifyWebhookSignature,
} from "../utils/bookingService.js";

const router = express.Router();

let razorpayClient = null;
export function getRazorpayClient() {
  if (!razorpayClient) {
    if (!process.env.RZP_KEY || !process.env.RZP_SECRET) {
      throw new BookingError(
        "Razorpay credentials (RZP_KEY / RZP_SECRET) are not configured",
        500
      );
    }
    razorpayClient = new Razorpay({
      key_id: process.env.RZP_KEY,
      key_secret: process.env.RZP_SECRET,
    });
  }
  return razorpayClient;
}

export function setRazorpayClientForTests(mockClient) {
  razorpayClient = mockClient;
}

/* -----------------------------
   CREATE PAYMENT ORDER (Backend Fare + 5-Min Seat Hold)
------------------------------ */
router.post("/create-order", protect, async (req, res) => {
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

      return res.json({
        ...order,
        bookingId: booking._id,
        ticketCode: booking.ticketCode,
        totalAmount: booking.totalAmount,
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
    console.error("ORDER ERROR:", error);
    return res.status(500).json({ message: "Payment order creation failed" });
  }
});

/* -----------------------------
   VERIFY PAYMENT SIGNATURE & CONFIRM BOOKING
------------------------------ */
router.post("/verify", protect, async (req, res) => {
  try {
    const parsed = verifyPaymentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: formatZodError(parsed.error),
      });
    }

    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      parsed.data;

    const { booking, alreadyConfirmed } = await confirmBookingPayment({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
      userId: req.user._id,
    });

    return res.json({
      success: true,
      alreadyConfirmed,
      message: alreadyConfirmed
        ? "Payment already verified and booking confirmed"
        : "Payment verified and booking confirmed",
      booking,
    });
  } catch (error) {
    if (error instanceof BookingError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    console.error("VERIFY ERROR:", error);
    return res
      .status(500)
      .json({ success: false, message: "Payment verification failed" });
  }
});

/* -----------------------------
   RAZORPAY WEBHOOK HANDLER (Idempotent, Raw Body Verified)
------------------------------ */
export async function handleRazorpayWebhook(req, res) {
  try {
    const signature = req.headers["x-razorpay-signature"];
    const webhookSecret =
      process.env.RZP_WEBHOOK_SECRET || process.env.RZP_SECRET;

    if (!webhookSecret) {
      return res.status(500).json({ message: "Webhook secret not configured" });
    }

    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body || {}), "utf8");

    if (!verifyWebhookSignature(rawBody, signature, webhookSecret)) {
      return res.status(400).json({ message: "Invalid webhook signature" });
    }

    const event = JSON.parse(rawBody.toString("utf8"));
    const eventType = event?.event;
    const paymentEntity = event?.payload?.payment?.entity;
    const orderEntity = event?.payload?.order?.entity;

    const orderId = paymentEntity?.order_id || orderEntity?.id;
    const paymentId = paymentEntity?.id;

    if (!orderId) {
      return res.json({ received: true, ignored: true });
    }

    if (eventType === "payment.captured" || eventType === "order.paid") {
      const existing = await Booking.findOne({ orderId });
      if (!existing) {
        return res.json({ received: true, ignored: true });
      }

      if (existing.status === "confirmed") {
        return res.json({
          received: true,
          alreadyConfirmed: true,
          bookingId: existing._id,
        });
      }

      const result = await confirmBookingPayment({
        orderId,
        paymentId: paymentId || existing.paymentId || `wh_${orderId}`,
        skipSignatureCheck: true,
      });

      return res.json({
        received: true,
        alreadyConfirmed: result.alreadyConfirmed,
        bookingId: result.booking._id,
      });
    }

    if (eventType === "payment.failed") {
      const existing = await Booking.findOne({ orderId });
      if (existing && existing.status === "held") {
        await releaseHoldByBookingId(existing._id, {
          newStatus: "cancelled",
          paymentStatus: "failed",
        });
      }
      return res.json({ received: true, released: Boolean(existing) });
    }

    return res.json({ received: true, ignored: true });
  } catch (error) {
    if (error instanceof BookingError) {
      return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("WEBHOOK ERROR:", error);
    return res.status(500).json({ message: "Webhook processing failed" });
  }
}

export default router;
