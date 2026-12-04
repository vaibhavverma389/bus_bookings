import crypto from "node:crypto";
import mongoose from "mongoose";
import Bus from "../Models/Bus.js";
import Booking from "../Models/Booking.js";

export const HOLD_DURATION_MS = 5 * 60 * 1000;

export class BookingError extends Error {
  constructor(message, statusCode = 400, extra = {}) {
    super(message);
    this.name = "BookingError";
    this.statusCode = statusCode;
    this.extra = extra;
  }
}

export function generateTicketCode() {
  return `SB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}

export function generateQrToken() {
  return crypto.randomBytes(24).toString("hex");
}

export function verifyRazorpaySignature({
  orderId,
  paymentId,
  signature,
  secret = process.env.RZP_SECRET,
}) {
  if (!orderId || !paymentId || !signature || !secret) return false;
  const payload = `${orderId}|${paymentId}`;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(payload)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signature), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function verifyWebhookSignature(rawBody, signature, secret) {
  if (!rawBody || !signature || !secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "utf8");
  const actualBuf = Buffer.from(String(signature), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

export function getBusOptions(bus) {
  const pickupPoints =
    Array.isArray(bus.pickupPoints) && bus.pickupPoints.length > 0
      ? bus.pickupPoints
      : [
          {
            id: "default_pickup",
            name: bus.startPoint,
            time: bus.departureTime,
            fare: bus.fare,
          },
        ];

  const examCenters =
    Array.isArray(bus.examCenters) && bus.examCenters.length > 0
      ? bus.examCenters
      : [
          {
            id: "default_center",
            name: bus.destination,
            address: "",
            fareDelta: 0,
          },
        ];

  return { pickupPoints, examCenters };
}

export function resolvePickupAndExamCenter(
  bus,
  { pickupId, examCenterId, bookingDate, seatNumbers }
) {
  if (bookingDate && bus.date && bookingDate !== bus.date) {
    throw new BookingError(
      `Selected date (${bookingDate}) does not match bus schedule (${bus.date})`,
      400
    );
  }

  for (const seat of seatNumbers) {
    const num = Number(seat.slice(1));
    if (!Number.isInteger(num) || num < 1 || num > bus.capacity) {
      throw new BookingError(
        `Seat ${seat} is invalid for bus capacity ${bus.capacity}`,
        400
      );
    }
  }

  const { pickupPoints, examCenters } = getBusOptions(bus);

  const pickup =
    pickupPoints.find((p) => p.id === pickupId) ||
    (pickupId === `${bus._id}_start` ? pickupPoints[0] : null);
  if (!pickup) {
    throw new BookingError("Invalid pickup ID for this bus", 400);
  }

  const center =
    examCenters.find((c) => c.id === examCenterId) ||
    (examCenterId === `${bus._id}_dest` ? examCenters[0] : null);
  if (!center) {
    throw new BookingError("Invalid exam center ID for this bus", 400);
  }

  const baseFare =
    typeof pickup.fare === "number" && pickup.fare >= 0 ? pickup.fare : bus.fare;
  const centerDelta =
    typeof center.fareDelta === "number" ? center.fareDelta : 0;
  const unitFare = Math.max(0, Math.round((baseFare + centerDelta) * 100) / 100);
  const totalAmount = Math.round(unitFare * seatNumbers.length * 100) / 100;

  return {
    pickup,
    center,
    unitFare,
    totalAmount,
  };
}

export async function runWithOptionalTransaction(fn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await fn(session);
    });
    return result;
  } catch (err) {
    const msg = String(err?.message || "");
    const isStandaloneUnsupported =
      err?.code === 20 ||
      msg.includes("Transaction numbers are only allowed") ||
      msg.includes("replica set");
    if (isStandaloneUnsupported) {
      return await fn(null);
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export async function releaseExpiredHolds(busId = null) {
  const now = new Date();
  const query = {
    status: "held",
    holdExpiresAt: { $lte: now },
  };
  if (busId) query.busId = busId;

  const expiredBookings = await Booking.find(query);
  for (const booking of expiredBookings) {
    const transitioned = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "held" },
      { $set: { status: "expired", paymentStatus: "failed" } },
      { new: true }
    );
    if (!transitioned) continue;

    await Bus.updateOne(
      { _id: booking.busId },
      { $pull: { heldSeats: { bookingId: booking._id } } }
    );

    const updatedBus = await Bus.findById(booking.busId);
    if (updatedBus) {
      const activeHoldsCount = (updatedBus.heldSeats || []).filter(
        (h) => h.expiresAt > now
      ).length;
      const available = Math.max(
        0,
        updatedBus.capacity -
          (updatedBus.bookedSeats?.length || 0) -
          activeHoldsCount
      );
      if (updatedBus.seatsAvailable !== available) {
        updatedBus.seatsAvailable = available;
        await updatedBus.save();
      }
    }
  }
}

export async function holdSeatsAndCreateBooking({
  userId,
  busId,
  seatNumbers,
  bookingDate,
  pickupId,
  examCenterId,
  passengerDetails,
}) {
  await releaseExpiredHolds(busId);

  return runWithOptionalTransaction(async (session) => {
    const busQuery = Bus.findById(busId);
    if (session) busQuery.session(session);
    const bus = await busQuery;
    if (!bus) {
      throw new BookingError("Bus not found", 404);
    }

    const { pickup, center, totalAmount } = resolvePickupAndExamCenter(bus, {
      pickupId,
      examCenterId,
      bookingDate,
      seatNumbers,
    });

    const now = new Date();
    const holdExpiresAt = new Date(now.getTime() + HOLD_DURATION_MS);
    const bookingId = new mongoose.Types.ObjectId();

    const holdEntries = seatNumbers.map((seatNumber) => ({
      seatNumber,
      bookingId,
      userId,
      expiresAt: holdExpiresAt,
    }));

    const atomicBus = await Bus.findOneAndUpdate(
      {
        _id: busId,
        bookedSeats: { $nin: seatNumbers },
        heldSeats: {
          $not: {
            $elemMatch: {
              seatNumber: { $in: seatNumbers },
              expiresAt: { $gt: now },
            },
          },
        },
        seatsAvailable: { $gte: seatNumbers.length },
      },
      {
        $push: { heldSeats: { $each: holdEntries } },
        $inc: { seatsAvailable: -seatNumbers.length },
      },
      { new: true, session }
    );

    if (!atomicBus) {
      throw new BookingError(
        "Some selected seats are already booked or temporarily held by another passenger.",
        409
      );
    }

    const [booking] = await Booking.create(
      [
        {
          _id: bookingId,
          userId,
          busId,
          seatNumbers,
          totalAmount,
          bookingDate: bookingDate || bus.date,
          pickupId: pickup.id,
          pickupLocation: pickup.name,
          pickupTime: pickup.time,
          examCenterId: center.id,
          examCenter: center.name,
          passengerDetails,
          paymentStatus: "pending",
          status: "held",
          holdExpiresAt,
          ticketCode: generateTicketCode(),
          qrToken: generateQrToken(),
        },
      ],
      session ? { session } : {}
    );

    return { booking, bus: atomicBus, holdExpiresAt };
  });
}

export async function releaseHoldByBookingId(
  bookingId,
  {
    newStatus = "cancelled",
    paymentStatus = "failed",
    actorUserId = null,
    isAdmin = false,
  } = {}
) {
  return runWithOptionalTransaction(async (session) => {
    const query = Booking.findById(bookingId);
    if (session) query.session(session);
    const booking = await query;

    if (!booking) {
      throw new BookingError("Booking not found", 404);
    }

    if (
      actorUserId &&
      !isAdmin &&
      String(booking.userId) !== String(actorUserId)
    ) {
      throw new BookingError("Not authorized to release this hold", 403);
    }

    if (booking.status !== "held") {
      return { booking, released: false };
    }

    const updatedBooking = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "held" },
      { $set: { status: newStatus, paymentStatus } },
      { new: true, session }
    );

    if (!updatedBooking) {
      return { booking, released: false };
    }

    await Bus.updateOne(
      { _id: booking.busId },
      {
        $pull: { heldSeats: { bookingId: booking._id } },
        $inc: { seatsAvailable: booking.seatNumbers.length },
      },
      session ? { session } : {}
    );

    return { booking: updatedBooking, released: true };
  });
}

export async function confirmBookingPayment({
  orderId,
  paymentId,
  signature,
  skipSignatureCheck = false,
  userId = null,
}) {
  if (
    !skipSignatureCheck &&
    !verifyRazorpaySignature({ orderId, paymentId, signature })
  ) {
    throw new BookingError("Payment verification failed", 400);
  }

  return runWithOptionalTransaction(async (session) => {
    const existingQuery = Booking.findOne({ orderId });
    if (session) existingQuery.session(session);
    const booking = await existingQuery;

    if (!booking) {
      throw new BookingError("Booking for this order was not found", 404);
    }

    if (userId && String(booking.userId) !== String(userId)) {
      throw new BookingError("Not authorized for this booking", 403);
    }

    // Idempotent check for webhook retries or duplicate verification calls
    if (booking.status === "confirmed") {
      return { booking, alreadyConfirmed: true };
    }

    if (booking.status === "cancelled") {
      throw new BookingError("Booking was already cancelled", 409);
    }

    const now = new Date();

    // Ensure seats are not already confirmed by someone else, and clear this booking's hold
    const busUpdate = await Bus.findOneAndUpdate(
      {
        _id: booking.busId,
        bookedSeats: { $nin: booking.seatNumbers },
        heldSeats: {
          $not: {
            $elemMatch: {
              seatNumber: { $in: booking.seatNumbers },
              bookingId: { $ne: booking._id },
              expiresAt: { $gt: now },
            },
          },
        },
      },
      {
        $pull: { heldSeats: { bookingId: booking._id } },
        $addToSet: { bookedSeats: { $each: booking.seatNumbers } },
      },
      { new: true, session }
    );

    if (!busUpdate) {
      await Booking.updateOne(
        { _id: booking._id },
        { $set: { paymentStatus: "refund_required", paymentId } },
        session ? { session } : {}
      );
      throw new BookingError(
        "Hold expired and seats were reserved by another passenger. Refund required.",
        409
      );
    }

    const activeHoldsCount = (busUpdate.heldSeats || []).filter(
      (h) => h.expiresAt > now
    ).length;
    const syncedAvailable = Math.max(
      0,
      busUpdate.capacity - (busUpdate.bookedSeats?.length || 0) - activeHoldsCount
    );
    if (busUpdate.seatsAvailable !== syncedAvailable) {
      await Bus.updateOne(
        { _id: busUpdate._id },
        { $set: { seatsAvailable: syncedAvailable } },
        session ? { session } : {}
      );
    }

    const confirmed = await Booking.findOneAndUpdate(
      { _id: booking._id, status: { $in: ["held", "pending", "expired"] } },
      {
        $set: {
          status: "confirmed",
          paymentStatus: "paid",
          paymentId,
          confirmedAt: now,
          ticketCode: booking.ticketCode || generateTicketCode(),
          qrToken: booking.qrToken || generateQrToken(),
        },
      },
      { new: true, session }
    );

    return {
      booking: confirmed || booking,
      alreadyConfirmed: !confirmed,
    };
  });
}

export async function cancelOrDeleteBooking({
  bookingId,
  action,
  actorUser,
}) {
  return runWithOptionalTransaction(async (session) => {
    const query = Booking.findById(bookingId);
    if (session) query.session(session);
    const booking = await query;

    if (!booking) {
      throw new BookingError("Booking not found", 404);
    }

    if (
      action === "cancel" &&
      actorUser.role !== "admin" &&
      String(booking.userId) !== String(actorUser._id)
    ) {
      throw new BookingError("Not authorized", 403);
    }

    const hadReservedSeats =
      booking.status === "confirmed" || booking.status === "held";

    if (action === "cancel") {
      if (booking.status === "cancelled" || booking.status === "expired") {
        return { booking, seatsReleased: false };
      }
      booking.status = "cancelled";
      await booking.save(session ? { session } : {});
    } else if (action === "delete") {
      await Booking.deleteOne(
        { _id: booking._id },
        session ? { session } : {}
      );
    }

    if (hadReservedSeats) {
      const bus = await Bus.findOneAndUpdate(
        { _id: booking.busId },
        {
          $pull: {
            bookedSeats: { $in: booking.seatNumbers },
            heldSeats: { bookingId: booking._id },
          },
        },
        { new: true, session }
      );

      if (bus) {
        const now = new Date();
        const activeHoldsCount = (bus.heldSeats || []).filter(
          (h) => h.expiresAt > now
        ).length;
        const syncedAvailable = Math.max(
          0,
          bus.capacity - (bus.bookedSeats?.length || 0) - activeHoldsCount
        );
        await Bus.updateOne(
          { _id: bus._id },
          { $set: { seatsAvailable: syncedAvailable } },
          session ? { session } : {}
        );
      }
    }

    return { booking, seatsReleased: hadReservedSeats };
  });
}
