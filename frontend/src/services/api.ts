import axios from "axios";
declare module "axios" {
  interface InternalAxiosRequestConfig {
    sessionEpoch?: number;
    retried?: boolean;
  }
}
import {
  configureStore,
  createSlice,
  type PayloadAction,
} from "@reduxjs/toolkit";
import { QueryClient } from "@tanstack/react-query";
import { useSelector } from "react-redux";

export type User = { id: string; name: string; email: string; upiId?: string };
type Session = { token: string; user: User | null };
const initialState: Session = { token: "", user: null };
const session = createSlice({
  name: "session",
  initialState,
  reducers: {
    signedIn: (_, action: PayloadAction<Session>) => action.payload,
    renewed: (state, action: PayloadAction<string>) => {
      state.token = action.payload;
    },
    cleared: () => initialState,
  },
});
export const store = configureStore({
  reducer: session.reducer,
  devTools: false,
});
export const useSession = useSelector.withTypes<Session>();
export const queries = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 15000 } },
});
const options = { baseURL: "/api", withCredentials: true, timeout: 75000 };
const auth = axios.create(options);
export const api = axios.create(options);
export function errorText(error: unknown): string {
  if (!axios.isAxiosError(error))
    return error instanceof Error ? error.message : "Something went wrong.";
  const wait = error.response?.data?.retryAfterSeconds;
  return (
    (error.response?.data?.message ||
      "Could not reach SplitPing. Please try again.") +
    (wait ? " Retry in " + wait + "s." : "")
  );
}
let epoch = 0;
let refreshing: Promise<string> | undefined;
function clear() {
  epoch++;
  store.dispatch(session.actions.cleared());
  queries.clear();
}
export function refresh() {
  const current = epoch;
  // Refresh cookies rotate on every call. All simultaneous requests share one rotation.
  refreshing ??= auth
    .post<{ accessToken: string }>("/auth/refresh")
    .then(({ data }) => {
      if (epoch !== current) throw new Error("Session changed");
      store.dispatch(session.actions.renewed(data.accessToken));
      return data.accessToken;
    })
    .catch((error) => {
      if (
        epoch === current &&
        axios.isAxiosError(error) &&
        error.response?.status === 401
      )
        clear();
      throw error;
    })
    .finally(() => {
      refreshing = undefined;
    });
  return refreshing;
}
api.interceptors.request.use((config) => {
  config.sessionEpoch ??= epoch;
  if (config.sessionEpoch !== epoch) throw new Error("Session changed");
  config.headers.Authorization = "Bearer " + store.getState().token;
  return config;
});
api.interceptors.response.use(undefined, async (error) => {
  const req = error.config;
  if (
    req?.sessionEpoch !== epoch ||
    error.response?.status !== 401 ||
    !req ||
    req.retried ||
    !store.getState().token
  )
    throw error;
  req.retried = true;
  if (req.headers.Authorization === "Bearer " + store.getState().token)
    await refresh();
  return api.request(req);
});
export async function restore() {
  try {
    await refresh();
    const { data } = await api.get<{ user: User }>("/auth/me");
    store.dispatch(
      session.actions.signedIn({
        token: store.getState().token,
        user: data.user,
      }),
    );
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 401)
      throw error;
    clear();
  }
}
export async function signIn(
  mode: "signup" | "login",
  values: { email: string; name?: string; password: string },
) {
  const { data } = await auth.post<{ user: User; accessToken: string }>(
    "/auth/" + mode,
    values,
  );
  epoch++;
  store.dispatch(
    session.actions.signedIn({ token: data.accessToken, user: data.user }),
  );
}
export async function logout() {
  await refreshing?.catch(() => undefined);
  await auth.post("/auth/logout");
  clear();
}
