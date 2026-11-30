import "../node_modules/bootstrap/dist/css/bootstrap.min.css";
import './App.css';
import { LoginForm } from './components/LoginForm';
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Signup } from "./components/Signup";
import { Home } from "./Home";
import { AddProperty } from "./components/AddProperty";
import { ListProperty } from "./components/ListProperty";
import { Dashboard, DashboardHome } from "./components/Dashboard";
import NavBar from "./components/NavBar";
import { AboutUs } from "./components/AboutUs";
import { BuyerLogin } from "./components/BuyerLogin";
import Filter from "./components/Filter";
import { PropertyDetail } from "./components/PropertyDetail";
import { Account } from "./components/Account";
import { Visits } from "./components/Visits";
import { Payments } from "./components/Payments";
import { Chat } from "./components/Chat";
import { Admin } from "./components/Admin";
import { FeatureTest } from "./components/FeatureTest";
import { AuthProvider, RequireAuth } from "./auth";

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <NavBar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/buyerlogin" element={<BuyerLogin />} />
          <Route path="/selllogin" element={<LoginForm portal="seller" />} />
          <Route element={<RequireAuth roles={["seller"]}><Dashboard /></RequireAuth>}>
            <Route path="/selllogin/dashboard" element={<DashboardHome />} />
            <Route path="/selllogin/add-property" element={<AddProperty />} />
            <Route path="/selllogin/list-property" element={<ListProperty />} />
          </Route>
          <Route path="/signup" element={<Signup />} />
          <Route path="/aboutus" element={<AboutUs />} />
          <Route path="/properties" element={<Filter />} />
          <Route path="/properties/:id" element={<PropertyDetail />} />
          <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
          <Route path="/visits" element={<RequireAuth><Visits /></RequireAuth>} />
          <Route path="/payments" element={<RequireAuth><Payments /></RequireAuth>} />
          <Route path="/chat" element={<RequireAuth><Chat /></RequireAuth>} />
          <Route path="/chat/:id" element={<RequireAuth><Chat /></RequireAuth>} />
          <Route path="/admin" element={<RequireAuth roles={["admin"]}><Admin /></RequireAuth>} />
          <Route path="/demo" element={<FeatureTest />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
