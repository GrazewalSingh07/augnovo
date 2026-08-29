import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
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
import InviteAccept from '@/pages/InviteAccept';
import Layout from '@/components/layout/Layout';

function Guard({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/invites/:token" element={<InviteAccept />} />
        <Route path="/login"    element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/terms"    element={<Terms />} />
        <Route path="/privacy"  element={<Privacy />} />
        <Route path="/" element={<Guard><Layout /></Guard>}>
          <Route index                        element={<Dashboard />} />
          <Route path="projects"              element={<Projects />} />
          <Route path="projects/:id"          element={<ProjectDetail />} />
          <Route path="billing"               element={<Billing />} />
          <Route path="billing/checkout"      element={<Checkout />} />
          <Route path="billing/history"       element={<BillingHistory />} />
          <Route path="settings"              element={<Settings />} />
          <Route path="bots/:id"              element={<BotDetail />} />
          <Route path="leads"                 element={<Leads />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
