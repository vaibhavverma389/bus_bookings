import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bus } from "lucide-react";
import AOS from "aos";
import "aos/dist/aos.css";
import "./HomePage.css";

const PREVIEW_SEATS = [
  { id: "S1", booked: true },
  { id: "S2", booked: false },
  { id: "S3", booked: false },
  { id: "S4", booked: true },
  { id: "S5", booked: false },
  { id: "S6", booked: false },
  { id: "S7", booked: true },
  { id: "S8", booked: false },
  { id: "S9", booked: false },
  { id: "S10", booked: false },
  { id: "S11", booked: true },
  { id: "S12", booked: false },
];

const SEAT_FARE = 250;

function getDashboardRoute() {
  try {
    const token = localStorage.getItem("token");
    if (!token) return null;
    const payloadBase64 = token.split(".")[1];
    const payload = JSON.parse(
      atob(payloadBase64.replace(/-/g, "+").replace(/_/g, "/"))
    );
    if (payload?.exp && payload.exp * 1000 < Date.now()) return null;
    if (payload?.role === "admin") return "/admin";
    if (payload?.role === "user") return "/user";
  } catch {
    return null;
  }
  return null;
}

const FEATURES = [
  {
    title: "Interactive Seat Layout",
    description:
      "Pick your exact seat from a live visual bus map with instant availability sync to prevent double-booking.",
    accent: "cyan",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 18v-6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6" />
        <path d="M5 10V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v4" />
        <path d="M4 18h16" />
        <path d="M6 18v2" />
        <path d="M18 18v2" />
      </svg>
    ),
  },
  {
    title: "Razorpay Verified Checkout",
    description:
      "Pay securely in seconds with Razorpay and server-side HMAC-SHA256 cryptographic signature verification.",
    accent: "emerald",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="5" width="20" height="14" rx="2" />
        <path d="M2 10h20" />
        <path d="M6 15h4" />
      </svg>
    ),
  },
  {
    title: "Smart Route Filtering",
    description:
      "Filter buses instantly by departure city, destination, travel date, and AC or Non-AC coach preference.",
    accent: "blue",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="7" />
        <path d="m21 21-4.35-4.35" />
      </svg>
    ),
  },
  {
    title: "Personal Booking Hub",
    description:
      "Access upcoming rides, seat allocations, payment statuses, and complete booking history anytime.",
    accent: "violet",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <path d="M14 2v6h6" />
        <path d="M8 13h8" />
        <path d="M8 17h5" />
      </svg>
    ),
  },
  {
    title: "Fleet & Schedule Control",
    description:
      "Admins can add buses, set fares and timings, assign drivers, and keep seat inventory synced automatically.",
    accent: "amber",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </svg>
    ),
  },
  {
    title: "Role-Based Security",
    description:
      "Protected with JWT authentication, bcrypt password hashing, and dedicated User & Admin permissions.",
    accent: "rose",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
];

const STEPS = [
  {
    step: "01",
    title: "Search Your Route",
    description:
      "Enter your origin, destination, and date. Compare departure times, fares, and AC or Non-AC coaches.",
  },
  {
    step: "02",
    title: "Select Your Seats",
    description:
      "Check real-time seat availability on the interactive bus layout and choose the seats you prefer.",
  },
  {
    step: "03",
    title: "Pay & Travel Easy",
    description:
      "Complete your Razorpay payment securely and get instant booking confirmation in your dashboard.",
  },
];

export default function HomePage() {
  const btnRef = useRef(null);
  const [selectedSeats, setSelectedSeats] = useState(["S3", "S6"]);
  const dashboardRoute = getDashboardRoute();
  const primaryTarget = dashboardRoute || "/login";
  const secondaryTarget = dashboardRoute ? "/my-bookings" : "/register";

  useEffect(() => {
    AOS.init({
      duration: 650,
      once: true,
      offset: 60,
      easing: "ease-out-cubic",
    });

    const handleLoad = () => AOS.refresh();
    window.addEventListener("load", handleLoad);
    return () => window.removeEventListener("load", handleLoad);
  }, []);

  const handleMouseMove = (e) => {
    const btn = btnRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width / 2;
    const y = e.clientY - rect.top - rect.height / 2;
    btn.style.transform = `translate(${x * 0.14}px, ${y * 0.1}px)`;
  };

  const handleMouseLeave = () => {
    const btn = btnRef.current;
    if (!btn) return;
    btn.style.transform = "translate(0, 0)";
  };

  const togglePreviewSeat = (seat) => {
    if (seat.booked) return;
    setSelectedSeats((prev) =>
      prev.includes(seat.id)
        ? prev.filter((id) => id !== seat.id)
        : [...prev, seat.id]
    );
  };

  const previewTotal = selectedSeats.length * SEAT_FARE;

  return (
    <div className="homepage">
      {/* HERO SECTION */}
      <section className="background-img">
        <div className="overlay" />
        <div className="hero-glow hero-glow-left" aria-hidden="true" />
        <div className="hero-glow hero-glow-right" aria-hidden="true" />

        <div className="hero-container">
          <div
            className="homepage-hero"
            data-aos="fade-up"
            data-aos-duration="800"
          >
            <div className="hero-badge">
              <span className="hero-badge-dot" aria-hidden="true" />
              Live Seat Inventory • Instant Razorpay Checkout
            </div>

            <h1>
              Smart Bus Booking,{" "}
              <span className="hero-gradient-text">Built for Speed.</span>
            </h1>

            <p className="hero-subtitle">
              Book buses effortlessly for college trips, exams, and daily
              commutes. Pick your exact seat in real time and pay securely in
              seconds.
            </p>

            <div className="hero-actions">
              <Link
                to={primaryTarget}
                ref={btnRef}
                onMouseMove={handleMouseMove}
                onMouseLeave={handleMouseLeave}
                className="homepage-btn magnet-btn"
              >
                <span>{dashboardRoute ? "Go to Dashboard" : "Get Started"}</span>
                <svg
                  className="btn-arrow"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 12h14" />
                  <path d="m12 5 7 7-7 7" />
                </svg>
              </Link>

              <Link to={secondaryTarget} className="homepage-btn-secondary">
                {dashboardRoute ? "My Bookings" : "Create Free Account"}
              </Link>
            </div>

            <div className="hero-highlights">
              <div className="hero-highlight-item">
                <strong>Real-Time</strong>
                <span>Seat Availability</span>
              </div>
              <div className="hero-highlight-divider" aria-hidden="true" />
              <div className="hero-highlight-item">
                <strong>HMAC-SHA256</strong>
                <span>Verified Payments</span>
              </div>
              <div className="hero-highlight-divider" aria-hidden="true" />
              <div className="hero-highlight-item">
                <strong>AC &amp; Non-AC</strong>
                <span>Smart Filtering</span>
              </div>
            </div>
          </div>

          {/* INTERACTIVE LIVE SEAT PREVIEW CARD */}
          <div
            className="hero-preview-card"
            data-aos="fade-left"
            data-aos-delay="150"
            data-aos-duration="850"
          >
            <div className="preview-card-header">
              <div className="preview-route-badge">
                <Bus size={16} />
                <span>Live Seat Preview</span>
              </div>
              <span className="preview-coach-pill">AC Express</span>
            </div>

            <div className="preview-route-info">
              <div>
                <span className="preview-city-label">From</span>
                <h4>Campus Gate</h4>
              </div>
              <div className="preview-route-line" aria-hidden="true">
                <span />
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M5 12h14" />
                  <path d="m13 6 6 6-6 6" />
                </svg>
                <span />
              </div>
              <div className="preview-destination">
                <span className="preview-city-label">To</span>
                <h4>Central Hub</h4>
              </div>
            </div>

            <div className="preview-seat-panel">
              <div className="preview-panel-top">
                <span>Tap seats to try selection</span>
                <span className="preview-driver-tag">Driver • Front</span>
              </div>

              <div className="preview-seats-grid" role="group" aria-label="Interactive seat preview">
                {PREVIEW_SEATS.map((seat, index) => {
                  const isSelected = selectedSeats.includes(seat.id);
                  const stateClass = seat.booked
                    ? "seat-booked"
                    : isSelected
                    ? "seat-selected"
                    : "seat-available";
                  const aisleClass = index % 4 === 2 ? "seat-after-aisle" : "";

                  return (
                    <button
                      key={seat.id}
                      type="button"
                      disabled={seat.booked}
                      onClick={() => togglePreviewSeat(seat)}
                      className={`preview-seat ${stateClass} ${aisleClass}`}
                      aria-pressed={isSelected}
                      title={
                        seat.booked
                          ? `${seat.id} (Booked)`
                          : `${seat.id} (₹${SEAT_FARE})`
                      }
                    >
                      {seat.id}
                    </button>
                  );
                })}
              </div>

              <div className="preview-legend">
                <span>
                  <i className="legend-dot available" /> Available
                </span>
                <span>
                  <i className="legend-dot selected" /> Selected
                </span>
                <span>
                  <i className="legend-dot booked" /> Booked
                </span>
              </div>
            </div>

            <div className="preview-card-footer">
              <div>
                <span className="preview-fare-label">
                  {selectedSeats.length > 0
                    ? `Seats: ${selectedSeats.join(", ")}`
                    : "No seats selected"}
                </span>
                <div className="preview-fare-amount">
                  ₹{previewTotal} <span>({selectedSeats.length} × ₹{SEAT_FARE})</span>
                </div>
              </div>
              <Link to={primaryTarget} className="preview-book-cta">
                Book Seat
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="how-it-works" id="how-it-works">
        <div className="section-inner">
          <div className="section-header" data-aos="fade-up">
            <span className="section-eyebrow">Simple 3-Step Flow</span>
            <h2>From Search to Boarding in Under a Minute</h2>
            <p>
              Designed for students and daily travelers who want clarity, speed,
              and reliable reservations without clutter.
            </p>
          </div>

          <div className="steps-grid">
            {STEPS.map((item, idx) => (
              <div
                className="step-card"
                key={item.step}
                data-aos="fade-up"
                data-aos-delay={idx * 90}
              >
                <span className="step-number">{item.step}</span>
                <h3>{item.title}</h3>
                <p>{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FEATURES SECTION */}
      <section className="homepage-features" id="features">
        <div className="section-inner">
          <div className="section-header" data-aos="fade-up">
            <span className="section-eyebrow">Everything You Need</span>
            <h2>Built for Travelers &amp; Fleet Admins</h2>
            <p>
              Real-time seat tracking, verified payments, and a clean management
              console working seamlessly together.
            </p>
          </div>

          <div className="features-grid">
            {FEATURES.map((feature, idx) => (
              <div
                className="feature-card"
                key={feature.title}
                data-aos="fade-up"
                data-aos-delay={(idx % 3) * 80}
              >
                <div className={`feature-icon-box accent-${feature.accent}`}>
                  {feature.icon}
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA BANNER */}
      <section className="cta-section">
        <div className="section-inner">
          <div className="cta-banner" data-aos="zoom-in">
            <div className="cta-copy">
              <span className="section-eyebrow">Start Your Trip</span>
              <h2>Ready to Reserve Your Next Ride?</h2>
              <p>
                Create your account in seconds, browse active bus routes, and
                lock in your preferred seat with verified Razorpay checkout.
              </p>
            </div>
            <div className="cta-buttons">
              <Link to={primaryTarget} className="homepage-btn cta-primary-btn">
                {dashboardRoute ? "Open Dashboard" : "Book a Seat Now"}
              </Link>
              <a href="#how-it-works" className="homepage-btn-secondary">
                See How It Works
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="homepage-footer">
        <div className="footer-grid">
          <div className="footer-brand">
            <div className="footer-brand-title">
              <span className="footer-logo-badge">
                <Bus size={18} />
              </span>
              <h3>Smart Bus Booking</h3>
            </div>
            <p>
              Fast, reliable, and student-friendly bus ticket reservations with
              live seat selection and secure online payments.
            </p>
          </div>

          <div className="footer-col">
            <h4>Quick Links</h4>
            <ul>
              <li>
                <Link to="/login">Login</Link>
              </li>
              <li>
                <Link to="/register">Sign Up</Link>
              </li>
              <li>
                <a href="#how-it-works">How It Works</a>
              </li>
              <li>
                <a href="#features">Features</a>
              </li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Contact Us</h4>
            <p>Email: support@smartbusbooking.com</p>
            <p>Phone: +91 1234567890</p>
            <p>Campus &amp; City Transit Support</p>
          </div>
        </div>

        <div className="footer-bottom">
          <p>
            &copy; {new Date().getFullYear()} Smart Bus Booking. All rights
            reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
