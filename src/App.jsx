import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import HomePage from './pages/HomePage';

const AdminPage = lazy(() => import('./pages/AdminPage'));
const TrackIncidentPage = lazy(() => import('./pages/TrackIncidentPage'));

export default function App() {
  return (
    <BrowserRouter>
      <Suspense
        fallback={
          <div className="flex min-h-[100dvh] items-center justify-center bg-bg-page text-sm font-semibold text-text-secondary">
            Loading RoadKavachIndia...
          </div>
        }
      >
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/track/:incidentId" element={<TrackIncidentPage />} />
          {/* Direct Admin link remains supported */}
          <Route path="/admin" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
