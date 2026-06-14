import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '@/store/authStore';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import Dashboard from '@/pages/Dashboard';
import Projects from '@/pages/Projects';
import BotCreate from '@/pages/BotCreate';
import BotSettings from '@/pages/BotSettings';
import BotDocuments from '@/pages/BotDocuments';
import BotPreview from '@/pages/BotPreview';
import Layout from '@/components/layout/Layout';

function Guard({ children }: { children: React.ReactNode }) {
  const token = useAuthStore((s) => s.token);
  return token ? <>{children}</> : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login"    element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/" element={<Guard><Layout /></Guard>}>
          <Route index                        element={<Dashboard />} />
          <Route path="projects"              element={<Projects />} />
          <Route path="bots/new"              element={<BotCreate />} />
          <Route path="bots/:id/settings"     element={<BotSettings />} />
          <Route path="bots/:id/documents"    element={<BotDocuments />} />
          <Route path="bots/:id/preview"      element={<BotPreview />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
