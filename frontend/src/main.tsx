import { lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import { QueryClientProvider, useMutation } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { store, queries, useSession, restore } from "./services/api";
import { Auth } from "./pages/Auth";
import { Busy, Failure } from "./components/UI";
import "@fontsource-variable/manrope";
import "./style.css";

const Workspace = lazy(() => import("./pages/Workspace"));

function App() {
  const user = useSession((s) => s.user);
  const [ready, setReady] = useState(false);
  const init = useMutation({
    mutationFn: restore,
    onSuccess: () => setReady(true),
  });
  useEffect(() => {
    init.mutate();
  }, []);
  if (!ready)
    return (
      <div className="grid place-items-center min-h-dvh">
        {init.isError ? (
          <Failure error={init.error} retry={() => init.mutate()} />
        ) : (
          <Busy />
        )}
      </div>
    );
  if (user)
    return (
      <Suspense
        fallback={
          <div className="grid place-items-center min-h-dvh">
            <Busy />
          </div>
        }
      >
        <Workspace />
      </Suspense>
    );
  return (
    <Routes>
      <Route path="/login" element={<Auth />} />
      <Route path="/register" element={<Auth key="new" signup />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <Provider store={store}>
    <QueryClientProvider client={queries}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </Provider>,
);
