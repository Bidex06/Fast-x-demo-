import { useState } from 'react';
import { NavLink } from 'react-router-dom';

const menuItems = [
  { path: '/', label: 'Dashboard' },
  { path: '/create-bot', label: 'Create Bot' },
  { path: '/analytics', label: 'Analytics' },
  { path: '/admin', label: 'Admin' },
  { path: '/settings', label: 'Settings' },
];

export default function Sidebar() {
  const [isOpen, setIsOpen] = useState(false);
  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const isAdmin = user.role === 'Admin';

  return (
    <>
      {/* Mobile Top Bar - Only shows on phones */}
      <div className="mobile-header">
        <div className="sidebar-logo" style={{ margin: 0 }}>Fast X</div>
        <button className="hamburger" onClick={() => setIsOpen(!isOpen)}>
          {isOpen ? '✕' : '☰'}
        </button>
      </div>

      {/* The actual sidebar */}
      <aside className={`sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-logo desktop-logo">Fast X</div>
        <nav>
          {menuItems.map((item) => {
            if (item.label === 'Admin' && !isAdmin) return null;
            return (
              <NavLink
                key={item.path}
                to={item.path}
                onClick={() => setIsOpen(false)} // Close menu when clicking a link
                className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}
              >
                {item.label}
              </NavLink>
            );
          })}
        </nav>
      </aside>
    </>
  );
} 