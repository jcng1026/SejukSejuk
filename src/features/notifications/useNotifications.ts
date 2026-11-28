"use client";

import { useEffect, useState } from "react";

import { createClient } from "@/lib/supabase/client";
import { subscribeAsUser } from "@/lib/supabase/realtime";

import { toNotice, type Notice, type NotificationRow } from "./notice";
import { playSound } from "./sound";

const LIST_LIMIT = 20;
const COLUMNS = "id, order_id, type, severity, payload, created_at, read_at";
const LIVE_ERROR = "Live updates are paused: reconnecting. Reload to see the latest now.";

/** The signed-in user's latest notifications, kept current over Realtime (FR-NOT-3). */
export function useNotifications(userId: string) {
  const [notices, setNotices] = useState<Notice[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const supabase = createClient();
    let isActive = true;

    async function load() {
      const { data, error: loadError } = await supabase
        .from("notifications")
        .select(COLUMNS)
        .order("created_at", { ascending: false })
        .limit(LIST_LIMIT);
      if (!isActive) return;
      if (loadError) {
        setError("Could not load notifications.");
        return;
      }
      setError("");
      setNotices((data as NotificationRow[]).map(toNotice));
    }

    const channel = supabase.channel(`notifications:${userId}`).on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "notifications",
        filter: `recipient_id=eq.${userId}`,
      },
      (change) => {
        if (change.eventType === "INSERT" && change.new.severity === "high") {
          playSound("high_flag");
        }
        void load();
      },
    );

    void load();
    void subscribeAsUser(supabase, channel, {
      onLost: () => setError(LIVE_ERROR),
      // Back after a drop: clear the warning and catch up on what was missed meanwhile.
      onRestored: () => {
        setError("");
        void load();
      },
      isStillWanted: () => isActive,
    });

    return () => {
      isActive = false;
      void supabase.removeChannel(channel);
    };
  }, [userId]);

  function markAllRead() {
    setNotices((current) => current.map((notice) => ({ ...notice, isUnread: false })));
  }

  return { notices, error, markAllRead };
}
