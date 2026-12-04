import React from "react";
import { Link } from "react-router-dom";
import { Bus } from "lucide-react";
import "./NavbarAdmin.css";

export default function NavbarCoordinator() {
  return (
    <nav className="navbar-admin">
      <div className="navbar-admin-left">
        <div className="navbar-admin-logo-container">
          <Link
            to="/coordinator"
            aria-label="CoordinatorDashboard"
            className="navbar-admin-logo-link"
          >
            <Bus className="navbar-admin-logo-icon" />
          </Link>
        </div>
        <span className="navbar-admin-title">Smart Bus Coordinator</span>
      </div>
      <div className="navbar-admin-right">
        <Link to="/coordinator" className="navbar-admin-link">
          Boarding Console
        </Link>
        <Link
          to="/"
          className="navbar-admin-logout-link"
          onClick={() => localStorage.removeItem("token")}
        >
          Logout
        </Link>
      </div>
    </nav>
  );
}
