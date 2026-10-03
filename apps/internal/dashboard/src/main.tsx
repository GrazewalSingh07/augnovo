import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import Layout from '@/components/Layout';
import Login from '@/pages/Login';
import Overview from '@/pages/Overview';
import Users from '@/pages/Users';
import UserDetail from '@/pages/UserDetail';
import Plans from '@/pages/Plans';
import Addons from '@/pages/Addons';
import Subscriptions from '@/pages/Subscriptions';
import Payments from '@/pages/Payments';
import SalesLeads from '@/pages/SalesLeads';
import Coupons from '@/pages/Coupons';
import Offers from '@/pages/Offers';
import BotDetail from '@/pages/BotDetail';
import Enterprise from '@/pages/Enterprise';
import Broadcast from '@/pages/Broadcast';
import './index.css';

const qc = new QueryClient();

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const token = useAuth((s) => s.token);
  return token ? <>{children}</> : <Navigate to="/login" />;
}

function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<ProtectedRoute><Layout /></ProtectedRoute>}>
            <Route index element={<Overview />} />
            <Route path="users" element={<Users />} />
            <Route path="users/:id" element={<UserDetail />} />
            <Route path="users/:userId/bots/:botId" element={<BotDetail />} />
            <Route path="plans" element={<Plans />} />
            <Route path="addons" element={<Addons />} />
            <Route path="subscriptions" element={<Subscriptions />} />
            <Route path="payments" element={<Payments />} />
            <Route path="sales-leads" element={<SalesLeads />} />
            <Route path="coupons" element={<Coupons />} />
            <Route path="offers" element={<Offers />} />
            <Route path="enterprise" element={<Enterprise />} />
            <Route path="broadcast" element={<Broadcast />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode><App /></StrictMode>,
);
