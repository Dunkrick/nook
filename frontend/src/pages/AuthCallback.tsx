import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { exchangeOAuthCode } from "../services/auth";

export default function AuthCallback() {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const hasExchanged = useRef(false);

    const errorParam = searchParams.get("error");
    const code = searchParams.get("code");
    const [exchangeError, setExchangeError] = useState<string | null>(null);

    const error =
        errorParam ||
        exchangeError ||
        (!code ? "No authentication code received." : null);

    useEffect(() => {
        if (!code || errorParam || hasExchanged.current) {
            return;
        }

        hasExchanged.current = true;

        void exchangeOAuthCode(code)
            .then(() => {
                navigate("/home", { replace: true });
            })
            .catch((err: unknown) => {
                setExchangeError(
                    err instanceof Error
                        ? err.message
                        : "Sign in failed. Please try again."
                );
            });
    }, [code, errorParam, navigate]);

    if (error) {
        return (
            <div className="auth-page">
                <div className="auth-callback-shell">
                    <h2 className="auth-title">
                        Sign in failed
                    </h2>
                    <p className="auth-error" role="alert">
                        {error}
                    </p>
                    <button
                        type="button"
                        className="auth-submit"
                        onClick={() => navigate("/login", { replace: true })}
                    >
                        Back to sign in
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="auth-page">
            <div className="auth-callback-shell">
                <h2 className="auth-title">
                    Opening your Nook...
                </h2>
                <p className="auth-description">
                    Confirming your identity.
                </p>
            </div>
        </div>
    );
}
