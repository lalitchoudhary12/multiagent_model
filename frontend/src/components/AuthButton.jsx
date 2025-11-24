import React, { useState } from "react";
import { getAuthUrl } from "../api";

export default function AuthButton() {
  const [loading, setLoading] = useState(false);

  const openAuth = async () => {
    setLoading(true);
    try {
      const res = await getAuthUrl();
      const url = res.data.auth_url || res.data.authUrl || res.data.auth_url; // backend returns { auth_url }
      // open in new window
      window.open(url, "_blank", "noopener,noreferrer,width=900,height=700");
    } catch (err) {
      alert("Failed to get auth url. Is backend running?");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <button onClick={openAuth} disabled={loading}>
        {loading ? "Opening consent..." : "Sign in with Google"}
      </button>
    </div>
  );
}
