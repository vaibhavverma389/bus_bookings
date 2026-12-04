import React, { useState, useEffect, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import API from "../api";
import "./BookBus.css";

function formatCountdown(ms) {
  if (ms <= 0) return "00:00";
  const totalSec = Math.ceil(ms / 1000);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
  const secs = String(totalSec % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

export default function BookBus() {
  const { busId } = useParams();
  const navigate = useNavigate();

  const [bus, setBus] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [pickupId, setPickupId] = useState("");
  const [examCenterId, setExamCenterId] = useState("");
  const [passenger, setPassenger] = useState({
    name: "",
    phone: "",
    email: "",
  });
  const [activeHold, setActiveHold] = useState(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchBusDetails = useCallback(async () => {
    try {
      const [seatData, busInfo] = await Promise.all([
        API.get(`/bookings/seats/${busId}`),
        API.get(`/buses/${busId}`),
      ]);
      const merged = { ...busInfo.data, ...seatData.data };
      setBus(merged);

      if (merged.pickupPoints?.length && !pickupId) {
        setPickupId(merged.pickupPoints[0].id);
      }
      if (merged.examCenters?.length && !examCenterId) {
        setExamCenterId(merged.examCenters[0].id);
      }
    } catch (error) {
      console.error("Error:", error);
    } finally {
      setLoading(false);
    }
  }, [busId, pickupId, examCenterId]);

  useEffect(() => {
    fetchBusDetails();
    API.get("/auth/me")
      .then((res) => {
        if (res.data) {
          setPassenger((prev) => ({
            name: prev.name || res.data.name || "",
            phone: prev.phone || res.data.phone || "",
            email: prev.email || res.data.email || "",
          }));
        }
      })
      .catch(() => {});
  }, [fetchBusDetails]);

  useEffect(() => {
    if (!activeHold?.holdExpiresAt) {
      setRemainingMs(0);
      return;
    }

    const updateTimer = () => {
      const diff = new Date(activeHold.holdExpiresAt).getTime() - Date.now();
      if (diff <= 0) {
        setRemainingMs(0);
        setActiveHold(null);
        fetchBusDetails();
      } else {
        setRemainingMs(diff);
      }
    };

    updateTimer();
    const id = setInterval(updateTimer, 1000);
    return () => clearInterval(id);
  }, [activeHold, fetchBusDetails]);

  const generateSeats = () => {
    const seats = [];
    for (let i = 1; i <= bus.capacity; i++) {
      seats.push(`S${i}`);
    }
    return seats;
  };

  const handleSeatClick = (seatNumber) => {
    if (bus.bookedSeats?.includes(seatNumber)) return;
    setErrorMsg("");

    if (selectedSeats.includes(seatNumber)) {
      setSelectedSeats(selectedSeats.filter((seat) => seat !== seatNumber));
    } else {
      setSelectedSeats([...selectedSeats, seatNumber]);
    }
  };

  const selectedPickup =
    bus?.pickupPoints?.find((p) => p.id === pickupId) ||
    bus?.pickupPoints?.[0] ||
    null;
  const selectedCenter =
    bus?.examCenters?.find((c) => c.id === examCenterId) ||
    bus?.examCenters?.[0] ||
    null;

  const baseFare =
    selectedPickup && typeof selectedPickup.fare === "number"
      ? selectedPickup.fare
      : bus?.fare || 0;
  const centerDelta =
    selectedCenter && typeof selectedCenter.fareDelta === "number"
      ? selectedCenter.fareDelta
      : 0;
  const unitFare = Math.max(0, baseFare + centerDelta);
  const totalAmount = selectedSeats.length * unitFare;

  // 5-Minute Seat Hold + Razorpay Payment + Verified Confirmation
  const handleBooking = async () => {
    setErrorMsg("");

    if (selectedSeats.length === 0) {
      setErrorMsg("Please select at least one seat.");
      return;
    }

    if (!passenger.name.trim() || !passenger.phone.trim()) {
      setErrorMsg("Please enter passenger name and phone number.");
      return;
    }

    if (!window.Razorpay) {
      setErrorMsg("Razorpay checkout SDK failed to load. Please refresh.");
      return;
    }

    setSubmitting(true);
    try {
      // 1. Atomically hold seats for 5 minutes + create Razorpay order on backend
      const holdRes = await API.post("/bookings/hold", {
        busId,
        bookingDate: bus.date,
        pickupId: selectedPickup?.id || "default_pickup",
        examCenterId: selectedCenter?.id || "default_center",
        seatNumbers: selectedSeats,
        passengerDetails: {
          name: passenger.name.trim(),
          phone: passenger.phone.trim(),
          email: passenger.email.trim(),
        },
      });

      const { booking, order, holdExpiresAt, keyId } = holdRes.data;
      setActiveHold({ bookingId: booking._id, holdExpiresAt });

      // 2. Open Razorpay Checkout
      const options = {
        key: keyId || "rzp_test_RjvHG9WDrUYF5F",
        amount: order.amount,
        currency: order.currency || "INR",
        name: "Smart Bus Booking",
        description: `Bus ${bus.busNumber} • ${selectedSeats.join(", ")}`,
        order_id: order.id,
        prefill: {
          name: passenger.name,
          email: passenger.email,
          contact: passenger.phone,
        },
        modal: {
          ondismiss: async () => {
            try {
              await API.post(`/bookings/${booking._id}/release`);
            } catch (e) {
              console.error("Failed to release hold:", e);
            } finally {
              setActiveHold(null);
              setSubmitting(false);
              fetchBusDetails();
            }
          },
        },
        handler: async function (response) {
          try {
            // 3. Verify HMAC-SHA256 signature & confirm booking atomically
            const verifyRes = await API.post("/payment/verify", {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });

            if (!verifyRes.data.success) {
              setErrorMsg("Payment verification failed!");
              return;
            }

            setActiveHold(null);
            alert("Booking confirmed! Your PDF ticket is ready in My Bookings.");
            navigate("/my-bookings");
          } catch (err) {
            console.error(err);
            setErrorMsg(
              err?.response?.data?.message ||
                "Error confirming booking after payment."
            );
          } finally {
            setSubmitting(false);
          }
        },
        theme: { color: "#38bdf8" },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", async () => {
        try {
          await API.post(`/bookings/${booking._id}/release`);
        } catch (e) {
          console.error(e);
        } finally {
          setActiveHold(null);
          setSubmitting(false);
          setErrorMsg("Payment failed. Your seat hold has been released.");
          fetchBusDetails();
        }
      });
      rzp.open();
    } catch (error) {
      console.error(error);
      setErrorMsg(
        error?.response?.data?.message ||
          "Could not reserve seats or initiate payment."
      );
      setSubmitting(false);
      fetchBusDetails();
    }
  };

  if (loading) {
    return (
      <div className="book-bus-container">
        <p className="book-bus-status-msg">Loading bus details...</p>
      </div>
    );
  }
  if (!bus) {
    return (
      <div className="book-bus-container">
        <p className="book-bus-status-msg">Bus not found</p>
      </div>
    );
  }

  return (
    <div className="book-bus-container">
      <h2>
        Book Bus — {bus.busNumber} ({bus.startPoint} → {bus.destination})
      </h2>

      {activeHold && (
        <div className="hold-timer-banner" role="status">
          Seats held for you! Complete payment within{" "}
          <strong>{formatCountdown(remainingMs)}</strong>
        </div>
      )}

      <div className="booking-content">
        {/* Seat Selector */}
        <div className="seat-selection">
          <h3>Select Seats ({bus.seatsAvailable} available)</h3>
          <div className="seat-map">
            {generateSeats().map((seatNumber) => {
              const isHeld = bus.heldSeats?.includes(seatNumber);
              const isUnavailable = bus.bookedSeats?.includes(seatNumber);
              return (
                <button
                  key={seatNumber}
                  type="button"
                  className={`seat ${
                    isUnavailable
                      ? "booked"
                      : selectedSeats.includes(seatNumber)
                      ? "selected"
                      : "available"
                  }`}
                  onClick={() => handleSeatClick(seatNumber)}
                  disabled={isUnavailable || submitting}
                  title={isHeld ? "Temporarily held (5 min)" : seatNumber}
                >
                  {seatNumber}
                </button>
              );
            })}
          </div>

          <div className="seat-legend">
            <span className="legend-item">
              <span className="seat available" aria-hidden="true" /> Available
            </span>
            <span className="legend-item">
              <span className="seat selected" aria-hidden="true" /> Selected
            </span>
            <span className="legend-item">
              <span className="seat booked" aria-hidden="true" /> Booked / Held
            </span>
          </div>
        </div>

        {/* Pickup, Exam Center, Passenger & Payment Section */}
        <div className="payment-section">
          <h3>Trip &amp; Passenger Details</h3>

          <div className="booking-form-grid">
            <div className="booking-field">
              <label htmlFor="pickupId">Pickup Point &amp; Time</label>
              <select
                id="pickupId"
                value={pickupId}
                onChange={(e) => setPickupId(e.target.value)}
                disabled={submitting}
              >
                {(bus.pickupPoints || []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.time}) — ₹{p.fare ?? bus.fare}
                  </option>
                ))}
              </select>
            </div>

            <div className="booking-field">
              <label htmlFor="examCenterId">Exam Center / Destination</label>
              <select
                id="examCenterId"
                value={examCenterId}
                onChange={(e) => setExamCenterId(e.target.value)}
                disabled={submitting}
              >
                {(bus.examCenters || []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.fareDelta ? ` (+₹${c.fareDelta})` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="booking-field">
              <label htmlFor="passengerName">Passenger Name</label>
              <input
                id="passengerName"
                type="text"
                value={passenger.name}
                onChange={(e) =>
                  setPassenger((p) => ({ ...p, name: e.target.value }))
                }
                placeholder="Full name on student/photo ID"
                disabled={submitting}
              />
            </div>

            <div className="booking-field-row">
              <div className="booking-field">
                <label htmlFor="passengerPhone">Phone</label>
                <input
                  id="passengerPhone"
                  type="tel"
                  value={passenger.phone}
                  onChange={(e) =>
                    setPassenger((p) => ({ ...p, phone: e.target.value }))
                  }
                  placeholder="+91 9876543210"
                  disabled={submitting}
                />
              </div>

              <div className="booking-field">
                <label htmlFor="passengerEmail">Email</label>
                <input
                  id="passengerEmail"
                  type="email"
                  value={passenger.email}
                  onChange={(e) =>
                    setPassenger((p) => ({ ...p, email: e.target.value }))
                  }
                  placeholder="student@example.com"
                  disabled={submitting}
                />
              </div>
            </div>
          </div>

          <div className="payment-info">
            <p>
              <strong>Travel Date:</strong> {bus.date}
            </p>
            <p>
              <strong>Selected Seats ({selectedSeats.length}):</strong>
            </p>
            {selectedSeats.length > 0 ? (
              <div className="seat-tags">
                {selectedSeats.map((seat) => (
                  <span key={seat} className="seat-tag">
                    {seat}
                  </span>
                ))}
              </div>
            ) : (
              <p className="muted-note">No seats selected yet</p>
            )}
            <p>
              <strong>Fare per seat:</strong> ₹{unitFare}
            </p>
            <p className="total-amount-row">
              <strong>Total Amount:</strong> ₹{totalAmount}
            </p>
          </div>

          {errorMsg && (
            <p className="booking-error-msg" role="alert">
              {errorMsg}
            </p>
          )}

          <button
            className="confirm-booking-btn"
            onClick={handleBooking}
            disabled={selectedSeats.length === 0 || submitting}
          >
            {submitting
              ? "Securing 5-Min Seat Hold..."
              : `Hold Seats & Pay ₹${totalAmount}`}
          </button>
        </div>
      </div>
    </div>
  );
}
