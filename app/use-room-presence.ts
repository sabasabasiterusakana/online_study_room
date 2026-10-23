"use client";

import { useEffect, useRef, useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { sanitizePresence, type RoomPresence } from "@/lib/supabase/presence";
import type { AvatarAppearance } from "@manabi/study-core";

export function useRoomPresence({ roomId, roomVisibility, subject, topic, seat, studying, elapsedSeconds, todayStudyMinutes, petLevel, avatarCosmetic, petCosmetic, avatarAppearance, nickname, sharePresence, shareStudyDetails, enabled, onSeatRejected }: {
  roomId: string;
  roomVisibility: "public" | "invite";
  subject: string;
  topic: string;
  seat: string;
  studying: boolean;
  elapsedSeconds: number;
  todayStudyMinutes: number;
  petLevel: number;
  avatarCosmetic: string | null;
  petCosmetic: string | null;
  avatarAppearance: AvatarAppearance;
  nickname: string;
  sharePresence: boolean;
  shareStudyDetails: boolean;
  enabled: boolean;
  onSeatRejected: (seat: string | null) => void;
}) {
  const [members, setMembers] = useState<RoomPresence[]>([]);
  const [busySeats, setBusySeats] = useState<string[]>([]);
  const [ownUserId, setOwnUserId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const channelRef = useRef<RealtimeChannel | null>(null);
  const heartbeatRef = useRef<number | null>(null);
  const subscribedRef = useRef(false);
  const identityRef = useRef<{ id: string } | null>(null);
  const lastSeatRef = useRef("");
  const connectRef = useRef<(() => Promise<void>) | null>(null);
  const onSeatRejectedRef = useRef(onSeatRejected);
  onSeatRejectedRef.current = onSeatRejected;
  const payloadRef = useRef({ subject, topic, seat, studying, elapsedMinutes: Math.floor(elapsedSeconds / 60), todayStudyMinutes, petLevel, avatarCosmetic, petCosmetic, avatarAppearance, nickname, sharePresence, shareStudyDetails });
  payloadRef.current = { subject, topic, seat, studying, elapsedMinutes: Math.floor(elapsedSeconds / 60), todayStudyMinutes, petLevel, avatarCosmetic, petCosmetic, avatarAppearance, nickname, sharePresence, shareStudyDetails };

  const trackPayload = (channel: RealtimeChannel, identity: { id: string }) => channel.track({
    revision: Date.now(),
    user_id: identity.id,
    today_study_minutes: payloadRef.current.shareStudyDetails ? payloadRef.current.todayStudyMinutes : null,
    pet_level: payloadRef.current.petLevel,
    avatar_cosmetic: payloadRef.current.avatarCosmetic,
    pet_cosmetic: payloadRef.current.petCosmetic,
    avatar_appearance: payloadRef.current.avatarAppearance,
  });

  const moveSeat = async (supabase: SupabaseClient, channel: RealtimeChannel, identity: { id: string }) => {
    const next = payloadRef.current;
    if (!next.sharePresence) return false;
    try {
      const { error: joinError } = roomVisibility === "public"
        ? await supabase.rpc("join_public_room", { target_room_id: roomId, requested_seat: next.seat })
        : await supabase.rpc("move_room_seat", { target_room_id: roomId, requested_seat: next.seat });
      if (joinError) {
        setError(joinError.message.includes("Room membership required")
          ? "招待ルームへの参加状態が切れました。部屋一覧から招待コードを入力し直してください。"
          : joinError.message.includes("duplicate")
            ? "その席は埋まりました。別の席を選んでください。"
            : "自習室へ参加できませんでした。設定を確認してください。");
        onSeatRejectedRef.current(lastSeatRef.current || null);
        return false;
      }
      lastSeatRef.current = next.seat;
      if (!await syncPresenceRow(supabase, next, roomId)) throw new Error("presence update failed");
      await trackPayload(channel, identity);
      setError("");
      return true;
    } catch {
      setError("席を更新できませんでした。通信状態を確認して、もう一度お試しください。");
      onSeatRejectedRef.current(lastSeatRef.current || null);
      return false;
    }
  };

  useEffect(() => {
    if (!enabled) { setMembers([]); setBusySeats([]); setOwnUserId(null); setError(""); return; }
    const supabase = createClient();
    if (!supabase) return;
    let disposed = false;
    let channel: RealtimeChannel | null = null;

    let connecting = false;
    async function connect() {
      if (connecting || disposed || subscribedRef.current) return;
      connecting = true;
      const requestedSeat = payloadRef.current.seat;
      try {
        const { data: { user }, error: authError } = await supabase!.auth.getUser();
        if (authError) throw authError;
        if (!user || disposed) return;
        const { data: occupiedSeats, error: occupiedSeatsError } = roomVisibility === "public"
          ? await supabase!.rpc("get_public_room_seats", { target_room_id: roomId })
          : await supabase!.rpc("get_room_seats", { target_room_id: roomId });
        if (!occupiedSeatsError && !disposed) setBusySeats(((occupiedSeats ?? []) as Array<{ seat_id: string }>).map((row) => row.seat_id));
        const { error: joinError } = roomVisibility === "public"
          ? await supabase!.rpc("join_public_room", { target_room_id: roomId, requested_seat: requestedSeat })
          : await supabase!.rpc("move_room_seat", { target_room_id: roomId, requested_seat: requestedSeat });
        if (disposed) {
          if (!joinError) await supabase!.rpc("leave_room", { target_room_id: roomId });
          return;
        }
        if (joinError) {
          setError(joinError.message.includes("duplicate")
            ? "その席は埋まりました。別の席を選んでください。"
            : joinError.message.includes("full")
              ? "自習室は満席です。時間をおいてお試しください。"
              : joinError.message.includes("Room membership required")
                ? "招待ルームへの参加状態が切れました。部屋一覧から招待コードを入力し直してください。"
                : "自習室へ参加できませんでした。公開設定と通信状態を確認してください。");
          onSeatRejectedRef.current(null);
          return;
        }
        const identity = { id: user.id };
        identityRef.current = identity;
        lastSeatRef.current = requestedSeat;
        setOwnUserId(user.id);
        setError("");
        channel = supabase!.channel(`room:${roomId}`, { config: { private: true, presence: { key: crypto.randomUUID() } } });
        channel.on("presence", { event: "sync" }, () => {
          void refreshRoomPresence(supabase!, user.id, roomId, roomVisibility, channel, disposed, setMembers, setBusySeats, setError);
        });
        channel.subscribe((status) => {
          if (status === "SUBSCRIBED" && channel) {
            channelRef.current = channel;
            subscribedRef.current = true;
            void moveSeat(supabase!, channel, identity).then((joined) => {
              if (joined) return refreshRoomPresence(supabase!, user.id, roomId, roomVisibility, channel, disposed, setMembers, setBusySeats, setError);
            });
            if (heartbeatRef.current === null) {
              heartbeatRef.current = window.setInterval(() => {
                void (async () => {
                  const updated = await syncPresenceRow(supabase!, payloadRef.current, roomId);
                  if (!updated) {
                    setError("在室状態を更新できませんでした。データベースの更新と通信状態を確認してください。");
                    return;
                  }
                  await refreshRoomPresence(supabase!, user.id, roomId, roomVisibility, channel, disposed, setMembers, setBusySeats, setError);
                })();
              }, 60_000);
            }
          }
          if (!disposed && channel && (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED")) {
            setError("リアルタイム接続が切れました。席を選び直すか、再読み込みしてください。");
            subscribedRef.current = false;
            channelRef.current = null;
            identityRef.current = null;
            setOwnUserId(null);
            setMembers([]);
            setBusySeats([]);
            onSeatRejectedRef.current(null);
            if (heartbeatRef.current !== null) window.clearInterval(heartbeatRef.current);
            heartbeatRef.current = null;
            void supabase!.rpc("leave_room", { target_room_id: roomId });
            const failedChannel = channel;
            channel = null;
            if (failedChannel) void supabase!.removeChannel(failedChannel);
          }
        });
      } catch {
        if (!disposed) {
          setError("自習室へ接続できませんでした。通信状態を確認してください。");
          onSeatRejectedRef.current(null);
        }
      } finally {
        connecting = false;
        if (!disposed && !subscribedRef.current && payloadRef.current.seat !== requestedSeat) void connect();
      }
    }

    connectRef.current = connect;
    void connect();
    return () => {
      disposed = true;
      if (connectRef.current === connect) connectRef.current = null;
      subscribedRef.current = false;
      channelRef.current = null;
      if (heartbeatRef.current !== null) window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
      const identity = identityRef.current;
      if (identity) void supabase.rpc("leave_room", { target_room_id: roomId });
      identityRef.current = null;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [enabled, roomId, roomVisibility]);

  useEffect(() => {
    const refresh = () => {
      const supabase = createClient();
      const identity = identityRef.current;
      if (supabase && identity) void refreshRoomPresence(supabase, identity.id, roomId, roomVisibility, channelRef.current, false, setMembers, setBusySeats, setError);
    };
    window.addEventListener("room-presence-refresh", refresh);
    return () => window.removeEventListener("room-presence-refresh", refresh);
  }, [roomId, roomVisibility]);

  useEffect(() => {
    const supabase = createClient();
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!enabled || !supabase) return;
    if (!channel || !identity || !subscribedRef.current) {
      void connectRef.current?.();
      return;
    }
    if (lastSeatRef.current === seat) return;
    void moveSeat(supabase, channel, identity);
  }, [enabled, seat, roomId, roomVisibility]);

  useEffect(() => {
    const supabase = createClient();
    const channel = channelRef.current;
    const identity = identityRef.current;
    if (!enabled || !supabase || !channel || !identity || !subscribedRef.current) return;
    void (async () => {
      const updated = await syncPresenceRow(supabase, payloadRef.current, roomId);
      if (!updated) {
        setError("在室状態を更新できませんでした。データベースの更新と通信状態を確認してください。");
        return;
      }
      try {
        await trackPayload(channel, identity);
        setError("");
      } catch { setError("参加者への更新通知を送れませんでした。通信状態を確認してください。"); }
    })();
  }, [enabled, roomId, subject, topic, studying, Math.floor(elapsedSeconds / 60), todayStudyMinutes, petLevel, avatarCosmetic, petCosmetic, avatarAppearance, nickname, sharePresence, shareStudyDetails]);

  return { members, busySeats, ownUserId, error };
}

async function syncPresenceRow(
  supabase: SupabaseClient,
  payload: { subject: string; topic: string; studying: boolean; elapsedMinutes: number },
  roomId: string,
) {
  const { error } = await supabase.rpc("update_room_presence", {
    target_room_id: roomId,
    requested_subject: payload.subject,
    requested_topic: payload.topic.slice(0, 32),
    requested_is_studying: payload.studying,
    elapsed_minutes: Math.min(999_999, Math.max(0, payload.elapsedMinutes)),
  });
  if (error) console.error("Room presence update failed", error.message);
  return !error;
}

async function refreshRoomPresence(
  supabase: SupabaseClient,
  ownUserId: string,
  roomId: string,
  roomVisibility: "public" | "invite",
  channel: RealtimeChannel | null,
  disposed: boolean,
  setMembers: (members: RoomPresence[]) => void,
  setBusySeats: (seats: string[]) => void,
  setError: Dispatch<SetStateAction<string>>,
) {
  try {
    const [{ data, error }, { data: seatsData, error: seatsError }] = await Promise.all([
      supabase.rpc("get_room_presence", { target_room_id: roomId }),
      supabase.rpc(roomVisibility === "public" ? "get_public_room_seats" : "get_room_seats", { target_room_id: roomId }),
    ]);
    if (error) throw error;
    if (disposed) return;
    const detailsByUser = new Map<string, { todayStudyMinutes: number | null; petLevel: number; avatarCosmetic: string | null; petCosmetic: string | null; avatarAppearance: unknown }>();
    const presenceState = channel?.presenceState() ?? {};
    const trackedPresence = Object.values(presenceState).flat() as Array<Record<string, unknown>>;
    for (const item of trackedPresence) {
      if (typeof item.user_id !== "string") continue;
      detailsByUser.set(item.user_id, {
        todayStudyMinutes: typeof item.today_study_minutes === "number" ? item.today_study_minutes : null,
        petLevel: typeof item.pet_level === "number" ? item.pet_level : 1,
        avatarCosmetic: typeof item.avatar_cosmetic === "string" ? item.avatar_cosmetic : null,
        petCosmetic: typeof item.pet_cosmetic === "string" ? item.pet_cosmetic : null,
        avatarAppearance: item.avatar_appearance,
      });
    }
    const currentMembers = ((data ?? []) as unknown[])
      .map((value) => {
        const row = value as Record<string, unknown>;
        const details = detailsByUser.get(String(row.user_id));
        return sanitizePresence({ ...row, today_study_minutes: details?.todayStudyMinutes ?? null, pet_level: details?.petLevel ?? 1, avatar_cosmetic: details?.avatarCosmetic ?? null, pet_cosmetic: details?.petCosmetic ?? null, avatar_appearance: details?.avatarAppearance ?? null });
      })
      .filter((member): member is RoomPresence => member !== null);
    setMembers(currentMembers);
    if (!seatsError) setBusySeats(((seatsData ?? []) as Array<{ seat_id: string }>).map((row) => row.seat_id));
    setError((current) => current === "参加者の状態を読み込めませんでした。通信状態を確認してください。" ? "" : current);
  } catch {
    if (!disposed) setError((current) => current || "参加者の状態を読み込めませんでした。通信状態を確認してください。");
  }
}
