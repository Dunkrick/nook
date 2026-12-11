import { createBrowserRouter } from "react-router-dom";

import AuthLayout from "../components/AuthLayout";
import Home from "../pages/Home";
import AuthCallback from "../pages/AuthCallback";

export const router = createBrowserRouter([
    {
        path: "/",
        element: <Home />,
    },
    {
        path: "/login",
        element: <AuthLayout />,
    },
    {
        path: "/register",
        element: <AuthLayout />,
    },
    {
        path: "/auth/callback",
        element: <AuthCallback />,
    },
    {
        path: "/home",
        element: <Home />,
    },
]);