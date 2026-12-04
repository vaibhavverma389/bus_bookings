import React, { useEffect, useState, useRef, useCallback } from "react";
import API from "../api";
import "./CoordinatorDashboard.css";

export default function CoordinatorDashboard() {
  const [buses, setBuses] = useState([]);
  const [selectedBusId, setSelectedBusId] = useState("");
  const [manifest, setManifest] = useState(null);
  const [qrInput, setQrInput] = useState("");
  const [checkInResult, setCheckInResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [exporting, setExporting] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const loadBuses = useCallback(async () => {
    try {
      const { data } = await API.get("/coordinator/buses");
      setBuses(data);
      if (data.length > 0 && !selectedBusId) {
        setSelectedBusId(data[0]._id);
      }
    } catch (err) {
      console.error("Failed to load coordinator buses:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedBusId]);

  const loadManifest = useCallback(async (busId) => {
    if (!busId) return;
    try {
      const { data } = await API.get(`/coordinator/bus/${busId}/manifest`);
      setManifest(data);
    } catch (err) {
      console.error("Failed to load manifest:", err);
    }
  }, []);

  useEffect(() => {
    loadBuses();
  }, [loadBuses]);

  useEffect(() => {
    if (selectedBusId) {
      loadManifest(selectedBusId);
    }
  }, [selectedBusId, loadManifest]);

  const stopCameraScan = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => stopCameraScan();
  }, [stopCameraScan]);

  const submitCheckIn = async (payloadText) => {
    const trimmed = String(payloadText || "").trim();
    if (!trimmed) return;
    setCheckInResult(null);

    try {
      const { data } = await API.post("/coordinator/check-in", {
        qrPayload: trimmed,
      });
      setCheckInResult({
        type: data.alreadyBoarded ? "warning" : "success",
        message: data.message,
        booking: data.booking,
      });
      setQrInput("");
      await Promise.all([loadBuses(), loadManifest(selectedBusId)]);
    } catch (err) {
      setCheckInResult({
        type: "error",
        message: err?.response?.data?.message || "Check-in failed",
      });
    }
  };

  const handleManualCheckIn = async (e) => {
    e.preventDefault();
    await submitCheckIn(qrInput);
  };

  const handleToggleBoarding = async (bookingId, currentStatus) => {
    const nextStatus =
      currentStatus === "boarded" ? "not_boarded" : "boarded";
    try {
      await API.patch(`/coordinator/bookings/${bookingId}/boarding`, {
        boardingStatus: nextStatus,
      });
      await Promise.all([loadBuses(), loadManifest(selectedBusId)]);
    } catch (err) {
      console.error("Failed to update boarding status:", err);
    }
  };

  const handleExportExcel = async () => {
    if (!selectedBusId) return;
    setExporting(true);
    try {
      const res = await API.get(`/coordinator/bus/${selectedBusId}/export`, {
        responseType: "blob",
      });
      const blob = new Blob([res.data], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `manifest-${manifest?.bus?.busNumber || selectedBusId}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error("Failed to export Excel:", err);
    } finally {
      setExporting(false);
    }
  };

  const startCameraScan = async () => {
    if (!("BarcodeDetector" in window)) {
      setCheckInResult({
        type: "warning",
        message:
          "Camera QR scanning is not supported in this browser. Paste or type the Ticket Code / QR payload instead.",
      });
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
      });
      streamRef.current = stream;
      setScanning(true);

      setTimeout(async () => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        const detector = new window.BarcodeDetector({ formats: ["qr_code"] });
        const scanFrame = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length > 0 && codes[0].rawValue) {
              stopCameraScan();
              await submitCheckIn(codes[0].rawValue);
              return;
            }
          } catch {
            // keep scanning
          }
          if (streamRef.current) {
            requestAnimationFrame(scanFrame);
          }
        };
        requestAnimationFrame(scanFrame);
      }, 150);
    } catch {
      setCheckInResult({
        type: "error",
        message: "Unable to access camera. Enter the Ticket Code manually.",
      });
    }
  };

  if (loading) {
    return (
      <div className="coordinator-container">
        <p>Loading Coordinator Console...</p>
      </div>
    );
  }

  return (
    <div className="coordinator-container">
      <div className="coordinator-header">
        <div>
          <h2>Coordinator Boarding Console</h2>
          <p>
            Track bus-wise passengers, pickup counts, QR check-ins, and boarding
            status in real time.
          </p>
        </div>

        <div className="coordinator-header-actions">
          <select
            className="bus-selector"
            value={selectedBusId}
            onChange={(e) => setSelectedBusId(e.target.value)}
          >
            {buses.map((b) => (
              <option key={b._id} value={b._id}>
                {b.busNumber} • {b.startPoint} → {b.destination} ({b.date})
              </option>
            ))}
          </select>

          <button
            type="button"
            className="export-excel-btn"
            onClick={handleExportExcel}
            disabled={!selectedBusId || exporting}
          >
            {exporting ? "Exporting..." : "Export Excel (.xlsx)"}
          </button>
        </div>
      </div>

      {/* QR CHECK-IN PANEL */}
      <div className="checkin-panel">
        <div className="checkin-left">
          <h3>QR &amp; Ticket Check-In</h3>
          <form onSubmit={handleManualCheckIn} className="checkin-form">
            <input
              type="text"
              placeholder="Scan QR payload or enter Ticket Code (e.g. SB-A1B2C3D4)"
              value={qrInput}
              onChange={(e) => setQrInput(e.target.value)}
            />
            <button type="submit" className="checkin-submit-btn">
              Mark Boarded
            </button>
            {!scanning ? (
              <button
                type="button"
                className="camera-scan-btn"
                onClick={startCameraScan}
              >
                Scan QR Camera
              </button>
            ) : (
              <button
                type="button"
                className="camera-stop-btn"
                onClick={stopCameraScan}
              >
                Stop Camera
              </button>
            )}
          </form>

          {checkInResult && (
            <div className={`checkin-feedback ${checkInResult.type}`}>
              <strong>{checkInResult.message}</strong>
              {checkInResult.booking && (
                <span>
                  {" "}
                  — {checkInResult.booking.passengerDetails?.name || "Student"}{" "}
                  (Seats: {(checkInResult.booking.seatNumbers || []).join(", ")})
                </span>
              )}
            </div>
          )}
        </div>

        {scanning && (
          <div className="qr-video-wrap">
            <video ref={videoRef} muted playsInline className="qr-video" />
          </div>
        )}
      </div>

      {manifest && (
        <>
          {/* KPI SUMMARY */}
          <div className="coordinator-kpis">
            <div className="kpi-card">
              <span>Booked Seats</span>
              <strong>
                {manifest.summary.totalSeatsBooked} / {manifest.bus.capacity}
              </strong>
            </div>
            <div className="kpi-card">
              <span>Boarded Tickets</span>
              <strong className="kpi-green">
                {manifest.summary.boardedCount}
              </strong>
            </div>
            <div className="kpi-card">
              <span>Pending Boarding</span>
              <strong className="kpi-amber">
                {manifest.summary.pendingBoardingCount}
              </strong>
            </div>
            <div className="kpi-card">
              <span>Active 5-Min Holds</span>
              <strong className="kpi-blue">
                {manifest.summary.activeHoldsCount}
              </strong>
            </div>
          </div>

          {/* PICKUP-WISE COUNT */}
          <div className="coordinator-section">
            <h3>Pickup-Wise Count</h3>
            {manifest.pickupCounts.length === 0 ? (
              <p className="empty-text">No confirmed pickups for this bus yet.</p>
            ) : (
              <div className="pickup-grid">
                {manifest.pickupCounts.map((p) => (
                  <div
                    className="pickup-card"
                    key={`${p.pickupLocation}_${p.pickupTime}`}
                  >
                    <h4>{p.pickupLocation}</h4>
                    <p className="pickup-time">Time: {p.pickupTime}</p>
                    <div className="pickup-stats">
                      <span>Bookings: {p.bookingCount}</span>
                      <span>Seats: {p.seatCount}</span>
                      <span>Boarded: {p.boardedCount}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* PASSENGER MANIFEST TABLE */}
          <div className="coordinator-section">
            <h3>
              Bus Passenger List ({manifest.bus.busNumber} — Booked Seats:{" "}
              {manifest.bus.bookedSeats.join(", ") || "None"})
            </h3>

            <div className="table-scroll">
              <table className="manifest-table">
                <thead>
                  <tr>
                    <th>Ticket</th>
                    <th>Passenger</th>
                    <th>Phone</th>
                    <th>Seats</th>
                    <th>Pickup</th>
                    <th>Exam Center</th>
                    <th>Payment</th>
                    <th>Boarding</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {manifest.passengers.length === 0 ? (
                    <tr>
                      <td colSpan="9" className="empty-cell">
                        No confirmed passengers on this bus yet.
                      </td>
                    </tr>
                  ) : (
                    manifest.passengers.map((p) => (
                      <tr key={p._id}>
                        <td className="mono-cell">{p.ticketCode}</td>
                        <td>{p.passengerName}</td>
                        <td>{p.passengerPhone}</td>
                        <td>{(p.seatNumbers || []).join(", ")}</td>
                        <td>
                          {p.pickupLocation} ({p.pickupTime})
                        </td>
                        <td>{p.examCenter}</td>
                        <td>
                          <span className={`badge ${p.paymentStatus}`}>
                            {p.paymentStatus}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${p.boardingStatus}`}>
                            {p.boardingStatus === "boarded"
                              ? "Boarded"
                              : "Not Boarded"}
                          </span>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={
                              p.boardingStatus === "boarded"
                                ? "unboard-btn"
                                : "board-btn"
                            }
                            onClick={() =>
                              handleToggleBoarding(p._id, p.boardingStatus)
                            }
                          >
                            {p.boardingStatus === "boarded"
                              ? "Undo"
                              : "Mark Boarded"}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
