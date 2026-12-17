import { useEffect } from "react";
import { useAuth } from "./useAuth";
import { getFcmToken } from "../firebase";
import { registerDeviceToken } from "../api/devices";

export function usePushNotifications() {
  const { token } = useAuth();

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    let running = false;
    let status: PermissionStatus | undefined;

    const setup = () => {
      if (running) return;
      running = true;
      getFcmToken()
        .then(async (fcmToken) => {
          if (!fcmToken || cancelled) return;
          await registerDeviceToken(fcmToken);
          localStorage.setItem("fcmToken", fcmToken);
        })
        .catch((err) => console.error("Push setup failed:", err))
        .finally(() => {
          running = false;
        });
    };

    setup();

    // permission changed later (browser settings): register without a re-login
    navigator.permissions
      ?.query({ name: "notifications" })
      .then((s) => {
        if (cancelled) return;
        status = s;
        s.onchange = () => {
          if (s.state === "granted") setup();
        };
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (status) status.onchange = null;
    };
  }, [token]);
}
