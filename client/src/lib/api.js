import axios from "axios";

const TOKEN_KEY = "mealflow_token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
});

// Attach the JWT to every request
api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// If the token is rejected, clear it and send the user back to login
api.interceptors.response.use(
  (res) => res,
  (err) => {
    const isLoginCall = err.config?.url?.includes("/auth/login");
    if (err.response?.status === 401 && !isLoginCall) {
      tokenStore.clear();
      if (window.location.pathname !== "/login") window.location.assign("/login");
    }
    return Promise.reject(err);
  },
);

// Turns an Axios error into a message that can be shown to the user
export function errorMessage(err, fallback = "Something went wrong") {
  if (err.response?.data?.message) return err.response.data.message;
  if (err.request && !err.response) return "Cannot reach the server. If it was asleep it can take up to a minute to start: wait and try again.";
  return fallback;
}

// Turns the API's validation details into { field: message } for showing under form fields
export function fieldErrors(err) {
  const details = err?.response?.data?.details;
  if (!Array.isArray(details)) return {};
  return Object.fromEntries(details.map((d) => [d.field, d.message]));
}

// Downloads a file from an authenticated API route (a plain link can't send the login token)
export async function downloadFile(url, filename) {
  const res = await api.get(url, { responseType: "blob" });
  const href = URL.createObjectURL(res.data);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

// Opens the browser's print window for a PDF from an authenticated API route
export async function printPdf(url) {
  const res = await api.get(url, { responseType: "blob" });
  const href = URL.createObjectURL(res.data);
  document.getElementById("print-frame")?.remove();
  const frame = document.createElement("iframe");
  frame.id = "print-frame";
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  frame.onload = () => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
  };
  frame.src = href;
  document.body.appendChild(frame);
  // The print window needs the file while it is open, so release it only after a while
  setTimeout(() => URL.revokeObjectURL(href), 10 * 60 * 1000);
}
