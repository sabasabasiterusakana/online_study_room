"use client";

import { useEffect, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";

export type RoomPresence = {
  user_id: string;
  nickname: string;
  subject: string;
  topic: string;
  seat_id: string;
  is_studying: boolean;
  elapsed_minutes: number;
};

const PUBLIC_ROOM_ID = "00000000-0000-0000-0000-000000000001";

export function useRoomPresence({ subject, topic, seat, studying, elapsedSeconds, enabled }: {
  subject: string;
  topic: string;
  seat: string;
  studying: boolean;
  elapsedSeconds: number;
  enabled: boolean;
}) {
  const [members, setMembers] = useState<RoomPresence[]>([]);
  const [ownUserId, setOwnUserId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const subscribedRef = useRef(false);
  const identityRef = useRef<{ id: string; nickname: string } | null>(null);
  const lastSeatRef = useRef("");
  const payloadRef = useRef({ subject, topic, seat, studying, elapsedMinutes: Math.floor(elapsedSeconds / 60) });
  payloadRef.current = { subject, topic, seat, studying, elapsedMinutes: Math.floor(elapsedSeconds / 60) };

  const trackPayload = (channel: RealtimeChannel, identity: { id: string; nickname: string }) => channel.track({
    user_id: identity.id,
    nickname: identity.nickname,
    subject: payloadRef.current.subject,
    topic: payloadRef.current.topic.slice(0, 32),
    seat_id: payloadRef.current.seat,
    is_studying: payloadRef.current.studying,
    elapsed_minutes: payloadRef.current.elapsedMinutes,
  });

  const moveSeat = async (supabase: SupabaseClient, channel: RealtimeChannel, identity: { id: string; nickname: string }) => {
    const next = payloadRef.current;
    const { error: joinError } = await supabase.rpc("join_public_room", {
      target_room_id: PUBLIC_ROOM_ID,
      requested_seat: next.seat,
    });
    if (joinError) {
      setError(joinError.message.includes("duplicate") ? "その席は埋まりました。別の席を選んでください。" : "自習室へ参加できませんでした。設定を確認してください。");
      return;
    }
    lastSeatRef.current = next.seat;
    setError("");
    await syncPresenceRow(supabase, identity, next);
    await trackPayload(channel, identity);
  };

  useEffect(() => {
    if (!enabled) { setMembers([]); setOwnUserId(null); setError(""); return; }
    const supabase = createClient();
    if (!supabase) return;
    let disposed = false;
    let channel: RealtimeChannel | null = null;

    async function connect() {
      const { data: { user } } = await supabase!.auth.getUser();
      if (!user || disposed) return;
      const { data: profile } = await supabase!.from("profiles").select("nickname").eq("user_id", user.id).maybeSingle();
      if (disposed) return;
      const identity = { id: user.id, nickname: profile?.nickname ?? "まなび手" };
      identityRef.current = identity;
      setOwnUserId(user.id);
      channel = supabase!.channel("room:public", { config: { private: true, presence: { key: user.id } } });
      channel.on("presence", { event: "sync" }, () => {
        if (!channel) return;
        const state = channel.presenceState<RoomPresence>();
        setMembers(Object.values(state).flatMap((items) => items as RoomPresence[]));
      });
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED" && channel) {
          channelRef.current = channel;
          subscribedRef.current = true;
          void moveSeat(supabase!, channel, identity);
          if (heartbeatRef.current === null) {
            heartbeatRef.current = window.setInterval(() => {
              void syncPresenceRow(supabase!, identity, payloadRef.current);
            }, 60_000);
          }
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setError("リアルタイム接続が切れました。再読み込みしてください。");
      });
    }

    void connect();
    return () => {
      disposed = true;
      subscribedRef.current = false;
      channelRef.current = null;
      if (heartbeatRef.current !== null) window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
      const identity = identityRef.current;
      if (identity) void supabase.rpc("leave_room", { target_room_id: PUBLIC_ROOM_ID });
      identityRef.current = null;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled]);

  useEffect(() => {
    const supabase = createClient();
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!enabled || !supabase || !channel || !identity || !subscribedRef.current || lastSeatRef.current === seat) return;
    void moveSeat(supabase, channel, identity);
  }, [enabled, seat]);

  useEffect(() => {
    const supabase = createClient();
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!enabled || !supabase || !channel || !identity || !subscribedRef.current) return;
    void syncPresenceRow(supabase, identity, payloadRef.current);
    void trackPayload(channel, identity);
  }, [enabled, subject, topic, studying, Math.floor(elapsedSeconds / 60)]);

  return { members, ownUserId, error };
}

async function syncPresenceRow(
  supabase: SupabaseClient,
  identity: { id: string; nickname: string },
  payload: { subject: string; topic: string; seat: string; studying: boolean; elapsedMinutes: number },
) {
  const { error } = await supabase.from("room_members").update({
    nickname: identity.nickname,
    subject: payload.subject,
    topic: payload.topic.slice(0, 32),
    is_studying: payload.studying,
    session_started_at: payload.studying ? new Date(Date.now() - payload.elapsedMinutes * 60_000).toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq("room_id", PUBLIC_ROOM_ID).eq("user_id", identity.id);
  if (error) console.error("Room presence update failed", error.message);
}
