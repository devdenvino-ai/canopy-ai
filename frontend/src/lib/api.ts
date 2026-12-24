import axios, { type AxiosRequestConfig, type Method } from "axios";
import { createApiClient, getAppConfig, type ApiAuth, type ApiError as SdkApiError } from "@devdenvino/rts-platform-sdk";

const runtimeConfig = getAppConfig("canopy");
const API_BASE = runtimeConfig?.apiBase ?? (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "/api/v1";

let activeAuth: ApiAuth = {
  getToken: () => undefined,
  refresh: async () => undefined,
};

/** Bind a live token source (HostAuth in embedded mode, OIDC in standalone mode). */
export function setApiAuth(auth: ApiAuth): void {
  activeAuth = auth;
}

export class ApiError extends Error {
  status: number;
  detail: string;

  constructor(status: number, detail: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

export const apiClient = createApiClient({
  baseURL: API_BASE,
  auth: {
    getToken: () => activeAuth.getToken(),
    refresh: () => activeAuth.refresh(),
  },
});

function toCanopyApiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const sdkErr = err as SdkApiError | undefined;
  const status = sdkErr?.status ?? (axios.isAxiosError(err) ? err.response?.status ?? 0 : 0);
  const data = sdkErr?.data as { detail?: unknown } | undefined;

  let detail = sdkErr?.message || `Request failed (${status})`;
  if (data && typeof data === "object" && "detail" in data) {
    const raw = data.detail;
    if (typeof raw === "string") detail = raw;
    else if (Array.isArray(raw) && raw.length > 0 && typeof raw[0]?.msg === "string") detail = raw[0].msg;
  }

  return new ApiError(status, detail);
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase() as Method;
  const config: AxiosRequestConfig = {
    url: path,
    method,
    headers: init?.headers ? Object.fromEntries(new Headers(init.headers).entries()) : undefined,
    data: init?.body ? (typeof init.body === "string" ? JSON.parse(init.body) : init.body) : undefined,
  };

  try {
    const res = await apiClient.request<T>(config);
    if (res.status === 204) {
      return undefined as T;
    }
    return res.data;
  } catch (err) {
    throw toCanopyApiError(err);
  }
}
