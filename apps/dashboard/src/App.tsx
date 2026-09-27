import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import PortalDashboard from '@/pages/Portal';
import PortalLogin from '@/pages/Portal/Login';
import PortalJoin from '@/pages/Portal/Join';
import { useAuthStore } from '@/store/authStore';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import Terms from '@/pages/Terms';
import Privacy from '@/pages/Privacy';
import Dashboard from '@/pages/Dashboard';
import Projects from '@/pages/Projects';
import ProjectDetail from '@/pages/ProjectDetail';
import Billing from '@/pages/Billing';
import BillingHistory from '@/pages/BillingHistory';
import Checkout from '@/pages/Billing/Checkout';
import Settings from '@/pages/Settings';
import BotDetail from '@/pages/BotDetail';
import Leads from '@/pages/Leads';
import ClientPortals from '@/pages/ClientPortals';
import ClientPortalDetail from '@/pages/ClientPortals/Detail';
import InviteAccept from '@/pages/InviteAccept';
import Layout from '@/components/layout/Layout';
import ErrorBoundary from '@/components/ErrorBoundary';
import { isPortalHost, PortalTokenGate } from '@/pages/Portal/host';

function Guard({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  const location = useLocation();
  if (!token) {
    const redirect = location.pathname !== '/' ? `?redirect=${encodeURIComponent(location.pathname)}` : '';
    return <Navigate to={`/login${redirect}`} replace />;
  }
  return <>{children}</>;
}

function Wrap({ children }: { children: React.ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

export default function App() {
  // Portal subdomains serve ONLY the client portal — never the dashboard
  if (isPortalHost()) return <PortalHostApp />;
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/invites/:token" element={<Wrap><InviteAccept /></Wrap>} />
        <Route path="/login"    element={<Wrap><Login /></Wrap>} />
        <Route path="/register" element={<Wrap><Register /></Wrap>} />
        <Route path="/forgot-password" element={<Wrap><ForgotPassword /></Wrap>} />
        <Route path="/terms"    element={<Wrap><Terms /></Wrap>} />
        <Route path="/privacy"  element={<Wrap><Privacy /></Wrap>} />
        <Route path="/" element={<Guard><Layout /></Guard>}>
          <Route index                        element={<Wrap><Dashboard /></Wrap>} />
          <Route path="projects"              element={<Wrap><Projects /></Wrap>} />
          <Route path="projects/:id"          element={<Wrap><ProjectDetail /></Wrap>} />
          <Route path="billing"               element={<Wrap><Billing /></Wrap>} />
          <Route path="billing/checkout"      element={<Wrap><Checkout /></Wrap>} />
          <Route path="billing/history"       element={<Wrap><BillingHistory /></Wrap>} />
          <Route path="settings"              element={<Wrap><Settings /></Wrap>} />
          <Route path="bots/:id"              element={<Wrap><BotDetail /></Wrap>} />
          <Route path="leads"                 element={<Wrap><Leads /></Wrap>} />
          <Route path="portals"               element={<Wrap><ClientPortals /></Wrap>} />
          <Route path="portals/:id"           element={<Wrap><ClientPortalDetail /></Wrap>} />
        </Route>
        {/* Client portal lives ONLY on its subdomains (<sub>.portal.augnovo.com)
            — see PortalHostApp. No path-based /portal routes. */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

// On a portal subdomain (acme.portal.augnovo.com) the portal IS the site:
// routes live at the root, the token is resolved from the hostname, and the
// main dashboard is never mounted.
function PortalHostApp() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<PortalTokenGate><PortalLogin /></PortalTokenGate>} />
        <Route path="/join"  element={<PortalTokenGate><PortalJoin /></PortalTokenGate>} />
        <Route path="*"      element={<PortalTokenGate><PortalDashboard /></PortalTokenGate>} />
      </Routes>
    </BrowserRouter>
  );
}
