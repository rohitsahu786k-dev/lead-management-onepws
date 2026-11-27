import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AppShell } from './components/AppShell';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { EnquiriesPage } from './pages/EnquiriesPage';
import { AssignmentQueuePage } from './pages/AssignmentQueuePage';
import { PipelinePage } from './pages/PipelinePage';
import { FollowUpsPage } from './pages/FollowUpsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ReportSchedulesPage } from './pages/ReportSchedulesPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ReconciliationPage } from './pages/ReconciliationPage';
import { AutomationPage } from './pages/AutomationPage';
import { IntegrationHealthPage } from './pages/IntegrationHealthPage';
import { DataQualityPage } from './pages/DataQualityPage';
import { AccountsPage } from './pages/AccountsPage';
import { TeamPage } from './pages/TeamPage';
import { SettingsPage } from './pages/SettingsPage';
import { ActivityLogPage } from './pages/ActivityLogPage';
import { MediaLibraryPage } from './pages/MediaLibraryPage';
import { GuidePage } from './pages/GuidePage';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000, // Cache reads for 1 min to avoid redundant API calls on tab switches
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
});

function AuthenticatedRoutes() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-canvas text-xs text-muted">
        Loading ONEPWS Lead Intelligence...
      </div>
    );
  }

  if (!user) {
    return <LoginPage />;
  }

  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<OverviewPage />} />
        <Route path="/enquiries" element={<EnquiriesPage />} />
        <Route path="/assignment-queue" element={<AssignmentQueuePage />} />
        <Route path="/pipeline" element={<PipelinePage />} />
        <Route path="/follow-ups" element={<FollowUpsPage />} />
        <Route path="/media-library" element={<MediaLibraryPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/reports/schedules" element={<ReportSchedulesPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/salesforce-sap" element={<ReconciliationPage />} />
        <Route path="/automation" element={<AutomationPage />} />
        <Route path="/integrations/health" element={<IntegrationHealthPage />} />
        <Route path="/data-quality" element={<DataQualityPage />} />
        <Route path="/accounts" element={<AccountsPage />} />
        <Route path="/team" element={<TeamPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/activity-log" element={<ActivityLogPage />} />
        <Route path="/guide" element={<GuidePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <AuthProvider>
          <AuthenticatedRoutes />
          <Toaster position="bottom-right" richColors />
        </AuthProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
