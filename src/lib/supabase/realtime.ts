import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

interface LiveCallbacks {
  /** Live updates stopped: the channel errored, timed out or closed, or there is no session. */
  onLost: () => void;
  /** Live updates are back after a loss: re-fetch, because events in the gap were missed. */
  onRestored: () => void;
  /** False once the component has gone (unmounting closes the channel on purpose). */
  isStillWanted?: () => boolean;
}

const LOST = new Set(["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"]);

/** How often to look for a session again when there was none to subscribe with. */
export const SESSION_RETRY_MS = 10_000;

/** Hands the user's token to Realtime; false when there is no session yet. */
async function authorize(supabase: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session) return false;
    await supabase.realtime.setAuth(data.session.access_token);
    return true;
  } catch {
    return false;
  }
}

/**
 * Subscribes a channel as the signed-in user. The cookie session reaches Realtime
 * asynchronously; without the user's token the channel joins as anon and RLS hides every
 * row. Realtime rejoins on its own after a drop; this reports the drop and the recovery
 * (FMEA #19), so callers can say updates are paused and catch up once they resume. With no
 * session it reports the loss and keeps looking (a token refresh brings it back).
 */
export async function subscribeAsUser(
  supabase: SupabaseClient,
  channel: RealtimeChannel,
  callbacks: LiveCallbacks,
): Promise<void> {
  const { onLost, isStillWanted = () => true } = callbacks;
  if (await authorize(supabase)) {
    if (isStillWanted()) join(channel, callbacks, false);
    return;
  }
  if (!isStillWanted()) return;
  onLost();
  const retry = async () => {
    if (!isStillWanted()) return;
    if (!(await authorize(supabase))) {
      setTimeout(retry, SESSION_RETRY_MS);
    } else if (isStillWanted()) {
      join(channel, callbacks, true);
    }
  };
  setTimeout(retry, SESSION_RETRY_MS);
}

/** Watches the channel's status; a join after a loss is a recovery. */
function join(
  channel: RealtimeChannel,
  { onLost, onRestored, isStillWanted = () => true }: LiveCallbacks,
  startsLost: boolean,
): void {
  let isLost = startsLost;
  channel.subscribe((status) => {
    if (!isStillWanted()) return;
    if (LOST.has(status)) {
      if (!isLost) onLost();
      isLost = true;
    } else if (status === "SUBSCRIBED" && isLost) {
      isLost = false;
      onRestored();
    }
  });
}
