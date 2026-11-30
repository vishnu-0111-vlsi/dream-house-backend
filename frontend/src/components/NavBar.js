import React from 'react';
import "./NavStyles.css";
import logo from './House Hunter.jpg';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';

function NavBar() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  const containerStyle = {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
  };

  const imageStyle = {
    width: '40px',
    height: '40px',
    marginRight: '5px',
  };

  const logout = () => {
    signOut();
    navigate('/');
  };

  const link = (to, label) => (
    <h5 className="text-light ms-4 mb-0"><Link to={to} className="nav-link">{label}</Link></h5>
  );

  return (
    <nav className="navbar bg-danger">
      <div style={containerStyle} className="ms-2">
        <img src={logo} alt="Avatar Logo" style={imageStyle} className="rounded-pill" />
        <h3 className="text-light mb-0">Dream House</h3>
        {link("/", "Home")}
        {link("/properties", "Buy / Rent")}
        {(!user || user.role === "seller") && link(user ? "/selllogin/dashboard" : "/selllogin", "Sell")}
        {user && link("/visits", "Visits")}
        {user && link("/payments", "Payments")}
        {user && link("/chat", "Chat")}
        {user?.role === "admin" && link("/admin", "Admin")}
        {link("/demo", "Live Test")}
        {link("/aboutus", "About")}
      </div>
      <div className="d-flex align-items-center me-2 gap-2">
        {user ? (
          <>
            <Link to="/account" className="text-light text-decoration-none">
              {user.name} <span className="badge bg-light text-danger">{user.role}</span>
            </Link>
            <button className="btn btn-light" type="button" onClick={logout}>Logout</button>
          </>
        ) : (
          <>
            <Link to="/buyerlogin" className="btn btn-outline-light">Login</Link>
            <Link to="/signup" className="btn btn-light">Signup</Link>
          </>
        )}
      </div>
    </nav>
  );
}

export default NavBar;
