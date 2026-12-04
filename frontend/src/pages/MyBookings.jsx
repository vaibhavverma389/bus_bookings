import React, { useEffect, useState } from "react";
import API from "../api";
import "./MyBookings.css";

export default function MyBookings() {
  const [bookings, setBookings] = useState([]);
  const [downloadingId, setDownloadingId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);
  const [error, setError] = useState("");

  const loadBookings = async () => {
    try {
      const res = await API.get("/bookings/my");
      setBookings(res.data);
    } catch (err) {
      console.error(err);
      setError("Failed to load bookings.");
    }
  };

  useEffect(() => {
    loadBookings();
  }, []);

  const handleDownloadTicket = async (booking) => {
    setDownloadingId(booking._id);
    setError("");
    try {
      const res = await API.get(`/bookings/${booking._id}/ticket`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `ticket-${booking.ticketCode || booking._id}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      setError("Could not download PDF ticket. Ensure booking is confirmed.");
    } finally {
      setDownloadingId(null);
    }
  };

  const handleCancelBooking = async (bookingId) => {
    if (!window.confirm("Cancel this booking and release your seats?")) return;
    setCancellingId(bookingId);
    setError("");
    try {
      await API.patch(`/bookings/${bookingId}/cancel`);
      await loadBookings();
    } catch (err) {
      console.error(err);
      setError(err?.response?.data?.message || "Failed to cancel booking.");
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="mybookings-container">
      <h2>My Bookings</h2>
      {error && <p className="mybookings-error">{error}</p>}
      {bookings.length === 0 && (
        <p className="mybookings-empty">No bookings found.</p>
      )}
      <div className="mybookings-list">
        {bookings.map((b) => (
          <div className="mybookings-card" key={b._id}>
            <div className="mybookings-card-top">
              <span className="ticket-code-pill">
                {b.ticketCode || String(b._id).slice(-8).toUpperCase()}
              </span>
              <span className={`status ${b.paymentStatus}`}>
                {b.paymentStatus}
              </span>
            </div>

            <p>
              <strong>Bus:</strong> {b.busId?.busNumber || "N/A"}
            </p>
            <p>
              <strong>Pickup:</strong>{" "}
              {b.pickupLocation || b.busId?.startPoint || "N/A"} (
              {b.pickupTime || b.busId?.departureTime || "N/A"})
            </p>
            <p>
              <strong>Exam Center:</strong>{" "}
              {b.examCenter || b.busId?.destination || "N/A"}
            </p>
            <p>
              <strong>Date:</strong> {b.bookingDate || b.busId?.date || "N/A"}
            </p>
            <p>
              <strong>Seats:</strong> {(b.seatNumbers || []).join(", ")}
            </p>
            <p>
              <strong>Amount:</strong> ₹{b.totalAmount}
            </p>
            <p>
              <strong>Booking Status:</strong>{" "}
              <span className={`status ${b.status}`}>{b.status}</span>
            </p>
            {b.status === "confirmed" && (
              <p>
                <strong>Boarding:</strong>{" "}
                <span className={`status ${b.boardingStatus || "not_boarded"}`}>
                  {b.boardingStatus === "boarded" ? "Boarded" : "Not Boarded"}
                </span>
              </p>
            )}

            <div className="mybookings-actions">
              {b.status === "confirmed" && (
                <>
                  <button
                    type="button"
                    className="ticket-download-btn"
                    onClick={() => handleDownloadTicket(b)}
                    disabled={downloadingId === b._id}
                  >
                    {downloadingId === b._id
                      ? "Preparing PDF..."
                      : "Download PDF Ticket"}
                  </button>
                  <button
                    type="button"
                    className="booking-cancel-btn"
                    onClick={() => handleCancelBooking(b._id)}
                    disabled={cancellingId === b._id}
                  >
                    {cancellingId === b._id ? "Cancelling..." : "Cancel"}
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
