import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { Layout, RequireAuth } from './components/Layout';
import { Spinner } from './components/ui';
import Home from './pages/Home';

const Explore = lazy(() => import('./pages/Explore'));
const States = lazy(() => import('./pages/States'));
const TempleDetail = lazy(() => import('./pages/TempleDetail'));
const YatraAI = lazy(() => import('./pages/YatraAI'));
const TalkToDriver = lazy(() => import('./pages/TalkToDriver'));
const Translator = lazy(() => import('./pages/Translator'));
const Scan = lazy(() => import('./pages/Scan'));
const Planner = lazy(() => import('./pages/Planner'));
const ItineraryPage = lazy(() => import('./pages/Itinerary'));
const MapPage = lazy(() => import('./pages/MapPage'));
const LostFound = lazy(() => import('./pages/LostFound'));
const LostFoundCase = lazy(() => import('./pages/LostFoundCase'));
const Safety = lazy(() => import('./pages/Safety'));
const PaymentHelp = lazy(() => import('./pages/PaymentHelp'));
const FoodHelper = lazy(() => import('./pages/FoodHelper'));
const Festivals = lazy(() => import('./pages/Festivals'));
const Offline = lazy(() => import('./pages/Offline'));
const MyYatra = lazy(() => import('./pages/MyYatra'));
const Profile = lazy(() => import('./pages/Profile'));
const AuthPage = lazy(() => import('./pages/Auth'));
const TempleAdmin = lazy(() => import('./pages/admin/TempleAdmin'));
const SuperAdmin = lazy(() => import('./pages/admin/SuperAdmin'));
const NotFound = lazy(() => import('./pages/NotFound'));

export default function App() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-7xl px-4"><Spinner /></div>}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="explore" element={<Explore />} />
          <Route path="states" element={<States />} />
          <Route path="states/:slug" element={<States />} />
          <Route path="temples/:slug" element={<TempleDetail />} />
          <Route path="ai" element={<YatraAI />} />
          <Route path="talk" element={<TalkToDriver />} />
          <Route path="translate" element={<Translator />} />
          <Route path="scan" element={<Scan />} />
          <Route path="plan" element={<Planner />} />
          <Route path="plan/:id" element={<RequireAuth><ItineraryPage /></RequireAuth>} />
          <Route path="shared/:token" element={<ItineraryPage shared />} />
          <Route path="map" element={<MapPage />} />
          <Route path="lost-found" element={<LostFound />} />
          <Route path="lost-found/:id" element={<RequireAuth><LostFoundCase /></RequireAuth>} />
          <Route path="safety" element={<Safety />} />
          <Route path="payment-help" element={<PaymentHelp />} />
          <Route path="food" element={<FoodHelper />} />
          <Route path="festivals" element={<Festivals />} />
          <Route path="offline" element={<Offline />} />
          <Route path="my-yatra" element={<RequireAuth><MyYatra /></RequireAuth>} />
          <Route path="profile" element={<RequireAuth><Profile /></RequireAuth>} />
          <Route path="login" element={<AuthPage mode="login" />} />
          <Route path="register" element={<AuthPage mode="register" />} />
          <Route path="admin" element={<RequireAuth roles={['TEMPLE_ADMIN', 'SUPER_ADMIN']}><TempleAdmin /></RequireAuth>} />
          <Route path="super-admin" element={<RequireAuth roles={['SUPER_ADMIN']}><SuperAdmin /></RequireAuth>} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
