import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { SESSION_RETRY_MS, subscribeAsUser } from "./realtime";

type Status = "SUBSCRIBED" | "TIMED_OUT" | "CLOSED" | "CHANNEL_ERROR";

/** Supabase stands in at the network boundary: a session, and a channel whose status we drive. */
function fakes(hasSession: boolean | (() => boolean) = true) {
  let report: (status: Status) => void = () => {};
  const sessionNow = typeof hasSession === "function" ? hasSession : () => hasSession;
  const supabase = {
    auth: {
      getSession: vi.fn(async () => ({
        data: { session: sessionNow() ? { access_token: "token" } : null },
        error: null,
      })),
    },
    realtime: { setAuth: vi.fn(async () => {}) },
  } as unknown as SupabaseClient;
  const channel = {
    subscribe: vi.fn((callback: (status: Status) => void) => {
      report = callback;
      return channel;
    }),
  } as unknown as RealtimeChannel;
  return { supabase, channel, report: (status: Status) => report(status) };
}

describe("subscribeAsUser (FMEA #19: live updates that drop and come back)", () => {
  it("reports a lost connection for an error, a time-out or a plain close", async () => {
    for (const status of ["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"] as const) {
      const { supabase, channel, report } = fakes();
      const onLost = vi.fn();
      await subscribeAsUser(supabase, channel, { onLost, onRestored: vi.fn() });
      report("SUBSCRIBED");
      report(status);
      expect(onLost, status).toHaveBeenCalledTimes(1);
    }
  });

  it("reports the connection restored when it subscribes again after a loss, so callers re-fetch", async () => {
    const { supabase, channel, report } = fakes();
    const onLost = vi.fn();
    const onRestored = vi.fn();
    await subscribeAsUser(supabase, channel, { onLost, onRestored });

    report("SUBSCRIBED");
    expect(onRestored).not.toHaveBeenCalled(); // the first join is not a recovery
    report("CLOSED");
    report("SUBSCRIBED");
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(onRestored).toHaveBeenCalledTimes(1);
  });

  it("stays quiet once the component no longer wants updates (unmounting closes the channel)", async () => {
    const { supabase, channel, report } = fakes();
    const onLost = vi.fn();
    let isWanted = true;
    await subscribeAsUser(supabase, channel, {
      onLost,
      onRestored: vi.fn(),
      isStillWanted: () => isWanted,
    });
    report("SUBSCRIBED");
    isWanted = false;
    report("CLOSED");
    expect(onLost).not.toHaveBeenCalled();
  });

  it("reports a lost connection when there is no session to subscribe with", async () => {
    const { supabase, channel } = fakes(false);
    const onLost = vi.fn();
    await subscribeAsUser(supabase, channel, { onLost, onRestored: vi.fn() });
    expect(onLost).toHaveBeenCalledTimes(1);
    expect(channel.subscribe).not.toHaveBeenCalled();
  });

  it("keeps trying for a session, then joins and reports the connection restored", async () => {
    vi.useFakeTimers();
    try {
      let hasSession = false;
      const { supabase, channel, report } = fakes(() => hasSession);
      const onLost = vi.fn();
      const onRestored = vi.fn();
      await subscribeAsUser(supabase, channel, { onLost, onRestored });

      await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS);
      expect(channel.subscribe).not.toHaveBeenCalled(); // still no session: try again later
      hasSession = true;
      await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS);
      report("SUBSCRIBED");
      expect(onLost).toHaveBeenCalledTimes(1);
      expect(onRestored).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("stops trying for a session once the component has gone", async () => {
    vi.useFakeTimers();
    try {
      const { supabase, channel } = fakes(false);
      let isWanted = true;
      await subscribeAsUser(supabase, channel, {
        onLost: vi.fn(),
        onRestored: vi.fn(),
        isStillWanted: () => isWanted,
      });
      isWanted = false;
      await vi.advanceTimersByTimeAsync(SESSION_RETRY_MS * 3);
      expect(supabase.auth.getSession).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });
});
